from flask import Blueprint, request
from flask_security import current_user
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import Role, User
from ..permissions import Permission, PERMISSION_CATALOG, DEPENDENCIES, missing_permissions
from ..security import requires
from ..services.users import audit, locked_user

roles = Blueprint("roles", __name__)
missing = {"error": "Role not found"}, 404
denied = {"error": "Forbidden"}, 403


def serialize(role):
    return dict(id=role.id, is_system=role.is_system, name=role.name, description=role.description,
                permissions=sorted(role.permissions or []))


def editable(role):
    return not role.is_system and all(
        current_user.has_permission(p) for p in role.permissions or []
    )


def lock_role(role_id):
    return db.session.get(Role, role_id, with_for_update={"of": Role}, populate_existing=True)


def save(role, action, status):
    with db.session.no_autoflush:
        protected = db.session.scalar(db.select(Role.name).filter_by(is_system=True))
    if role.name.strip().casefold() in {"", "admin", (protected or "").casefold()}:
        return {"error": "Invalid or reserved role name"}, 400
    role.name = role.name.strip()
    try:
        db.session.flush()
        audit(current_user, f"role.{action}:{role.id}", role.name)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return {"error": "Role name already exists"}, 409
    return serialize(role), status


@roles.get("/permissions")
@requires(Permission.ROLES_READ)
def permissions():
    return {"permissions": sorted(PERMISSION_CATALOG), "dependencies": DEPENDENCIES}


@roles.get("/role-assignments")
@requires(Permission.USERS_ASSIGN_ROLE)
def assignments():
    """Return membership details and the roles the caller may assign."""
    accounts = db.session.scalars(db.select(User).where(User.active.is_(True)).options(db.selectinload(User.roles))
                                  .order_by(db.func.lower(User.username), User.id))
    available = db.session.scalars(db.select(Role).order_by(Role.name))
    return {
        "users": [dict(id=u.id, username=u.username, email=u.email,
                       first_name=u.first_name, last_name=u.last_name,
                       protected=u.id == current_user.id or u.is_admin,
                       role_ids=sorted(r.id for r in u.roles)) for u in accounts],
        "roles": [dict(id=r.id, name=r.name, editable=editable(r),
                       missing_permissions=missing_permissions(r.permissions or []) if editable(r) else [])
                  for r in available],
    }, 200, {"Cache-Control": "no-store"}


@roles.get("/roles")
@requires(Permission.ROLES_READ)
def list_roles():
    rows = db.session.scalars(db.select(Role).order_by(Role.name))
    return {"roles": [serialize(role) for role in rows]}


@roles.get("/roles/<int:role_id>")
@requires(Permission.ROLES_READ)
def read(role_id):
    role = db.session.get(Role, role_id)
    return serialize(role) if role else missing


@roles.post("/roles")
@requires(Permission.ROLES_CREATE)
def create():
    data = request.get_json()
    role = Role(name=data["name"], description=data.get("description"), permissions=[])
    db.session.add(role)
    return save(role, "created", 201)


@roles.patch("/roles/<int:role_id>")
@requires(Permission.ROLES_UPDATE)
def update(role_id):
    role = lock_role(role_id)
    if not role:
        return missing
    if not editable(role):
        return denied
    data = request.get_json()
    role.name = data.get("name", role.name)
    role.description = data.get("description", role.description)
    return save(role, "updated", 200)


@roles.delete("/roles/<int:role_id>")
@requires(Permission.ROLES_DELETE)
def delete(role_id):
    role = lock_role(role_id)
    if not role:
        return missing
    if not editable(role):
        return denied
    if db.session.scalar(db.select(User.id).where(User.roles.any(id=role_id)).limit(1)):
        return {"error": "Role still assigned"}, 409
    audit(current_user, f"role.deleted:{role_id}", role.name)
    db.session.delete(role)
    db.session.commit()
    return "", 204


@roles.patch("/roles/<int:role_id>/permissions")
@requires(Permission.ROLES_MANAGE_PERMISSIONS)
def change_permissions(role_id):
    """Apply a group of grants and revocations atomically, auditing each change."""
    data = request.get_json()
    grant, revoke = set(data["grant"]), set(data["revoke"])
    if grant & revoke or not (grant | revoke) <= PERMISSION_CATALOG:
        return {"error": "Invalid permission selection"}, 400
    role = lock_role(role_id)
    if not role:
        return missing
    if not editable(role) or not all(current_user.has_permission(p) for p in grant | revoke):
        return denied
    before = set(role.permissions or [])
    after = (before | grant) - revoke
    for permission in sorted(before ^ after):
        action = "grant" if permission in after else "revoke"
        audit(current_user, f"{action}:{role_id}:{permission}", role.name)
    role.permissions = sorted(after)
    db.session.commit()
    return serialize(role)


@roles.route("/roles/<int:role_id>/permissions/<permission>", methods=["PUT", "DELETE"])
@requires(Permission.ROLES_MANAGE_PERMISSIONS)
def change_permission(role_id, permission):
    if permission not in PERMISSION_CATALOG:
        return {"error": "Unknown permission"}, 400
    role = lock_role(role_id)
    if not role:
        return missing
    if not editable(role) or not current_user.has_permission(permission):
        return denied
    grant = request.method == "PUT"
    values = set(role.permissions or [])
    if (permission in values) != grant:
        if grant:
            values.add(permission)
        else:
            values.discard(permission)
        role.permissions = sorted(values)
        action = "grant" if grant else "revoke"
        audit(current_user, f"{action}:{role_id}:{permission}", role.name)
        db.session.commit()
    return "", 204


@roles.route("/users/<int:user_id>/roles/<int:role_id>", methods=["PUT", "DELETE"])
@requires(Permission.USERS_ASSIGN_ROLE)
def membership(user_id, role_id):
    if user_id == current_user.id:
        return denied
    role = lock_role(role_id)
    if not role:
        return missing
    if not editable(role):
        return denied
    user = locked_user(user_id)
    if not user:
        return {"error": "User not found"}, 404
    if user.is_admin:
        return denied
    assign = request.method == "PUT"
    if user.has_role(role.name) != assign:
        if assign:
            if request.is_json:
                approved = request.get_json()["grant"]
                needed = missing_permissions(role.permissions or [])
                if sorted(approved) != needed:
                    return {"error": "Role changed, refresh and try again"}, 409
                if needed:
                    if not (current_user.has_permission(Permission.ROLES_MANAGE_PERMISSIONS)
                            and all(current_user.has_permission(p) for p in needed)):
                        return denied
                    role.permissions = sorted([*(role.permissions or []), *needed])
                    for permission in needed:
                        audit(current_user, f"grant:{role_id}:{permission}", role.name)
            user.roles.append(role)
        else:
            user.roles.remove(role)
        action = "assigned" if assign else "removed"
        audit(user, f"role.{action}:{role_id}", role.name)
        db.session.commit()
    return "", 204
