from datetime import date, datetime, timezone

from sqlalchemy import case, extract, select
from sqlalchemy.orm import selectinload
from werkzeug.exceptions import BadRequest

from ...extensions import db
from ...models import (Church, Country, Language, Page, Publication as Pub, PublicationRevision as Revision,
                       PublicationTranslation as Tr, ScholarshipRecipient as Recipient, User)
from .details import MODELS, serialize


def values(args, key):
    """Read a comma-separated selection from the catalog query."""
    return args[key].split(",") if args.get(key) else []


def numbers(args, key):
    """Reject invalid or out-of-range numeric filter values."""
    parts = values(args, key)
    if any(not p.isascii() or not p.isdigit() or not 1 <= int(p) <= 2147483647 for p in parts):
        raise BadRequest("Invalid numeric selection")
    return list(map(int, parts))


def period(model, args):
    """Match trips and scholarships overlapping an inclusive calendar range."""
    start = date.fromisoformat(args["period_from"]) if "period_from" in args else None
    end = date.fromisoformat(args["period_to"]) if "period_to" in args else None
    if model.__tablename__ == "travel_report":
        lower = db.func.coalesce(model.travel_start, model.travel_end)
        upper = db.func.coalesce(model.travel_end, model.travel_start)
        return db.and_(upper >= start if start else True, lower <= end if end else True)
    if model.__tablename__ != "scholarship_profile":
        return False
    r = Recipient
    checks = [db.or_(r.scholarship_start.isnot(None), r.scholarship_start_year.isnot(None),
                     r.scholarship_end.isnot(None), r.scholarship_end_year.isnot(None))]
    if start:
        checks.append(db.or_(r.scholarship_end >= start, r.scholarship_end_year >= start.year,
                             db.and_(r.scholarship_end.is_(None), r.scholarship_end_year.is_(None),
                                     r.is_former.is_(False))))
    if end:
        checks.append(db.or_(r.scholarship_start <= end, r.scholarship_start_year <= end.year))
    return model.recipient.has(db.and_(*checks))


def subtype(model, args):
    """Constrain a publication type by its own metadata and related records."""
    kind = model.__tablename__
    checks = [model.publication_id == Pub.id]
    countries = numbers(args, "countries")
    if "country_id" in args:
        checks.append(model.countries.any(id=int(args["country_id"])) if hasattr(model, "countries") else False)
    if countries:
        if hasattr(model, "countries"):
            checks.append(model.countries.any(Country.id.in_(countries)))
        elif kind == "church_information":
            checks.append(model.church.has(Church.country_id.in_(countries)))
        elif kind == "scholarship_profile":
            checks.append(model.recipient.has(Recipient.country_id.in_(countries)))
        else:
            return False
    if "no_cover" in values(args, "quality"):
        checks.append(model.thumbnail_id.is_(None) if hasattr(model, "thumbnail_id") else False)
    for param, field in (("churches", "church_id"), ("issues", "issue_number")):
        if param in args:
            checks.append(getattr(model, field).in_(numbers(args, param)) if hasattr(model, field) else False)
    if "years" in args:
        if kind == "event":
            year = extract("year", model.start_date)
        elif kind in ("revista", "yearly_report"):
            year = model.release_year if kind == "revista" else model.year
        else:
            return False
        checks.append(year.in_(numbers(args, "years")))
    if "period_from" in args or "period_to" in args:
        checks.append(period(model, args))
    if "location" in args or "event_time" in args:
        if kind != "event":
            return False
        if "location" in args:
            checks.append(model.location.icontains(args["location"], autoescape=True))
        if "event_time" in args:
            upcoming = db.func.coalesce(model.end_date, model.start_date) >= datetime.now(timezone.utc)
            checks.append(upcoming if args["event_time"] == "upcoming" else ~upcoming)
    if "path" in args or "section" in args:
        if kind != "page":
            return False
        if "path" in args:
            checks.append(model.identifier.icontains(args["path"].strip("/"), autoescape=True))
        if "section" in args:
            checks.append(model.identifier.istartswith(args["section"].strip("/") + "/", autoescape=True))
    return select(model.publication_id).where(*checks).exists()


