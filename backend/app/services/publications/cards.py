from collections import defaultdict

from sqlalchemy.orm import joinedload

from ...extensions import db
from ...models import Church, Country, Media, ScholarshipRecipient
from ...models.PublicationRevision import revision_media


def card_data(rows):
    """Build public list metadata using only assets attached to each live revision."""
    if not rows:
        return {}
    media = defaultdict(dict)
    links = revision_media.c
    query = db.select(links.revision_id, Media.id, Media.mime_type).join_from(
        revision_media, Media, links.media_id == Media.id
    ).where(links.revision_id.in_([r.id for r, *_ in rows]))
    for revision, ident, mime in db.session.execute(query):
        media[revision][ident] = mime

    def references(model, field):
        ids = {(r.details or {}).get(field) for r, *_ in rows} - {None}
        if not ids:
            return {}
        query = db.select(model).where(model.id.in_(ids)).options(joinedload(model.country))
        return {r.id: r for r in db.session.scalars(query)}

    recipients = references(ScholarshipRecipient, "recipient_id")
    churches = references(Church, "church_id")
    country_ids = {i for r, *_ in rows for i in (r.details or {}).get("country_ids", [])}
    names = dict(db.session.execute(db.select(Country.id, Country.name).where(Country.id.in_(country_ids))).all())
    result = {}
    for row, _, _, kind in rows:
        assets = media[row.id]
        details = row.details or {}
        card = result[row.id] = {}
        cover = details.get("thumbnail_id")
        if kind == "scholarship_profile":
            person = recipients.get(details.get("recipient_id"))
            if person:
                cover = person.profile_picture_id
                card.update(former=person.is_former, countries=[person.country.name],
                            start_year=person.scholarship_start_year or getattr(person.scholarship_start, "year", None),
                            end_year=person.scholarship_end_year or getattr(person.scholarship_end, "year", None))
        elif kind == "church_information":
            church = churches.get(details.get("church_id"))
            if church:
                cover = church.logo_id
                card.update(abbreviation=church.abbreviation, countries=[church.country.name])
        elif details.get("country_ids"):
            card["countries"] = sorted(names[i] for i in details["country_ids"] if i in names)
        if kind in {"event", "travel_report", "revista", "yearly_report"}:
            photos = []
            for block in row.content.get("content", []):
                if block["type"] == "gallery":
                    photos.extend(n["attrs"]["mediaId"] for n in block["content"])
                ident = block.get("attrs", {}).get("mediaId")
                if assets.get(ident) == "application/pdf" and kind != "event":
                    card.setdefault("pdf_id", ident)
                if kind == "travel_report" and not cover and block["type"] == "image":
                    cover = ident
            if photos:
                card["photo_count"] = len(photos)
                cover = cover or photos[0]
        if assets.get(cover, "").startswith("image/"):
            card["cover_id"] = cover
    return result
