from ..extensions import db
from .Publication import PublicationDetail


class Revista(PublicationDetail, db.Model):
    __tablename__ = "revista"

    issue_number = db.Column(db.Integer, unique=True, nullable=False)
    release_year = db.Column(db.Integer, nullable=False)
