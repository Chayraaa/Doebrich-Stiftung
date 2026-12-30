from datetime import date

from flask_security import current_user
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound

from ..extensions import db
from ..models import Church, Country, Language, PublicationTranslation, ScholarshipRecipient
from ..models import ChurchInformation, Media, ScholarshipProfile
from ..models.Country import news_country, travel_report_country
from ..permissions import Permission
from .users import audit


def serialize(row, *, editor=False):
    """Return a reference record with dates and permitted media references."""
    if isinstance(row, (Church, ScholarshipRecipient)):
        data = dict(id=row.id, country_id=row.country_id, country_name=row.country.name)
        if isinstance(row, Church):
            data.update(name=row.name, abbreviation=row.abbreviation, logo_id=row.logo_id)
        else:
            data.update(first_name=row.first_name, last_name=row.last_name,
                        scholarship_start=row.scholarship_start.isoformat() if row.scholarship_start else None,
                        scholarship_start_year=row.scholarship_start_year,
                        scholarship_end_year=row.scholarship_end_year, is_former=row.is_former,
                        scholarship_end=row.scholarship_end.isoformat() if row.scholarship_end else None,
                        profile_picture_id=row.profile_picture_id)
        return data
    if isinstance(row, Country):
        return dict(id=row.id, name=row.name, iso_code=row.iso_code)
    data = dict(code=row.code, name=row.name, native_name=row.native_name, is_default=row.is_default)
    if not editor:
        data.update(active=row.active, sort_order=row.sort_order)
    return data


def listing(model, *, editor=False):
    """List reference records alphabetically or in editorial language order."""
    query = db.select(model)
    if model in (ScholarshipRecipient, Church):
        query = query.options(db.joinedload(model.country))
        names = [model.name] if model is Church else [model.last_name, model.first_name]
        query = query.order_by(*(db.func.lower(name) for name in names), model.id)
    elif model is Country:
        query = query.order_by(db.func.lower(Country.name), Country.iso_code)
    else:
        if editor:
            query = query.where(Language.active)
        query = query.order_by(Language.sort_order, Language.code)
    return {"items": [serialize(row, editor=editor) for row in db.session.scalars(query)]}


def lookup(model, key, *, lock=False):
    """Return a single record or raise a not-found error."""
    row = db.session.get(model, key, with_for_update=lock)
    if row is None:
        raise NotFound()
    return row


def clean(value):
    """Return a trimmed, non-empty display name."""
    if not value.strip():
        raise BadRequest()
    return value.strip()


def save_country(data, ident=None):
    """Create or update a country while preserving its references."""
    row = Country() if ident is None else lookup(Country, ident, lock=True)
    if "name" in data:
        row.name = clean(data["name"])
    if "iso_code" in data:
        row.iso_code = data["iso_code"].upper()
    return persist(row, "created" if ident is None else "updated")


def save_language(data, code=None):
    """Save a language and atomically transfer the default when requested."""
    rows = list(db.session.scalars(db.select(Language).order_by(Language.code).with_for_update()))
    default = next((item for item in rows if item.is_default), None)
    if code is None:
        if any(item.code.lower() == data["code"].lower() for item in rows):
            raise Conflict("duplicate_code")
        row = Language(code=data["code"], active=True, is_default=False,
                       sort_order=max((item.sort_order for item in rows), default=0) + 1)
    else:
        row = lookup(Language, code)
    active = data.get("active", row.active)
    selected = data.get("is_default", row.is_default or not rows)
    if (selected and not active) or (not selected and (row is default or not rows)):
        raise Conflict("default_language")
    if selected and default is not None and default is not row:
        if not current_user.has_permission(Permission.LANGUAGES_UPDATE):
            raise Forbidden()
        default.is_default = False
        db.session.flush()
    row.active, row.is_default = active, selected
    row.sort_order = data.get("sort_order", row.sort_order)
    if row.sort_order > 2147483647:
        raise Conflict("order_changed")
    for field in ("name", "native_name"):
        if field in data:
            setattr(row, field, clean(data[field]))
    return persist(row, "created" if code is None else "updated")


