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


def lookup(publication_id, action=None, *, lock=False):
    """Resolve the actual subtype and reject missing or ambiguous publications."""
    query = db.select(Publication).filter_by(id=publication_id)
    if lock:
        query = query.with_for_update()
    publication = db.session.scalar(query)
    if not publication:
        raise NotFound()
    matches = [getattr(publication, k) for k in MODELS if getattr(publication, k) is not None]
    if len(matches) != 1:
        raise NotFound()
    detail = matches[0]
    if action:
        require(detail.__tablename__, action)
    return detail


def serialize(detail):
    """Return a JSON-compatible snapshot of the subtype fields."""
    result = {}
    for column in detail.__table__.columns:
        if column.primary_key:
            continue
        value = getattr(detail, column.name)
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
