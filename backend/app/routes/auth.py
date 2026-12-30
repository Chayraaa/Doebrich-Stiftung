import secrets
from dataclasses import asdict
from functools import lru_cache

from flask import Blueprint, current_app, g, request
from flask_security import current_user, hash_password, verify_password
from flask_wtf.csrf import generate_csrf

from ..extensions import db
from ..models import User
from ..security import authenticated, public
from ..services import rate_limit, session
from ..services.users import can_list_users, expired

auth = Blueprint("auth", __name__)


@lru_cache(maxsize=1)
def dummy_hash():
    return hash_password(secrets.token_urlsafe(32))


def profile():
    return dict(id=current_user.id, username=current_user.username,
                first_name=current_user.first_name, last_name=current_user.last_name,
                can_list_users=can_list_users(current_user),
                password_policy=asdict(current_app.config["PASSWORD_POLICY"]),
                must_change_password=current_user.must_change_password,
                roles=sorted(role.name for role in current_user.roles),
                permissions=sorted({p for role in current_user.roles for p in role.permissions or []}))


@auth.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


@auth.get("/csrf")
@public
def csrf():
    return {"csrf_token": generate_csrf()}


@auth.post("/login")
@public
def login():
    data = request.get_json()
    name = data["username"].strip()
    if not rate_limit.reserve("ip", request.remote_addr or "unknown", 60, 20):
        return {"error": "Too many attempts"}, 429
    slot = rate_limit.reserve("username", name.casefold(), 900, 5)
    if not slot:
        return {"error": "Too many attempts"}, 429
    user = db.session.scalar(db.select(User).where(User.username == name).with_for_update(of=User))
    stored = user.password if user and user.password else dummy_hash()
    if not verify_password(data["password"], stored) or not user or not user.active or expired(user):
        return {"error": "Invalid credentials"}, 401
    rate_limit.refund(slot)
    session.start(user)
    g.pop("csrf_token", None)
    return {"user": profile(), "csrf_token": generate_csrf()}


@auth.get("/me")
@authenticated
def me():
    return profile()


@auth.post("/logout")
@authenticated
def logout():
    session.revoke()
    db.session.commit()
    return "", 204
