from datetime import datetime, timedelta, timezone

from flask import current_app
from flask_security import current_user, hash_password

from ..extensions import db
from ..models import AuditLog, User, UserSession
from ..permissions import USER_LIST_PERMISSIONS


def can_list_users(user):
    """Return whether the user may view the account directory."""
    return not user.must_change_password and any(user.has_permission(p) for p in USER_LIST_PERMISSIONS)


def list_users():
    """Return account IDs, names, usernames and email addresses ordered by username."""
    query = db.select(User.id, User.username, User.first_name, User.last_name, User.email)
    query = query.order_by(db.func.lower(User.username), User.id)
    return [dict(row) for row in db.session.execute(query).mappings()]


def expired(user):
    """Return True if the initial password has expired or has no issue date.

    Always return False for passwords chosen by the user.
    """
    if not user.must_change_password:
        return False
    if not user.password_changed_at:
        return True
    age = datetime.now(timezone.utc) - user.password_changed_at.replace(tzinfo=timezone.utc)
    return age >= timedelta(hours=current_app.config["INITIAL_PASSWORD_TTL_HOURS"])


def locked_user(user_id):
    """Fetch the user and lock the record until the transaction ends.

    Return None if the user ID does not exist.
    """
    return db.session.scalar(db.select(User).filter_by(id=user_id)
                             .with_for_update(of=User).execution_options(populate_existing=True))


def audit(user, action, role_name=None):
    """Record the current user's action on the target account.

    The audit entry is saved on the next commit.
    """
    db.session.add(AuditLog(actor_user_id=current_user.id, target_user_id=user.id,
                            action=action, role_name=role_name))


def set_password(user, password, temporary):
    """Change the password, revoke all sessions, and log the change.

    If temporary is True, require a password change after login. The caller
    is responsible for validating the password and committing the transaction.
    """
    now = datetime.now(timezone.utc)
    user.password = hash_password(password)
    user.password_changed_at = now
    user.must_change_password = temporary
    current_app.extensions["security"].datastore.set_uniquifier(user)
    db.session.execute(db.update(UserSession).where(
        UserSession.user_id == user.id, UserSession.revoked_at.is_(None)
    ).values(revoked_at=now))
    audit(user, "user.password_reset" if temporary else "user.password_changed")


def issue_initial(user=None, **attributes):
    """Create an account from the supplied attributes or reset an existing user's password.

    Commit the change and return the account details, plaintext initial password,
    and validity period for one-time display.
    """
    password = current_app.config["PASSWORD_POLICY"].generate()
    if user is None:
        store = current_app.extensions["security"].datastore
        user = store.create_user(**attributes, active=True, roles=[], password=hash_password(password),
                                 must_change_password=True, password_changed_at=datetime.now(timezone.utc))
        db.session.flush()
        audit(user, "user.created")
    else:
        set_password(user, password, temporary=True)
    result = dict(id=user.id, username=user.username, email=user.email, active=user.active,
                  first_name=user.first_name, last_name=user.last_name,
                  initial_password_ttl_hours=current_app.config["INITIAL_PASSWORD_TTL_HOURS"],
                  roles=[r.name for r in user.roles], must_change_password=True, initial_password=password)
    db.session.commit()
    return result