def remove(model, key):
    """Delete an unused record, protecting the default language and all foreign keys."""
    row = lookup(model, key, lock=True)
    if model is Language and row.is_default:
        raise Conflict("default_language")
    references = {
        Language: [PublicationTranslation.language_code],
        Country: [Church.country_id, ScholarshipRecipient.country_id,
                  news_country.c.country_id, travel_report_country.c.country_id],
        Church: [ChurchInformation.church_id, ScholarshipProfile.church_id],
        ScholarshipRecipient: [ScholarshipProfile.recipient_id],
    }[model]
    if any(db.session.scalar(db.select(db.exists().where(column == key))) for column in references):
        raise Conflict("record_in_use")
    db.session.delete(row)
    db.session.flush()
    persist(row, "deleted")


def persist(row, action):
    """Commit the record and its audit event together."""
    if action != "deleted":
        db.session.add(row)
        db.session.flush()
        result = serialize(row)
    resource, attr = {
        Country: ("country", "iso_code"), Language: ("language", "code"),
        Church: ("church", "id"), ScholarshipRecipient: ("recipient", "id"),
    }[type(row)]
    audit(current_user, f"{resource}.{action}:{getattr(row, attr)}")
    db.session.commit()
    if action != "deleted":
        return result


def reorder_languages(codes):
    """Replace the full language order, including inactive languages, in one transaction."""
    rows = db.session.scalars(db.select(Language).order_by(Language.code).with_for_update())
    by_code = {row.code: row for row in rows}
    if len(codes) != len(by_code) or set(codes) != by_code.keys():
        raise Conflict("order_changed")
    if any(by_code[code].sort_order != position for position, code in enumerate(codes, 1)):
        for position, code in enumerate(codes, 1):
            by_code[code].sort_order = position
        audit(current_user, "language.reordered")
        db.session.commit()


def save_directory(model, data, ident=None):
    """Save a church or scholarship recipient with a valid country and optional image."""
    row = model() if ident is None else lookup(model, ident, lock=True)
    if "country_id" in data:
        country = db.session.get(Country, data["country_id"])
        if not country:
            raise BadRequest("Unknown country")
        row.country = country
    image_field = "logo_id" if model is Church else "profile_picture_id"
    if image_field in data:
        if not current_user.has_permission(Permission.MEDIA_READ):
            raise Forbidden()
        media_id = data[image_field]
        if media_id is not None:
            with db.session.no_autoflush:
                image = db.session.get(Media, media_id)
            if not image or not image.mime_type.startswith("image/"):
                raise BadRequest("Invalid image")
        setattr(row, image_field, media_id)
    if model is Church:
        if "name" in data:
            row.name = clean(data["name"])
        if "abbreviation" in data:
            row.abbreviation = (data["abbreviation"] or "").strip() or None
    else:
        if "first_name" in data:
            row.first_name = clean(data["first_name"])
        if "last_name" in data:
            row.last_name = (data["last_name"] or "").strip() or None
        if "is_former" in data:
            row.is_former = data["is_former"]
        for field in ("scholarship_start", "scholarship_end"):
            year = field + "_year"
            if data.get(field) and data.get(year):
                raise BadRequest("Ambiguous scholarship date")
            if field in data or data.get(year):
                try:
                    value = date.fromisoformat(data[field]) if data.get(field) else None
                except ValueError as exc:
                    raise BadRequest("Invalid date") from exc
                setattr(row, field, value)
            if year in data or data.get(field):
                setattr(row, year, data.get(year))
        start = row.scholarship_start.year if row.scholarship_start else row.scholarship_start_year
        end = row.scholarship_end.year if row.scholarship_end else row.scholarship_end_year
        if ((start and end and end < start) or
                (row.scholarship_start and row.scholarship_end and row.scholarship_end < row.scholarship_start)):
            raise BadRequest("invalid_scholarship_period")
    return persist(row, "created" if ident is None else "updated")
