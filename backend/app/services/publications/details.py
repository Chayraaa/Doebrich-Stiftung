import re
from datetime import date, datetime

from flask_security import current_user
from werkzeug.exceptions import BadRequest, Forbidden, NotFound

from ...extensions import db
from ...models import (Church, ChurchInformation, Country, Event, FoundationNews, Media,
                       News, Page, Publication, Revista, ScholarshipProfile,
                       ScholarshipRecipient, TravelReport, YearlyReport)

MODELS = {model.__tablename__: model for model in (
    News, FoundationNews, TravelReport, YearlyReport, Event, Revista, Page,
    ChurchInformation, ScholarshipProfile,
)}


def require(kind, action):
    """Require the permission for a specific editorial operation."""
    if not current_user.has_permission(f"{kind}.{action}"):
        raise Forbidden()


def scopes():
    """Resolve each publication's permission type from its top-level ancestor."""
    kind = db.case(*[(db.exists().where(model.publication_id == Publication.id), name)
                     for name, model in MODELS.items()])
    roots = db.select(Publication.id, kind.label("kind")).where(
        Publication.parent_id.is_(None)).cte("publication_scopes", recursive=True)
    return roots.union_all(db.select(Publication.id, roots.c.kind).join(
        roots, Publication.parent_id == roots.c.id).where(db.exists().where(Page.publication_id == Publication.id)))


def scope(pid):
    """Return the permission type of an existing publication, failing closed."""
    tree = scopes()
    kind = db.session.scalar(db.select(tree.c.kind).where(tree.c.id == pid))
    if not kind:
        raise NotFound()
    return kind


def lock_hierarchy(*, changing=False):
    """Keep ancestry stable during writes while allowing parallel content edits."""
    if db.session.get_bind().dialect.name == "postgresql":
        lock = "pg_advisory_xact_lock" if changing else "pg_advisory_xact_lock_shared"
        db.session.execute(db.text(f"SELECT {lock}(48017393)"))


def lookup(publication_id, action=None, *, lock=False):
    """Resolve the actual subtype and reject missing or ambiguous publications."""
    query = db.select(Publication).filter_by(id=publication_id)
    if lock:
        lock_hierarchy()
        query = query.with_for_update()
    publication = db.session.scalar(query)
    if not publication:
        raise NotFound()
    matches = [getattr(publication, k) for k in MODELS if getattr(publication, k) is not None]
    if len(matches) != 1:
        raise NotFound()
    detail = matches[0]
    if action:
        require(scope(publication_id) if publication.parent_id else detail.__tablename__, action)
    return detail


def serialize(detail):
    """Return a JSON-compatible snapshot of the subtype fields."""
    result = {}
    for column in detail.__table__.columns:
        if column.primary_key:
            continue
        value = getattr(detail, column.name)
        if column.name.startswith("supplement_") and value is None:
            continue
        result[column.name] = value.isoformat() if isinstance(value, date) else value
    if isinstance(detail, (News, TravelReport)):
        result["country_ids"] = sorted(country.id for country in detail.countries)
    return result


def apply(detail, data):
    """Validate references and apply only fields belonging to the actual subtype."""
    for key, value in data.items():
        if key == "country_ids" and isinstance(detail, (News, TravelReport)):
            countries = db.session.scalars(db.select(Country).where(Country.id.in_(value))).all()
            if len(countries) != len(value):
                raise BadRequest("Unknown or duplicate country")
            detail.countries = countries
            continue
        if key not in detail.__table__.columns or key == "publication_id":
            raise BadRequest("Invalid detail field")
        if value is not None:
            if key in ("start_date", "end_date"):
                value = datetime.fromisoformat(value)
                if value.tzinfo is None:
                    raise BadRequest("Time zone required")
            elif key in ("travel_start", "travel_end"):
                value = date.fromisoformat(value)
            elif key == "supplement_links":
                for link in value:
                    if not re.fullmatch(r"/de/[\w/-]+", link["path"]):
                        raise BadRequest("Invalid supplement path")
            elif key == "supplement_page":
                if not re.fullmatch(r"/de/[\w/-]+", value):
                    raise BadRequest("Invalid supplement path")
            elif key == "supplement_pdf_id":
                require("media", "read")
                pdf = db.session.get(Media, value)
                if not pdf or pdf.mime_type != "application/pdf":
                    raise BadRequest("Invalid supplement PDF")
            elif key == "thumbnail_id":
                require("media", "read")
                image = db.session.get(Media, value)
                if not image or not image.mime_type.startswith("image/"):
                    raise BadRequest("Invalid thumbnail")
            elif key in ("church_id", "recipient_id"):
                model = Church if key == "church_id" else ScholarshipRecipient
                if not db.session.get(model, value):
                    raise BadRequest("Unknown reference")
        setattr(detail, key, value)
    if isinstance(detail, Revista) and detail.supplement_page and detail.supplement_pdf_id:
        raise BadRequest("Choose either a page or a PDF")
