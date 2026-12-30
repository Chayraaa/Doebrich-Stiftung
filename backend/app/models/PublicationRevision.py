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
    slug = db.Column(db.String(255))
    details = db.Column(db.JSON().with_variant(JSONB(), "postgresql"))
    published_at = db.Column(db.DateTime(timezone=True))
    media = db.relationship("Media", secondary="revision_media")
    content = db.Column(db.JSON().with_variant(JSONB(), "postgresql"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())

    translation = db.relationship("PublicationTranslation", back_populates="revisions",
                                  foreign_keys=[translation_id])
    author = db.relationship("User")


translation_media = db.Table(
    "translation_media",
    db.Column("translation_id", db.ForeignKey("publication_translation.id", ondelete="CASCADE"), primary_key=True),
    db.Column("media_id", db.ForeignKey("media.id"), primary_key=True, index=True),
)

revision_media = db.Table(
    "revision_media",
    db.Column("revision_id", db.ForeignKey("publication_revision.id", ondelete="CASCADE"), primary_key=True),
    db.Column("media_id", db.ForeignKey("media.id"), primary_key=True, index=True),
)
