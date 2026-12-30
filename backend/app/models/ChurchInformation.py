from ..extensions import db
from .Publication import PublicationDetail


class ChurchInformation(PublicationDetail, db.Model):
    __tablename__ = "church_information"

    church_id = db.Column(db.Integer, db.ForeignKey("church.id"), nullable=False, index=True)
    church = db.relationship("Church", backref="information")
