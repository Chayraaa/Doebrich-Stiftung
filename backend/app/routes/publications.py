from flask import Blueprint, request
from flask_security import current_user
from sqlalchemy import case
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import defer
from werkzeug.exceptions import BadRequest, Conflict, HTTPException, NotFound

from ..extensions import db
from ..models import Church, Country, ScholarshipRecipient, User
from ..services.users import can_list_users
from ..services.publications.cards import card_data
from ..models import Language, Publication, PublicationRevision as Revision
from ..security import authenticated, public
from ..services.publications import catalog, details, versions, workflow

editor = Blueprint("editor", __name__)


@editor.errorhandler(HTTPException)
def error(exc):
    db.session.rollback()
    return {"error": exc.description}, exc.code


@editor.errorhandler(IntegrityError)
def conflict(exc):
    db.session.rollback()
    return {"error": "Duplicate or invalid publication data"}, 409


@editor.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


def editing(pid, action="update"):
    """Lock the publication before reading version counters or changing its children."""
    detail = details.lookup(pid, action, lock=True)
    if detail.publication.status == "archived":
        raise Conflict("Restore the publication before editing")
    return detail


@editor.get("/editor-options")
@authenticated
def options():
    """Provide filter and editor choices for authorized publication types."""
    if request.args.get("scope") == "hierarchy":
        from ..services.publications.catalog import hierarchy_options
        return hierarchy_options()
    result = {}
    catalog = request.args.get("scope") == "catalog"
    if catalog and can_list_users(current_user):
        result["users"] = [dict(id=u.id, first_name=u.first_name, last_name=u.last_name)
                           for u in db.session.execute(db.select(User.id, User.first_name, User.last_name)
                                                      .order_by(User.first_name, User.last_name, User.id))]
    for key, model, kinds in (
        ("countries", Country, ("news", "travel_report", "church_information", "scholarship_profile")),
        ("churches", Church, ("church_information", "scholarship_profile")),
        ("recipients", ScholarshipRecipient, ("scholarship_profile",)),
    ):
        if catalog and key == "recipients":
            continue
        if key == "countries" and not catalog:
            kinds = ("news", "travel_report")
        actions = ("read",) if catalog else ("create", "update")
        if not any(current_user.has_permission(f"{kind}.{action}")
                   for kind in kinds for action in actions):
            continue
        label = (db.func.trim(model.first_name + " " + db.func.coalesce(model.last_name, ""))
                 if model is ScholarshipRecipient else model.name)
        rows = db.session.execute(db.select(model.id, label).order_by(label, model.id))
        result[key] = [dict(id=ident, name=name) for ident, name in rows]
    return result


@editor.get("/publications")
@authenticated
def index():
    return catalog.search(request.args)


@editor.post("/publications")
@authenticated
def create():
    data = request.get_json()
    kind = data["type"]
    if kind == "page" and data.get("parent_id") is not None:
        details.lock_hierarchy()
        details.require(details.scope(data["parent_id"]), "create")
    else:
        details.require(kind, "create")
    with db.session.no_autoflush:
        detail = details.MODELS[kind](publication=Publication(author_id=current_user.id, editor_id=current_user.id))
        details.apply(detail, data["details"])
        catalog.assign(detail, data)
        db.session.add(detail)
        versions.save(detail, data["translation"])
    db.session.commit()
    return catalog.describe(detail), 201


@editor.get("/publications/<int:pid>")
@authenticated
def read(pid):
    return catalog.describe(details.lookup(pid, "read"))


@editor.patch("/publications/<int:pid>")
@authenticated
def update(pid):
    data = request.get_json()
    if "parent_id" in data:
        details.lock_hierarchy(changing=True)
    detail = editing(pid)
    if detail.__tablename__ != data["type"]:
        raise BadRequest("Publication type cannot change")
    versions.check_version(detail.publication, data)
    with db.session.no_autoflush:
        details.apply(detail, data["details"])
        catalog.assign(detail, data)
    detail.publication.version += 1
    workflow.touch(detail.publication)
    db.session.commit()
    return catalog.describe(detail)


@editor.delete("/publications/<int:pid>")
@authenticated
def delete(pid):
    details.lock_hierarchy(changing=True)
    pub = details.lookup(pid, "delete", lock=True).publication
    if pub.status == "published":
        raise Conflict("Withdraw all languages first")
    db.session.execute(db.update(Publication).where(Publication.parent_id == pid)
                       .values(parent_id=None, updated_at=Publication.updated_at))
    db.session.delete(pub)
    db.session.commit()
    return "", 204


@editor.get("/publications/<int:pid>/translations")
@authenticated
def translations(pid):
    pub = details.lookup(pid, "read").publication
    return {"items": [versions.summary(row) for row in pub.translations]}


@editor.post("/publications/<int:pid>/translations")
@authenticated
def add_translation(pid):
    detail = editing(pid)
    row = versions.save(detail, request.get_json())
    workflow.touch(detail.publication)
    db.session.commit()
    return versions.summary(row, True), 201


base = "/publications/<int:pid>/translations/<code>"


