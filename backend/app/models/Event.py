from ..extensions import db
from .Publication import PublicationDetail


class Event(PublicationDetail, db.Model):
    __tablename__ = "event"

    __table_args__ = (
        db.CheckConstraint("end_date >= start_date", name="ck_event_dates"),
    )

    start_date = db.Column(db.DateTime(timezone=True), nullable=False)
    end_date = db.Column(db.DateTime(timezone=True))
    location = db.Column(db.String(255))
    thumbnail_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    thumbnail = db.relationship("Media")
