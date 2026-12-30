from sqlalchemy.dialects.postgresql import JSONB

from ..extensions import db


class PublicationRevision(db.Model):
    """Snapshot of a translation's title and document at a point in time."""

    __tablename__ = "publication_revision"

    id = db.Column(db.Integer, primary_key=True)
    translation_id = db.Column(db.Integer, db.ForeignKey("publication_translation.id", ondelete="CASCADE"),
                               nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    title = db.Column(db.Text, nullable=False)
    content = db.Column(db.JSON().with_variant(JSONB(), "postgresql"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())

    translation = db.relationship("PublicationTranslation", back_populates="revisions")
    author = db.relationship("User")
