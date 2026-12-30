from flask_security import current_user
from sqlalchemy.orm import joinedload, selectinload
from werkzeug.exceptions import Forbidden

from ...extensions import db
from ...models import Publication as Pub, PublicationTranslation as Translation
from .details import MODELS, serialize
from .versions import summary


def describe(detail):
    """Return publication metadata and translation headers without editor documents."""
    p = detail.publication
    return dict(id=p.id, type=detail.__tablename__, status=p.status, version=p.version,
                author=dict(id=p.author_id, first_name=p.author.first_name, last_name=p.author.last_name),
                created_at=p.created_at.isoformat(), updated_at=p.updated_at.isoformat(),
                published_at=p.published_at.isoformat() if p.published_at else None,
                details=serialize(detail), translations=[summary(t) for t in p.translations])


def search(args):
    """Filter by authorized publication types before counting or paginating results."""
    filters = []
    kinds = []
    for kind, model in MODELS.items():
        if args.get("type", kind) != kind or not current_user.has_permission(kind + ".read"):
            continue
        kinds.append(kind)
        test = model.publication_id == Pub.id
        if "country_id" in args:
            if hasattr(model, "countries"):
                test &= model.countries.any(id=int(args["country_id"]))
            else:
                continue
        filters.append(db.select(model.publication_id).where(test).exists())
    if not kinds:
        raise Forbidden()
    if not filters:
        return {"items": [], "total": 0}
    query = db.select(Pub).where(db.or_(*filters))
    if "status" in args:
        query = query.where(Pub.status == args["status"])
    if "author_id" in args:
        query = query.where(Pub.author_id == int(args["author_id"]))
    conditions = []
    if "language" in args:
        conditions.append(Translation.language_code == args["language"])
    if "search" in args:
        conditions.append(Translation.title.icontains(args["search"], autoescape=True))
    if conditions:
        query = query.where(Pub.translations.any(db.and_(*conditions)))
    total = db.session.scalar(db.select(db.func.count()).select_from(query.subquery()))
    query = query.options(joinedload(Pub.author), selectinload(Pub.translations).defer(Translation.content))
    for kind in kinds:
        loader = joinedload(getattr(Pub, kind))
        if hasattr(MODELS[kind], "countries"):
            loader = loader.selectinload(MODELS[kind].countries)
        query = query.options(loader)
    sort = args.get("sort", "-updated_at")
    column = getattr(Pub, sort.lstrip("-"))
    query = query.order_by(column.desc() if sort.startswith("-") else column, Pub.id.desc())
    query = query.limit(int(args.get("limit", 30))).offset(int(args.get("offset", 0)))
    items = []
    for row in db.session.scalars(query):
        detail = next(getattr(row, k) for k in kinds if getattr(row, k) is not None)
        items.append(describe(detail))
    return {"items": items, "total": total}
