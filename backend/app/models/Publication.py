from enum import StrEnum

from ..extensions import db


class PublicationStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class Publication(db.Model):
    """Editorial metadata shared by all translations of a publication."""

    __tablename__ = "publication"

    id = db.Column(db.Integer, primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    status = db.Column(
        db.Enum(PublicationStatus, name="publication_status", native_enum=False,
                create_constraint=True, values_callable=lambda cls: [s.value for s in cls]),
        nullable=False, server_default=PublicationStatus.DRAFT.value,
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False,
                           server_default=db.func.now(), onupdate=db.func.now())
    published_at = db.Column(db.DateTime(timezone=True))

    author = db.relationship("User")
    translations = db.relationship("PublicationTranslation", back_populates="publication",
                                   cascade="all, delete-orphan", passive_deletes=True)
