from ..extensions import db
from .Publication import PublicationDetail


class TravelReport(PublicationDetail, db.Model):
    __tablename__ = "travel_report"

    __table_args__ = (
        db.CheckConstraint("travel_end >= travel_start", name="ck_travel_report_dates"),
    )

    travel_start = db.Column(db.Date)
    travel_end = db.Column(db.Date)
    countries = db.relationship("Country", secondary="travel_report_country", backref="travel_reports")
