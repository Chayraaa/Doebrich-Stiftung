from flask_security import current_user
from sqlalchemy.orm import joinedload, selectinload
from werkzeug.exceptions import Forbidden

from ...extensions import db
from ...models import Publication as Pub, PublicationTranslation as Translation
from .details import MODELS, serialize
from .versions import summary
from .filters import changed, common, ordering, subtype, values


def describe(detail):
    """Return publication metadata and translation headers without editor documents."""
    p = detail.publication
    return dict(id=p.id, type=detail.__tablename__, status=p.status, version=p.version,
                editor=dict(id=p.editor.id, first_name=p.editor.first_name, last_name=p.editor.last_name) if p.editor else None,
                author=dict(id=p.author_id, first_name=p.author.first_name, last_name=p.author.last_name),
                created_at=p.created_at.isoformat(), updated_at=p.updated_at.isoformat(),
                published_at=p.published_at.isoformat() if p.published_at else None,
                details=serialize(detail), translations=[summary(t) for t in p.translations])


def search(args):
    """Filter by authorized publication types before counting or paginating results."""
    requested = values(args, "kinds") or list(MODELS)
    kinds = [k for k in dict.fromkeys(requested) if k in MODELS and args.get("type", k) == k
             and current_user.has_permission(k + ".read")]
    if not kinds:
        raise Forbidden()
    query = db.select(Pub).where(db.or_(*(subtype(MODELS[k], args) for k in kinds)))
    if "status" in args:
        query = query.where(Pub.status == args["status"])
    if "author_id" in args:
        query = query.where(Pub.author_id == int(args["author_id"]))
    query = common(query, args)
    if "changes" in values(args, "quality"):
        query = changed(query, kinds)
    total = db.session.scalar(db.select(db.func.count()).select_from(query.subquery()))
    query = query.options(joinedload(Pub.author), joinedload(Pub.editor), selectinload(Pub.translations).defer(Translation.content))
    for kind in kinds:
        loader = joinedload(getattr(Pub, kind))
        if hasattr(MODELS[kind], "countries"):
            loader = loader.selectinload(MODELS[kind].countries)
        query = query.options(loader)
    sort = args.get("sort", "-updated_at")
    column = ordering(sort.lstrip("-"), args, kinds)
    query = query.order_by((column.desc() if sort.startswith("-") else column.asc()).nulls_last(), Pub.id.desc())
    query = query.limit(int(args.get("limit", 30))).offset(int(args.get("offset", 0)))
    items = []
    for row in db.session.scalars(query):
        detail = next(getattr(row, k) for k in kinds if getattr(row, k) is not None)
        items.append(describe(detail))
    return {"items": items, "total": total}
