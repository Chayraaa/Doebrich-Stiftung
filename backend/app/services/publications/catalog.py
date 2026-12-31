from flask_security import current_user
from sqlalchemy.orm import joinedload, selectinload
from werkzeug.exceptions import BadRequest, Forbidden
from .details import require, scope, scopes

from ...extensions import db
from ...models import Publication as Pub, PublicationTranslation as Translation
from .details import MODELS, serialize
from .versions import summary
from .filters import changed, common, ordering, subtype, values


def assign(detail, data):
    """Move a page within the editorial hierarchy without changing its public path."""
    pub = detail.publication
    if "sort_order" in data:
        pub.sort_order = data["sort_order"]
    if "parent_id" not in data or data["parent_id"] == pub.parent_id:
        return
    parent = data["parent_id"]
    target = scope(parent) if parent is not None else "page"
    require(target, "read")
    if pub.id is not None:
        source = scope(pub.id)
        require(source, "read")
        require(target, "update")
        if source != target:
            require(target, "create")
    if parent is not None:
        seen = {pub.id}
        current = parent
        while current is not None:
            if current in seen:
                raise BadRequest("Circular page hierarchy")
            seen.add(current)
            current = db.session.scalar(db.select(Pub.parent_id).where(Pub.id == current))
    pub.parent_id = parent


def readable_ids(kinds):
    """Select identifiers of publications visible in the selected categories."""
    return db.select(Pub.id).where(db.or_(*(getattr(Pub, k).has() for k in kinds)))


def hierarchy_options():
    """Return lightweight, permission-filtered parent and child choices."""
    kinds = [k for k in MODELS if current_user.has_permission(k + ".read")]
    if not kinds:
        return {"items": []}
    tree = scopes()
    query = db.select(Pub, tree.c.kind).join(tree, Pub.id == tree.c.id).where(
        tree.c.kind.in_(kinds)).options(
        selectinload(Pub.translations).load_only(Translation.title, Translation.language_code),
        joinedload(Pub.page))
    rows = db.session.execute(query.order_by(Pub.sort_order, Pub.id))
    return {"items": [dict(id=p.id, parent_id=p.parent_id, permission_type=kind,
                           type="page" if p.parent_id else kind,
                           version=p.version, status=p.status,
                           identifier=p.page.identifier if p.page else None,
                           titles={t.language_code: t.title for t in p.translations}) for p, kind in rows]}


def describe(detail, permission_type=None):
    """Return publication metadata and translation headers without editor documents."""
    p = detail.publication
    return dict(id=p.id, permission_type=permission_type or (scope(p.id) if p.parent_id else detail.__tablename__),
                parent_id=p.parent_id, sort_order=p.sort_order, type=detail.__tablename__, status=p.status, version=p.version,
                editor=dict(id=p.editor.id, first_name=p.editor.first_name, last_name=p.editor.last_name) if p.editor else None,
                author=dict(id=p.author_id, first_name=p.author.first_name, last_name=p.author.last_name),
                created_at=p.created_at.isoformat(), updated_at=p.updated_at.isoformat(),
                published_at=p.published_at.isoformat() if p.published_at else None,
                details=serialize(detail), translations=[summary(t) for t in p.translations])


def search(args):
    """Filter by authorized publication types before counting or paginating results."""
    readable = [k for k in MODELS if current_user.has_permission(k + ".read")]
    tree = scopes()
    authorized = db.select(tree.c.id).where(tree.c.kind.in_(readable))
    requested = values(args, "kinds") or list(MODELS)
    kinds = [k for k in dict.fromkeys(requested) if k in MODELS and args.get("type", k) == k
             and (k in readable or (k == "page" and readable))]
    if not kinds:
        raise Forbidden()
    mode = args.get("hierarchy")
    selected = db.or_(*(subtype(MODELS[k], args) for k in kinds))
    if mode == "tree" and kinds == ["page"]:
        # Include readable non-page parents as context, once per branch.
        kinds = list(dict.fromkeys([*readable, "page"]))
        parent_ids = db.select(Pub.parent_id).where(Pub.page.has(), Pub.parent_id.is_not(None))
        selected = db.or_(selected, db.and_(~Pub.page.has(), Pub.id.in_(parent_ids),
                                            Pub.id.in_(readable_ids(kinds))))
    query = db.select(Pub).where(selected, Pub.id.in_(authorized))
    if mode == "tree":
        query = query.where(db.or_(Pub.parent_id.is_(None), ~Pub.parent_id.in_(readable_ids(kinds))))
    elif mode == "roots":
        query = query.where(Pub.parent_id.is_(None))
    elif mode == "children":
        query = query.where(Pub.parent_id.is_not(None))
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
    for row, kind in db.session.execute(query.add_columns(tree.c.kind).join(tree, Pub.id == tree.c.id)):
        detail = next(getattr(row, k) for k in kinds if getattr(row, k) is not None)
        items.append(describe(detail, kind))
    if mode == "tree":
        parents = {item["id"]: item for item in items}
        while parents:
            children = db.select(Pub).where(Pub.parent_id.in_(parents), Pub.page.has(), Pub.id.in_(authorized)).options(
                joinedload(Pub.page), joinedload(Pub.author), joinedload(Pub.editor),
                selectinload(Pub.translations).defer(Translation.content)
            ).order_by(Pub.sort_order, Pub.id)
            level = {}
            for child in db.session.scalars(children):
                level[child.id] = describe(child.page, parents[child.parent_id]["permission_type"])
                parents[child.parent_id].setdefault("children", []).append(level[child.id])
            parents = level
    return {"items": items, "total": total}
