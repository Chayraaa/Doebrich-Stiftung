from ..extensions import db
from .Publication import PublicationDetail


class News(PublicationDetail, db.Model):
    __tablename__ = "news"

    countries = db.relationship("Country", secondary="news_country", backref="news")
    thumbnail_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    thumbnail = db.relationship("Media")
