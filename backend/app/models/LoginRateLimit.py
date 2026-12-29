from ..extensions import db


class LoginRateLimit(db.Model):
    __tablename__ = "login_rate_limits"

    key_hash = db.Column(db.String(64), primary_key=True)
    scope = db.Column(db.String(16), nullable=False)
    attempts = db.Column(db.Integer, nullable=False)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
