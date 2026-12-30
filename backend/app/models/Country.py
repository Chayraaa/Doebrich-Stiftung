from ..extensions import db


class Country(db.Model):
    __tablename__ = "country"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    iso_code = db.Column(db.String(2), nullable=False, unique=True)


news_country = db.Table(
    "news_country",
    db.Column("publication_id", db.ForeignKey("news.publication_id", ondelete="CASCADE"), primary_key=True),
    db.Column("country_id", db.ForeignKey("country.id"), primary_key=True),
)

travel_report_country = db.Table(
    "travel_report_country",
    db.Column("publication_id", db.ForeignKey("travel_report.publication_id", ondelete="CASCADE"),
              primary_key=True),
    db.Column("country_id", db.ForeignKey("country.id"), primary_key=True),
)
