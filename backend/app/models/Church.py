from ..extensions import db


class Church(db.Model):
    __tablename__ = "church"

    id = db.Column(db.Integer, primary_key=True)
    country_id = db.Column(db.Integer, db.ForeignKey("country.id"), nullable=False)
    logo_id = db.Column(db.Integer, db.ForeignKey("media.id"))
    name = db.Column(db.String(255), nullable=False)
    abbreviation = db.Column(db.String(50))

    country = db.relationship("Country", backref="churches")
    logo = db.relationship("Media")
