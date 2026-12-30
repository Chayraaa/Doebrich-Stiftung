from flask import Blueprint, request
from flask_security import current_user
from sqlalchemy.orm import aliased

from ..extensions import db
from ..models import AuditLog, Church, ScholarshipRecipient, User
from ..models.Foundation import Mandate
from ..permissions import Permission
from ..security import requires
from ..services.users import can_list_users
from ..services.explorer import Directory

audit = Blueprint("audit", __name__)


def grouped_page(query, offset, limit):
    """Page consecutive changes by actor, subject and role, newest first."""
    page = {}
    total = 0
    previous = None
    columns = query.with_only_columns(AuditLog.id, AuditLog.actor_user_id, AuditLog.target_user_id,
                                      AuditLog.action, AuditLog.role_name, AuditLog.created_at)
    for row in db.session.execute(columns.execution_options(yield_per=500)):
        event, _, detail = row.action.partition(":")
        key = (row.actor_user_id, row.target_user_id, detail.partition(":")[0], row.role_name)
        if event not in {"grant", "revoke"}:
            key = None
        if not key or previous != key or (start - row.created_at).total_seconds() > 30:
            previous, start, head = key, row.created_at, row.id
            if offset <= total < offset + limit:
                page[head] = []
            total += 1
        if head in page:
            page[head].append(dict(action=row.action, created_at=row.created_at.isoformat()))
    return total, page


@audit.get("/audit-logs")
@requires(Permission.AUDIT_READ)
def entries():
    """List account and role events in reverse chronological order."""
    actor, target = aliased(User), aliased(User)
    accounts = can_list_users(current_user)
    roles = current_user.has_permission(Permission.ROLES_READ)
    query = (db.select(AuditLog, actor.username, target.username,
                       actor.first_name, actor.last_name, actor.email,
                       target.first_name, target.last_name, target.email)
             .join(actor, actor.id == AuditLog.actor_user_id)
             .join(target, target.id == AuditLog.target_user_id))
    if search := request.args.get("search", "").strip():
        fields = [AuditLog.action]
        if roles:
            fields.append(AuditLog.role_name)
        if accounts:
            for user in (actor, target):
                fields.extend([user.username, user.email, user.first_name + " " + user.last_name])
        query = query.where(db.or_(*(field.icontains(search, autoescape=True) for field in fields)))
    query = query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
    limit, offset = int(request.args.get("limit", 30)), int(request.args.get("offset", 0))
    changes = {}
    if request.args.get("grouped", "").lower() == "true":
        total, changes = grouped_page(query, offset, limit)
        query = query.where(AuditLog.id.in_(changes.keys()))
    else:
        total = db.session.scalar(db.select(db.func.count()).select_from(query.subquery()))
        query = query.limit(limit).offset(offset)
    items = []
    for row, name, subject, first, last, email, other_first, other_last, other_email in db.session.execute(query):
        item = dict(id=row.id, action=row.action, created_at=row.created_at.isoformat())
        if accounts:
            for key, username, full_name, address in (
                ("actor", name, f"{first} {last}", email),
                ("target", subject, f"{other_first} {other_last}", other_email),
            ):
                if username is None and address.endswith("@deleted.invalid"):
                    item[key] = "[deleted]"
                else:
                    item[key] = username
                    item[key + "_name"] = full_name
                    item[key + "_email"] = address
        if roles:
            item["role_name"] = row.role_name
        if len(changes.get(row.id, [])) > 1:
            item["changes"] = changes[row.id]
        items.append(item)
    for prefix, permission, model, label in (
        ("mandates.", Permission.MANDATES_READ, Mandate, Mandate.name),
        ("church.", Permission.CHURCHES_READ, Church, Church.name),
        ("recipient.", Permission.SCHOLARSHIP_RECIPIENTS_READ, ScholarshipRecipient,
         db.func.trim(ScholarshipRecipient.first_name + " " + db.func.coalesce(ScholarshipRecipient.last_name, ""))),
    ):
        if not current_user.has_permission(permission):
            continue
        records = [item for item in items if item["action"].startswith(prefix)]
        if records:
            ids = [int(item["action"].split(":")[1]) for item in records]
            names = dict(db.session.execute(db.select(model.id, label).where(model.id.in_(ids))).all())
            for item, ident in zip(records, ids):
                if ident in names:
                    item["record_name"] = names[ident]
    explorer = [item for item in items if item["action"].startswith("explorer.")]
    if explorer and current_user.has_permission(Permission.EXPLORER_READ):
        names = {node["id"]: node["name"] for node in Directory().listing()}
        for item in explorer:
            ident = item["action"].partition(":")[2]
            if ident in names:
                item["record_name"] = names[ident]
    return {"items": items, "total": total}, 200, {"Cache-Control": "no-store"}
