import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from flask import current_app, session
from flask_security import login_user, logout_user

from ..extensions import db
from ..models import LoginRateLimit, UserSession


def cleanup_expired():
    """Remove expired or revoked sessions and expired rate-limit counters.

    The caller must commit the deletions.
    """
    now = datetime.now(timezone.utc)
    idle = timedelta(minutes=current_app.config["SESSION_IDLE_TIMEOUT_MINUTES"])
    db.session.execute(db.delete(UserSession).where(
        (UserSession.expires_at <= now) | UserSession.revoked_at.is_not(None)
        | (UserSession.last_activity <= now - idle)))
    db.session.execute(db.delete(LoginRateLimit).where(LoginRateLimit.expires_at <= now))


def digest():
    """Return the hash of the current session token for database lookups."""
    return hashlib.sha256(session.get("sid", "").encode()).hexdigest()


def revoke():
    """Log out the user, clear the session, and revoke the current token.

    The caller must commit the revocation.
    """
    if "sid" in session:
        db.session.execute(db.update(UserSession).where(
            UserSession.token_hash == digest()
        ).values(revoked_at=datetime.now(timezone.utc)))
    logout_user()
    session.clear()


def start(user):
    """Replace the current session with a new session for the given user.

    Commit the transaction on success. Raise RuntimeError if login fails.
    """
    revoke()
    if secrets.randbelow(10) == 0:
        cleanup_expired()
    if not login_user(user, remember=False, authn_via=["password"]):
        raise RuntimeError("Account unavailable")
    session.permanent = True
    session["sid"] = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    db.session.add(UserSession(user_id=user.id, token_hash=digest(), created_at=now,
                               last_activity=now, expires_at=now + current_app.permanent_session_lifetime))
    db.session.commit()


def valid(user):
    """Return True if the current session belongs to the user and is still valid.

    For valid sessions, update and commit the last activity timestamp at the
    configured interval.
    """
    now = datetime.now(timezone.utc)
    idle = timedelta(minutes=current_app.config["SESSION_IDLE_TIMEOUT_MINUTES"])
    interval = timedelta(seconds=current_app.config["SESSION_ACTIVITY_UPDATE_SECONDS"])
    criteria = (
        UserSession.token_hash == digest(), UserSession.user_id == user.id,
        UserSession.revoked_at.is_(None), UserSession.expires_at > now,
        UserSession.last_activity > now - idle,
    )
    last = db.session.scalar(db.select(UserSession.last_activity).where(*criteria))
    if last is None:
        return False
    if last.replace(tzinfo=timezone.utc) <= now - interval:
        db.session.execute(db.update(UserSession).where(
            *criteria, UserSession.last_activity <= now - interval
        ).values(last_activity=now))
        db.session.commit()
    return True
