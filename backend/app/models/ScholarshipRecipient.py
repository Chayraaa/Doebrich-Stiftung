from ..extensions import db


class ScholarshipRecipient(db.Model):
    __tablename__ = "scholarship_recipient"
    __table_args__ = (
        db.CheckConstraint("scholarship_end >= scholarship_start", name="ck_scholarship_dates"),
    )

    id = db.Column(db.Integer, primary_key=True)
    country_id = db.Column(db.Integer, db.ForeignKey("country.id"), nullable=False)
    profile_picture_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    first_name = db.Column(db.String(255), nullable=False)
    last_name = db.Column(db.String(255), nullable=False)
    scholarship_start = db.Column(db.Date, nullable=False)
    scholarship_end = db.Column(db.Date)

    country = db.relationship("Country", backref="recipients")
    profile_picture = db.relationship("Media")
