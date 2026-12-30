from sqlalchemy.dialects.postgresql import JSONB

from ..extensions import db


class PublicationTranslation(db.Model):
    """Current editor document for one language of a publication."""

    __tablename__ = "publication_translation"
    __table_args__ = (
        db.UniqueConstraint("publication_id", "language_code", name="uq_publication_language"),
    )

    id = db.Column(db.Integer, primary_key=True)
    publication_id = db.Column(db.Integer, db.ForeignKey("publication.id", ondelete="CASCADE"),
                               nullable=False)
    language_code = db.Column(db.String(35), db.ForeignKey("language.code"), nullable=False)
    title = db.Column(db.Text, nullable=False)
    slug = db.Column(db.String(255), nullable=False)
    content = db.Column(db.JSON().with_variant(JSONB(), "postgresql"), nullable=False)

    publication = db.relationship("Publication", back_populates="translations")
    language = db.relationship("Language", back_populates="translations")
    revisions = db.relationship("PublicationRevision", back_populates="translation",
                                cascade="all, delete-orphan", passive_deletes=True)
