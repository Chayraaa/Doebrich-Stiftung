"""Foundation contact details, governance terms and annual transparency reports."""
from datetime import date

import sqlalchemy as sa
from alembic import op

revision = "a431832ff109"
down_revision = "32c0900d3aab"
branch_labels = None
depends_on = None


def permissions(grant):
    role = sa.table("role", sa.column("id"), sa.column("permissions"), sa.column("is_system"))
    conn = op.get_bind()
    rights = {"foundation.read", "foundation.update", "transparency.publish"}
    rights.update(f"{kind}.{action}" for kind in ("mandates", "transparency")
                  for action in ("read", "create", "update", "delete"))
    for ident, values, system in conn.execute(sa.select(role)).all():
        if grant and not system:
            continue
        before = set(filter(None, (values or "").split(",")))
        after = before | rights if grant else before - rights
        if before != after:
            conn.execute(role.update().where(role.c.id == ident).values(permissions=",".join(sorted(after))))


def upgrade():
    foundation = op.create_table("foundation",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("short_name", sa.String(120), nullable=False),
        sa.Column("legal_form", sa.String(200), nullable=False),
        sa.Column("founded", sa.Date, nullable=False),
        sa.Column("street", sa.String(180), nullable=False),
        sa.Column("postcode", sa.String(12), nullable=False),
        sa.Column("city", sa.String(100), nullable=False),
        sa.Column("contact", sa.String(120), nullable=False),
        sa.Column("phone", sa.String(40), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("revista_email", sa.String(254), nullable=False),
        sa.Column("editorial_contact", sa.String(120), nullable=False),
        sa.Column("tax_office", sa.String(150), nullable=False),
        sa.Column("tax_notice", sa.Date, nullable=False),
        sa.Column("tax_from", sa.Date, nullable=False),
        sa.Column("tax_until", sa.Date, nullable=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.CheckConstraint("id = 1 AND tax_from <= tax_until", name="ck_foundation"))
    mandate = op.create_table("mandate",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("body", sa.String(16), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("position", sa.String(140), nullable=False),
        sa.Column("start_date", sa.Date, nullable=True),
        sa.Column("end_date", sa.Date, nullable=True),
        sa.Column("rank", sa.Integer, nullable=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.CheckConstraint("body IN ('board', 'council') AND (end_date IS NULL OR start_date IS NULL OR start_date <= end_date)", name="ck_mandate"))
    transparency_report = op.create_table("transparency_report",
        sa.Column("year", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("recipients", sa.Integer, nullable=False),
        sa.Column("donations", sa.BigInteger, nullable=False),
        sa.Column("returns", sa.BigInteger, nullable=False),
        sa.Column("endowments", sa.BigInteger, nullable=False),
        sa.Column("funds", sa.BigInteger, nullable=False),
        sa.Column("scholarships", sa.BigInteger, nullable=False),
        sa.Column("bank_fees", sa.BigInteger, nullable=False),
        sa.Column("operations", sa.BigInteger, nullable=False),
        sa.Column("balance", sa.BigInteger, nullable=False),
        sa.Column("notes", sa.String(4000), nullable=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("published", sa.JSON, nullable=True),
        sa.CheckConstraint("year BETWEEN 1900 AND 2200 AND recipients >= 0", name="ck_transparency_report"))
    op.bulk_insert(foundation, [dict(
        id=1, version=1, short_name="Döbrich-Stiftung",
        name="Annette und Wolfgang Döbrich-Stiftung zur Ausbildung von Kindern und Jugendlichen in Zentralamerika",
        legal_form="Kirchliche Stiftung des öffentlichen Rechts", founded=date(2004, 1, 1),
        street="Traubinger-Moos-Weg 4", postcode="82340", city="Feldafing",
        contact="Dr. Wolfgang Döbrich", editorial_contact="Dr. Wolfgang Döbrich",
        phone="+49 8157 60 91 34", email="wolfgang@doebrich-stiftung.de",
        revista_email="wolfgang@doebrich-stiftung.de", tax_office="Finanzamt München",
        tax_notice=date(2024, 7, 16), tax_from=date(2025, 1, 1), tax_until=date(2027, 12, 31))])
    # Published membership list dated 28 July 2026. Individual terms were not supplied.
    board = [("Dr. Wolfgang Döbrich", "Stifter"), ("Luisa Hermann", "Landessynode"),
             ("Dr. Gabriele Hörschelmann", "Vertretung des Landesbischofs")]
    council = ["Jordy Alemán", "Johannes Bauer", "Gerda Binz", "Beate Deyerl", "Annette Döbrich",
               "Simon Döbrich", "Tobias Döbrich", "Dr. Wolfgang Döbrich", "Dr. Christoph Foerst",
               "Dietmar Frey", "Albrecht von Fumetti", "Ingrid Keil", "Dr. Jürgen Löschberger",
               "Dr. Kai-Niclas Michels", "Jemima Neubert", "Dieter Prager", "Eberhard Schmolz",
               "Kerstin Schönleben", "Karla Schramm", "Tanja Strauß"]
    offices = {"Dr. Jürgen Löschberger": "Vorsitz", "Dr. Kai-Niclas Michels": "Finanzen"}
    for body, people in [("board", board), ("council", [(n, offices.get(n, "")) for n in council])]:
        op.bulk_insert(mandate, [dict(body=body, name=name, position=position, rank=i, version=1)
                                 for i, (name, position) in enumerate(people, 1)])
    report = dict(year=2025, version=1, recipients=63, donations=4137500, returns=1845300,
                  endowments=5998500, funds=61972700, scholarships=4125000, bank_fees=240344,
                  operations=301696, balance=1315700,
                  notes="Sternstunden e. V. sagte für 2024 und 2025 jeweils 17.075 Euro für zusätzliche Stipendien zu.")
    op.get_bind().execute(transparency_report.insert().values(**report, published=report))
    permissions(True)


def downgrade():
    permissions(False)
    op.drop_table("transparency_report")
    op.drop_table("mandate")
    op.drop_table("foundation")
