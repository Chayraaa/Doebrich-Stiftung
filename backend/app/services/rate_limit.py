import hmac
from datetime import datetime, timedelta, timezone

from flask import current_app
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from ..extensions import db
from ..models import LoginRateLimit as Limit


def reserve(scope, value, seconds, maximum):
    """Reserve a slot atomically, including concurrent in-flight attempts."""
    key = hmac.digest(current_app.secret_key.encode(), f"{scope}:{value}".encode(), "sha256").hex()
    now = datetime.now(timezone.utc)
    expiry = now + timedelta(seconds=seconds)
    insert = sqlite_insert if db.engine.dialect.name == "sqlite" else pg_insert
    expired = Limit.expires_at <= now
    stmt = insert(Limit).values(key_hash=key, scope=scope, attempts=1, expires_at=expiry)
    stmt = stmt.on_conflict_do_update(
        index_elements=[Limit.key_hash],
        set_={"attempts": db.case((expired, 1), else_=Limit.attempts + 1),
              "expires_at": db.case((expired, expiry), else_=Limit.expires_at)},
        where=expired | (Limit.attempts < maximum),
    ).returning(Limit.expires_at)
    window = db.session.scalar(stmt)
    db.session.commit()
    return (key, window) if window else None


def refund(slot):
    key, window = slot
    db.session.execute(db.update(Limit).where(
        Limit.key_hash == key, Limit.expires_at == window
    ).values(attempts=Limit.attempts - 1))
