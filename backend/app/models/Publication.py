from enum import StrEnum

from sqlalchemy.orm import declared_attr

from ..extensions import db


class PublicationStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class PublicationDetail:
    """Share a publication's primary key with its type-specific record."""

    publication_id = db.Column(db.Integer, db.ForeignKey("publication.id", ondelete="CASCADE"),
                               primary_key=True)

    @declared_attr
    def publication(cls):
        """Return the parent publication and expose its detail under the table name."""
        return db.relationship("Publication", backref=db.backref(
            cls.__tablename__, uselist=False, cascade="all, delete-orphan", passive_deletes=True,
        ))


class Publication(db.Model):
    """Editorial metadata shared by all translations of a publication."""

    __tablename__ = "publication"

    id = db.Column(db.Integer, primary_key=True)
    parent_id = db.Column(db.Integer, db.ForeignKey("publication.id", ondelete="SET NULL"), index=True)
    sort_order = db.Column(db.Integer, nullable=False, server_default="0")
    author_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    version = db.Column(db.Integer, nullable=False, server_default="1")
    status = db.Column(
        db.Enum(PublicationStatus, name="publication_status", native_enum=False,
                create_constraint=True, values_callable=lambda cls: [s.value for s in cls]),
        nullable=False, server_default=PublicationStatus.DRAFT.value,
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False,
                           server_default=db.func.now(), onupdate=db.func.now())
    published_at = db.Column(db.DateTime(timezone=True))

    editor_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"))
    editor = db.relationship("User", foreign_keys=[editor_id])
    author = db.relationship("User", foreign_keys=[author_id])
    translations = db.relationship("PublicationTranslation", back_populates="publication",
                                   cascade="all, delete-orphan", passive_deletes=True)
