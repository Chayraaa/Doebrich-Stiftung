from email_validator import validate_email
from flask import Blueprint, current_app, request, session
from flask_security import current_user, logout_user, verify_password
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import User
from ..permissions import Permission
from ..security import authenticated, requires
from ..services import rate_limit
from ..services.users import (account_details, can_list_users, delete_account, expired, issue_initial,
                              list_users, locked_user, set_password, update_account)

users = Blueprint("users", __name__)


@users.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


@users.get("")
@authenticated
def directory():
    if not can_list_users(current_user):
        return {"error": "Forbidden"}, 403
    return {"users": list_users()}


def profile_fields():
    data = request.get_json()
    fields = {k: data[k].strip() for k in ("username", "first_name", "last_name", "email") if k in data}
    if not fields or not all(fields.values()):
        raise ValueError()
    if "email" in fields:
        fields["email"] = validate_email(fields["email"], check_deliverability=False).normalized.lower()
    return fields


@users.post("")
@requires(Permission.USERS_CREATE)
def create():
    try:
        fields = profile_fields()
    except ValueError:
        return {"error": "Invalid profile"}, 400
    try:
        return issue_initial(**fields), 201
    except IntegrityError:
        db.session.rollback()
        return {"error": "Username or email already exists"}, 409


@users.get("/<int:id>")
@requires(Permission.USERS_READ)
def get_user(id):
    user = db.session.get(User, id)
    if not user or not user.active:
        return {"error": "Unknown user"}, 404
    return account_details(user)


@users.patch("/<int:id>")
@requires(Permission.USERS_UPDATE)
def update(id):
    user = locked_user(id)
    if not user:
        return {"error": "Unknown user"}, 404
    try:
        fields = profile_fields()
    except ValueError:
        return {"error": "Invalid profile"}, 400
    if user.is_admin and (user.id != current_user.id or any(
        key in fields and fields[key] != getattr(user, key) for key in ("email", "username")
    )):
        return {"error": "Forbidden"}, 403
    try:
        update_account(user, fields)
    except IntegrityError:
        db.session.rollback()
        return {"error": "Username or email already exists"}, 409
    return account_details(user)


@users.delete("/<int:id>")
@requires(Permission.USERS_DELETE)
def delete(id):
    if request.get_data():
        return {"error": "Unexpected body"}, 400
    user = locked_user(id)
    if not user:
        return {"error": "Unknown user"}, 404
    if user.id == current_user.id or user.is_admin:
        return {"error": "Forbidden"}, 403
    delete_account(user)
    return "", 204


@users.patch("/me/password")
@authenticated
def change_password():
    data = request.get_json()
    if not current_app.config["PASSWORD_POLICY"].accepts(data["new_password"]):
        return {"error": "Password policy violation"}, 400
    slot = rate_limit.reserve("change", str(current_user.id), 900, 5)
    if not slot:
        return {"error": "Too many attempts"}, 429
    user = locked_user(current_user.id)
    if not user or expired(user) or not verify_password(data["current_password"], user.password):
        return {"error": "Invalid current password"}, 403
    rate_limit.refund(slot)
    if data["current_password"] == data["new_password"]:
        db.session.commit()
        return {"error": "Password unchanged"}, 400
    set_password(user, data["new_password"], temporary=False)
    db.session.commit()
    logout_user()
    session.clear()
    return "", 204


@users.post("/<int:id>/reset-password")
@requires(Permission.USERS_RESET_PASSWORD)
def reset_password(id):
    if request.get_data():
        return {"error": "Unexpected body"}, 400
    user = locked_user(id)
    if not user:
        return {"error": "Unknown user"}, 404
    if user.id == current_user.id or (user.roles and not current_user.is_admin):
        return {"error": "Forbidden"}, 403
    return issue_initial(user)
