from flask import request
from flask_security import Security, SQLAlchemyUserDatastore, auth_required, current_user
from flask_wtf.csrf import CSRFError, CSRFProtect

from .extensions import db
from .models import Role, User
from .services.session import valid
from .services.users import expired


def authenticated(view):
    view.authenticated_only = True
    return view


def public(view):
    view.is_public = True
    return view


def requires(*permissions):
    def decorate(view):
        view.required_permissions = permissions
        return view
    return decorate


def init_security(app):
    if not app.config["SECRET_KEY"] or not app.config["SECURITY_PASSWORD_SALT"]:
        raise RuntimeError("Set SECRET_KEY and SECURITY_PASSWORD_SALT")
    CSRFProtect(app)
    security = Security(app, SQLAlchemyUserDatastore(db, User, Role), register_blueprint=False)

    @security.unauthn_handler
    def unauthenticated(*args, **kwargs):
        return {"error": "Authentication required"}, 401

    @auth_required("session")
    def authorize(view):
        if not valid(current_user):
            return {"error": "Session expired"}, 401
        if current_user.must_change_password and request.endpoint != "auth.logout":
            if expired(current_user):
                return {"error": "Initial password expired"}, 401
            if request.endpoint not in {"auth.me", "users.change_password"}:
                return {"error": "Password change required"}, 403
        if getattr(view, "authenticated_only", False):
            return
        permissions = getattr(view, "required_permissions", ())
        if not permissions or not all(current_user.has_permission(p) for p in permissions):
            return {"error": "Forbidden"}, 403

    @app.errorhandler(CSRFError)
    def csrf_error(error):
        return {"error": "CSRF validation failed"}, 400

    @app.before_request
    def check_access():
        rule = request.url_rule
        if rule is None or (request.method == "OPTIONS" and rule.provide_automatic_options):
            return
        view = app.view_functions[rule.endpoint]
        if getattr(view, "is_public", False):
            return
        if rule.endpoint in {"media.content", "media.download", "media.thumbnail"}:
            from .services.publications.workflow import public_media
            media_id = request.view_args["media_id"]
            if media_id <= 2147483647 and public_media(media_id):
                return
        return authorize(view)
