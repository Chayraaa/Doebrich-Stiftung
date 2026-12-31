from ..extensions import db
from .Publication import PublicationDetail


class Revista(PublicationDetail, db.Model):
    __tablename__ = "revista"

    issue_number = db.Column(db.Integer, unique=True, nullable=False)
    supplement_links = db.Column(db.JSON)
    supplement_page = db.Column(db.String(2000))
    supplement_pdf_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    release_year = db.Column(db.Integer, nullable=False)
