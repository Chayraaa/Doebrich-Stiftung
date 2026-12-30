from ..extensions import db
from .Publication import PublicationDetail


class Page(PublicationDetail, db.Model):
    __tablename__ = "page"

    identifier = db.Column(db.String(100), unique=True, nullable=False)
