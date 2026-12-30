from email_validator import EmailNotValidError, validate_email
from flask import Blueprint, current_app, request, session
from flask_security import current_user, logout_user, verify_password
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..permissions import Permission
from ..security import authenticated, requires
from ..services import rate_limit
from ..services.users import can_list_users, expired, issue_initial, list_users, locked_user, set_password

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


@users.post("")
@requires(Permission.USERS_CREATE)
def create():
    data = request.get_json()
    names = {key: data[key].strip() for key in ("first_name", "last_name")}
    if not all(names.values()):
        return {"error": "First and last name are required"}, 400
    try:
        email = validate_email(data["email"], check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        return {"error": "Invalid email"}, 400
    try:
        return issue_initial(username=data["username"], email=email, **names), 201
    except IntegrityError:
        db.session.rollback()
        return {"error": "Username or email already exists"}, 409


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
    if user.id == current_user.id or (user.roles and not current_user.has_role("admin")):
        return {"error": "Forbidden"}, 403
    return issue_initial(user)
