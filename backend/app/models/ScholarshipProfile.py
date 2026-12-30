from ..extensions import db
from .Publication import PublicationDetail


class ScholarshipProfile(PublicationDetail, db.Model):
    __tablename__ = "scholarship_profile"

    church_id = db.Column(db.Integer, db.ForeignKey("church.id"))
    recipient_id = db.Column(db.Integer, db.ForeignKey("scholarship_recipient.id"),
                             nullable=False, unique=True)
    recipient = db.relationship("ScholarshipRecipient", backref=db.backref("profile", uselist=False))
