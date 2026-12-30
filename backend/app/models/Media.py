from ..extensions import db


class Media(db.Model):
    """Metadata for a file stored in the application's object storage."""

    __tablename__ = "media"
    __table_args__ = (
        db.CheckConstraint("size >= 0", name="ck_media_size_nonnegative"),
        db.CheckConstraint("width > 0", name="ck_media_width_positive"),
        db.CheckConstraint("height > 0", name="ck_media_height_positive"),
    )

    id = db.Column(db.Integer, primary_key=True)
    uploaded_by = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    object_key = db.Column(db.String(1024), unique=True, nullable=False)
    original_filename = db.Column(db.Text, nullable=False)
    mime_type = db.Column(db.String(255), nullable=False)
    size = db.Column(db.BigInteger, nullable=False)
    width = db.Column(db.Integer)
    height = db.Column(db.Integer)
    alt_text = db.Column(db.Text)
    copyright = db.Column(db.Text)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())

    uploader = db.relationship("User")
