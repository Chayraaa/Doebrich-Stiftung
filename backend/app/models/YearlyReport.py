from ..extensions import db
from .Publication import PublicationDetail


class YearlyReport(PublicationDetail, db.Model):
    __tablename__ = "yearly_report"

    year = db.Column(db.Integer, unique=True, nullable=False)
