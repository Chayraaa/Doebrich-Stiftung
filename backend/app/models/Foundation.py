from ..extensions import db


class Foundation(db.Model):
    __tablename__ = "foundation"
    __table_args__ = (db.CheckConstraint("id = 1 AND tax_from <= tax_until", name="ck_foundation"),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=False)
    name = db.Column(db.String(255), nullable=False)
    short_name = db.Column(db.String(120), nullable=False)
    legal_form = db.Column(db.String(200), nullable=False)
    founded = db.Column(db.Date, nullable=False)
    street = db.Column(db.String(180), nullable=False)
    postcode = db.Column(db.String(12), nullable=False)
    city = db.Column(db.String(100), nullable=False)
    contact = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(40), nullable=False)
    email = db.Column(db.String(254), nullable=False)
    revista_email = db.Column(db.String(254), nullable=False)
    editorial_contact = db.Column(db.String(120), nullable=False)
    tax_office = db.Column(db.String(150), nullable=False)
    tax_notice = db.Column(db.Date, nullable=False)
    tax_from = db.Column(db.Date, nullable=False)
    tax_until = db.Column(db.Date, nullable=False)
    version = db.Column(db.Integer, nullable=False)


class Mandate(db.Model):
    __tablename__ = "mandate"
    __table_args__ = (db.CheckConstraint("body IN ('board', 'council') AND (end_date IS NULL OR start_date IS NULL OR start_date <= end_date)", name="ck_mandate"),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    body = db.Column(db.String(16), nullable=False)
    name = db.Column(db.String(140), nullable=False)
    position = db.Column(db.String(140), nullable=False)
    start_date = db.Column(db.Date, nullable=True)
    end_date = db.Column(db.Date, nullable=True)
    rank = db.Column(db.Integer, nullable=False)
    version = db.Column(db.Integer, nullable=False)


class TransparencyReport(db.Model):
    __tablename__ = "transparency_report"
    __table_args__ = (db.CheckConstraint("year BETWEEN 1900 AND 2200 AND recipients >= 0", name="ck_transparency_report"),)

    year = db.Column(db.Integer, primary_key=True, autoincrement=False)
    recipients = db.Column(db.Integer, nullable=False)
    donations = db.Column(db.BigInteger, nullable=False)
    returns = db.Column(db.BigInteger, nullable=False)
    endowments = db.Column(db.BigInteger, nullable=False)
    funds = db.Column(db.BigInteger, nullable=False)
    scholarships = db.Column(db.BigInteger, nullable=False)
    bank_fees = db.Column(db.BigInteger, nullable=False)
    operations = db.Column(db.BigInteger, nullable=False)
    balance = db.Column(db.BigInteger, nullable=False)
    notes = db.Column(db.String(4000), nullable=False)
    version = db.Column(db.Integer, nullable=False)
    published = db.Column(db.JSON, nullable=True)


class DonationSettings(db.Model):
    __tablename__ = "donations"
    __table_args__ = (db.CheckConstraint("id = 1", name="ck_donations"),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=False)
    version = db.Column(db.Integer, nullable=False)
    recipient = db.Column(db.String(160), nullable=False)
    bank = db.Column(db.String(160), nullable=False)
    iban = db.Column(db.String(160), nullable=False)
    bic = db.Column(db.String(160), nullable=False)
    purpose = db.Column(db.String(160), nullable=False)
    capital_purpose = db.Column(db.String(160), nullable=False)
    receipt = db.Column(db.String(2000), nullable=False)
    pdf_path = db.Column(db.String(2000), nullable=False)
    portal_url = db.Column(db.String(2000), nullable=False)
    gooding_url = db.Column(db.String(2000), nullable=False)
    wecanhelp_url = db.Column(db.String(2000), nullable=False)


class FundingSettings(db.Model):
    __tablename__ = "funding"
    __table_args__ = (db.CheckConstraint("id = 1", name="ck_funding"),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=False)
    version = db.Column(db.Integer, nullable=False)
    overview = db.Column(db.String(2000), nullable=False)
    application = db.Column(db.String(2000), nullable=False)
    selection = db.Column(db.String(2000), nullable=False)
    support = db.Column(db.String(2000), nullable=False)
    proposal_due = db.Column(db.String(160), nullable=False)
    proposal_text = db.Column(db.String(2000), nullable=False)
    annual_due = db.Column(db.String(160), nullable=False)
    annual_text = db.Column(db.String(2000), nullable=False)
    interim_due = db.Column(db.String(160), nullable=False)
    interim_text = db.Column(db.String(2000), nullable=False)
    rules_path = db.Column(db.String(2000), nullable=False)


class SiteSettings(db.Model):
    __tablename__ = "site_settings"
    __table_args__ = (db.CheckConstraint("id = 1", name="ck_site_settings"),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=False)
    version = db.Column(db.Integer, nullable=False)
    statutes_path = db.Column(db.String(2000), nullable=False)
    volunteers = db.Column(db.String(2000), nullable=False)
    cooperation = db.Column(db.String(2000), nullable=False)
    revista_title = db.Column(db.String(160), nullable=False)
    revista_text = db.Column(db.String(2000), nullable=False)
    supplements = db.Column(db.JSON, nullable=False)
    downloads_path = db.Column(db.String(2000), nullable=False)


class WebsiteMedia(db.Model):
    """Media explicitly released by an active website setting."""

    __tablename__ = "website_media"
    section = db.Column(db.String(32), primary_key=True)
    media_id = db.Column(db.Integer, db.ForeignKey("media.id"), primary_key=True)
