from ..extensions import db


class Language(db.Model):
    """Language available for editorial translations, identified by its language tag."""

    __tablename__ = "language"
    __table_args__ = (
        db.Index("uq_language_default", "is_default", unique=True,
                 postgresql_where=db.text("is_default"), sqlite_where=db.text("is_default")),
        db.CheckConstraint("NOT is_default OR active", name="ck_language_default_active"),
    )

    code = db.Column(db.String(35), primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    native_name = db.Column(db.String(100), nullable=False)
    active = db.Column(db.Boolean, nullable=False, server_default=db.true())
    is_default = db.Column(db.Boolean, nullable=False, server_default=db.false())
    sort_order = db.Column(db.Integer, nullable=False, server_default="0")

    translations = db.relationship("PublicationTranslation", back_populates="language",
                                   passive_deletes="all")
