from datetime import datetime, timedelta, timezone

from flask import current_app
from flask_security import current_user, hash_password

from ..extensions import db
from ..models import AuditLog, User, UserSession


def expired(user):
    if not user.must_change_password:
        return False
    if not user.password_changed_at:
        return True
    age = datetime.now(timezone.utc) - user.password_changed_at.replace(tzinfo=timezone.utc)
    return age >= timedelta(hours=current_app.config["INITIAL_PASSWORD_TTL_HOURS"])


def locked_user(user_id):
    return db.session.scalar(db.select(User).filter_by(id=user_id)
                             .with_for_update(of=User).execution_options(populate_existing=True))


def audit(user, action):
    db.session.add(AuditLog(actor_user_id=current_user.id, target_user_id=user.id, action=action))


def set_password(user, password, temporary):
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
                  initial_password_ttl_hours=current_app.config["INITIAL_PASSWORD_TTL_HOURS"],
                  roles=[r.name for r in user.roles], must_change_password=True, initial_password=password)
    db.session.commit()
    return result
