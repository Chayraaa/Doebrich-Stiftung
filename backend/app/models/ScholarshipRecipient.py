from ..extensions import db


class ScholarshipRecipient(db.Model):
    __tablename__ = "scholarship_recipient"
    __table_args__ = (
        db.CheckConstraint("scholarship_start_year BETWEEN 1 AND 9999 AND scholarship_start IS NULL "
                           "OR scholarship_start_year IS NULL", name="ck_start_precision"),
        db.CheckConstraint("scholarship_end_year BETWEEN 1 AND 9999 AND scholarship_end IS NULL "
                           "OR scholarship_end_year IS NULL", name="ck_end_precision"),
        db.CheckConstraint("scholarship_end_year >= scholarship_start_year", name="ck_scholarship_years"),
        db.CheckConstraint("scholarship_end >= scholarship_start", name="ck_scholarship_dates"),
    )

    id = db.Column(db.Integer, primary_key=True)
    country_id = db.Column(db.Integer, db.ForeignKey("country.id"), nullable=False)
    profile_picture_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    first_name = db.Column(db.String(255), nullable=False)
    last_name = db.Column(db.String(255))
    scholarship_start = db.Column(db.Date)
    scholarship_start_year = db.Column(db.Integer)
    scholarship_end_year = db.Column(db.Integer)
    is_former = db.Column(db.Boolean, nullable=False, server_default=db.false())
    scholarship_end = db.Column(db.Date)

    country = db.relationship("Country", backref="recipients")
    profile_picture = db.relationship("Media")