def common(query, args):
    """Combine author, date, translation and quality filters before pagination."""
    quality = set(values(args, "quality"))
    if quality - {"no_cover", "missing", "changes"}:
        raise BadRequest("Unknown quality filter")
    for key, column in (("authors", Pub.author_id), ("editor_ids", Pub.editor_id)):
        if key in args:
            query = query.where(column.in_(numbers(args, key)))
    timestamp = getattr(Pub, args.get("date_field", "updated_at"))
    for key in ("since", "until"):
        if key in args:
            instant = datetime.fromisoformat(args[key])
            if instant.tzinfo is None:
                raise BadRequest("Time zone required")
            query = query.where(timestamp >= instant if key == "since" else timestamp < instant)
    codes = values(args, "languages")
    mode = args.get("translation", "present")
    if mode == "missing" or "missing" in quality:
        missing = select(Language.code).where(Language.active, ~Language.translations.any(Tr.publication_id == Pub.id)).correlate(Pub)
        if codes and mode == "missing":
            missing = missing.where(Language.code.in_(codes))
        query = query.where(missing.exists())
    conditions = []
    if codes and mode != "missing":
        conditions.append(Tr.language_code.in_(codes))
    if mode == "unpublished":
        conditions.append(Tr.published_revision_id.is_(None))
    if "language" in args:
        conditions.append(Tr.language_code == args["language"])
    if "search" in args:
        conditions.append(Tr.title.icontains(args["search"], autoescape=True))
    if conditions:
        query = query.where(Pub.translations.any(db.and_(*conditions)))
    return query


def ordering(key, args, kinds):
    """Build a sortable expression using the same preferred translation as the list."""
    if key == "title":
        preferred = values(args, "languages") if args.get("translation") != "missing" else []
        lang = preferred[0] if preferred else args.get("preferred", args.get("language", "de"))
        return (select(db.func.lower(Tr.title)).where(Tr.publication_id == Pub.id)
                .order_by((Tr.language_code == lang).desc(), Tr.language_code).limit(1).scalar_subquery())
    if key == "languages":
        return select(db.func.count(Tr.id)).where(Tr.publication_id == Pub.id).scalar_subquery()
    if key == "status":
        return case({"draft": 0, "published": 1, "archived": 2}, value=Pub.status)
    if key == "type":
        return case(*[(getattr(Pub, k).has(), i) for i, k in enumerate(kinds)])
    if key == "path":
        return select(Page.identifier).where(Page.publication_id == Pub.id).scalar_subquery()
    if key in ("author", "editor"):
        return (select(db.func.lower(User.first_name + " " + User.last_name))
                .where(User.id == getattr(Pub, key + "_id")).scalar_subquery())
    return getattr(Pub, key)


def changed(query, kinds):
    """Compare live documents and shared details with their working copies."""

    differences = Pub.translations.any(db.or_(
        Tr.published_revision_id.is_(None),
        Tr.published_revision.has(db.or_(Revision.title != Tr.title, Revision.content != Tr.content))))
    # Compare serialized metadata separately to handle dates and country associations.
    ids = set()
    for kind in kinds:
        model = MODELS[kind]
        rows = (select(model, Revision.details).join(Tr, Tr.publication_id == model.publication_id)
                .join(Revision, Revision.id == Tr.published_revision_id)
                .where(model.publication_id.in_(query.with_only_columns(Pub.id))))
        if hasattr(model, "countries"):
            rows = rows.options(selectinload(model.countries))
        for detail, snapshot in db.session.execute(rows):
            # Older profile snapshots predate the optional church assignment.
            if kind == "scholarship_profile":
                snapshot = {"church_id": None, **(snapshot or {})}
            if serialize(detail) != snapshot:
                ids.add(detail.publication_id)
    return query.where(Pub.status == "published", db.or_(differences, Pub.id.in_(ids)))