@editor.get(base)
@editor.get(base + "/preview")
@editor.get(base + "/media")
@authenticated
def get_translation(pid, code):
    detail = details.lookup(pid, "read")
    row = versions.find_translation(detail.publication, code)
    if request.url_rule.rule.endswith("/media"):
        details.require("media", "read")
        return {"items": versions.summary(row, True)["media"]}
    return {**versions.summary(row, True), "details": details.serialize(detail)}


@editor.patch(base)
@authenticated
def edit_translation(pid, code):
    detail = editing(pid)
    row = versions.find_translation(detail.publication, code)
    versions.save(detail, request.get_json(), row)
    workflow.touch(detail.publication)
    db.session.commit()
    return versions.summary(row, True)


@editor.delete(base)
@authenticated
def delete_translation(pid, code):
    detail = editing(pid, "delete")
    row = versions.find_translation(detail.publication, code)
    if row.published_revision_id or len(detail.publication.translations) == 1:
        raise Conflict("Cannot delete the last or a published translation")
    db.session.delete(row)
    workflow.touch(detail.publication)
    db.session.commit()
    return "", 204


@editor.get(base + "/revisions")
@authenticated
def revisions(pid, code):
    row = versions.find_translation(details.lookup(pid, "read").publication, code)
    query = (db.select(Revision).filter_by(translation_id=row.id).order_by(Revision.id.desc())
             .options(defer(Revision.content), defer(Revision.details)))
    return {"items": [versions.revision_data(r) for r in db.session.scalars(query)]}


@editor.get(base + "/revisions/<int:rid>")
@editor.post(base + "/revisions/<int:rid>/restore")
@authenticated
def revision(pid, code, rid):
    restore = request.method == "POST"
    detail = editing(pid) if restore else details.lookup(pid, "read")
    row = versions.find_translation(detail.publication, code)
    snapshot = db.session.scalar(db.select(Revision).filter_by(id=rid, translation_id=row.id))
    if not snapshot:
        raise NotFound()
    if not restore:
        return versions.revision_data(snapshot, True)
    versions.save(detail, dict(version=request.get_json()["version"],
                               title=snapshot.title, content=snapshot.content), row)
    workflow.touch(detail.publication)
    db.session.commit()
    return versions.summary(row, True)


@editor.post("/publications/<int:pid>/publish")
@editor.post("/publications/<int:pid>/unpublish")
@editor.post("/publications/<int:pid>/archive")
@editor.post("/publications/<int:pid>/restore")
@authenticated
def transition(pid):
    detail = details.lookup(pid, "publish", lock=True)
    pub = detail.publication
    action = request.url_rule.rule.rsplit("/", 1)[1]
    data = request.get_json()
    versions.check_version(pub, data)
    row = None
    if action in ("publish", "unpublish"):
        row = versions.find_translation(pub, data["language_code"])
        if row.version != data["translation_version"]:
            raise Conflict("version_conflict")
    workflow.transition(detail, action, row)
    workflow.touch(pub)
    pub.version += 1
    db.session.commit()
    return catalog.describe(detail)


@editor.get("/public/publications")
@editor.get("/public/publications/<int:pid>")
@public
def released(pid=None):
    kind_expr = case(*[
        (db.select(model.publication_id).where(model.publication_id == Publication.id).exists(), kind)
        for kind, model in details.MODELS.items()
    ])
    query = workflow.live_query().add_columns(kind_expr)
    if pid is not None:
        query = query.where(Publication.id == pid)
    if "language" in request.args:
        language = request.args["language"]
        fallback = request.args.get("fallback")
        if fallback and fallback != language:
            preferred = (workflow.live_query().where(Language.code == language)
                         .with_only_columns(Publication.id).correlate(None))
            query = query.where((Language.code == language) |
                                ((Language.code == fallback) & Publication.id.not_in(preferred)))
        else:
            query = query.where(Language.code == language)
    if "type" in request.args:
        model = details.MODELS[request.args["type"]]
        query = query.where(db.select(model.publication_id).where(model.publication_id == Publication.id).exists())
    query = query.order_by(Revision.published_at.desc(), Revision.id.desc())
    if pid is None:
        query = query.limit(int(request.args.get("limit", 30))).offset(int(request.args.get("offset", 0)))
    items = []
    rows = db.session.execute(query).all()
    cards = card_data(rows)
    for row, code, identifier, kind in rows:
        extra = cards[row.id]
        if kind in {"event", "travel_report"}:
            extra["excerpt"] = versions.event_excerpt(row.content, row.title)
        elif kind in {"news", "foundation_news"}:
            paragraphs = ["".join(child.get("text", "") for child in block.get("content", []))
                          for block in row.content.get("content", []) if block["type"] == "paragraph"]
            extra["excerpt"] = "\n".join(filter(None, paragraphs))[:420]
        items.append(dict(id=identifier, language_code=code, type=kind, title=row.title,
                          slug=row.slug, details=row.details, published_at=row.published_at.isoformat(),
                          **extra,
                          **({"content": row.content} if pid is not None else {})))
    if pid is not None and not items:
        raise NotFound()
    return {"items": items}
