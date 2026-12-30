from ..extensions import db
from .Publication import PublicationDetail


class FoundationNews(PublicationDetail, db.Model):
    __tablename__ = "foundation_news"

    thumbnail_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    thumbnail = db.relationship("Media")
