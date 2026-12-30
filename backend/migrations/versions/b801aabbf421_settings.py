"""Manage donations, scholarship rules and website details."""
import sqlalchemy as sa
from alembic import op

revision = "b801aabbf421"
down_revision = "a431832ff109"
branch_labels = None
depends_on = None


def permissions(grant):
    role = sa.table("role", sa.column("id"), sa.column("permissions"), sa.column("is_system"))
    conn = op.get_bind()
    rights = {f"{kind}.{action}" for kind in ("donations", "funding", "site_settings")
              for action in ("read", "update")}
    for ident, values, system in conn.execute(sa.select(role)).all():
        if grant and not system:
            continue
        before = set(filter(None, (values or "").split(",")))
        after = before | rights if grant else before - rights
        if before != after:
            conn.execute(role.update().where(role.c.id == ident).values(permissions=",".join(sorted(after))))


def upgrade():
    table = op.create_table(
        "donations",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("recipient", sa.String(160), nullable=False),
        sa.Column("bank", sa.String(160), nullable=False),
        sa.Column("iban", sa.String(160), nullable=False),
        sa.Column("bic", sa.String(160), nullable=False),
        sa.Column("purpose", sa.String(160), nullable=False),
        sa.Column("capital_purpose", sa.String(160), nullable=False),
        sa.Column("receipt", sa.String(2000), nullable=False),
        sa.Column("pdf_path", sa.String(2000), nullable=False),
        sa.Column("portal_url", sa.String(2000), nullable=False),
        sa.Column("gooding_url", sa.String(2000), nullable=False),
        sa.Column("wecanhelp_url", sa.String(2000), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_donations"),
    )
    op.bulk_insert(table, [dict(
        id=1, version=1,
        recipient="Döbrich-Stiftung",
        bank="Evangelische Bank",
        iban="DE30 5206 0410 0003 4060 08",
        bic="GENODEF1EK1",
        purpose="Spende für Stipendium",
        capital_purpose="Grundstockvermögen",
        receipt="Für die Zuwendungsbestätigung benötigen wir zusätzlich Ihre Postanschrift. Die Stiftung führt ein Spendenbuch und verzeichnet Zustiftungen im Stiftungsbuch.",
        pdf_path="/archiv/e523c9c11b25737385e0.pdf",
        portal_url="https://www.spendenportal.de/main/org.php?projekt_id=9104",
        gooding_url="https://spenden.gooding.de/doebrich-stiftung-fuer-jugendliche-in-zentralamerika-120345",
        wecanhelp_url="https://www.wecanhelp.de/donation_frame.php?org_id=482340001&border=1&amount=50&comment=f%C3%BCr%20den%20Stiftungszweck",
    )])
    table = op.create_table(
        "funding",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("overview", sa.String(2000), nullable=False),
        sa.Column("application", sa.String(2000), nullable=False),
        sa.Column("selection", sa.String(2000), nullable=False),
        sa.Column("support", sa.String(2000), nullable=False),
        sa.Column("proposal_due", sa.String(160), nullable=False),
        sa.Column("proposal_text", sa.String(2000), nullable=False),
        sa.Column("annual_due", sa.String(160), nullable=False),
        sa.Column("annual_text", sa.String(2000), nullable=False),
        sa.Column("interim_due", sa.String(160), nullable=False),
        sa.Column("interim_text", sa.String(2000), nullable=False),
        sa.Column("rules_path", sa.String(2000), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_funding"),
    )
    op.bulk_insert(table, [dict(
        id=1, version=1,
        overview="Die Stiftung unterstützt Schülerinnen, Schüler, Auszubildende und Studierende in fünf Ländern. Ein Stipendium hilft bei Schul- und Studiengebühren und den täglichen Fahrtkosten.",
        application="Interessierte reichen ein persönliches Schreiben und den Stipendienantrag bei ihrer Kirche ein. Die Kirche muss der Bewerbung zustimmen.",
        selection="Die örtlichen Komitees prüfen den finanziellen Bedarf, die Eignung für die Ausbildung und das Engagement in der Gemeinde. Beirat und Vorstand treffen die endgültige Auswahl.",
        support="Die Komitees bleiben während der Ausbildung in Kontakt. Am Jahresende berichten die Geförderten über ihre Leistungen und ihre Mitarbeit in der Gemeinde.",
        proposal_due="15. Februar",
        proposal_text="Die Kirchen reichen ihre Vorschläge ein. Für neue Anträge gehören Bewerbungsschreiben, Personalblatt und Foto dazu. Für eine Weiterförderung zählen der persönliche Bericht und der Ausbildungsnachweis.",
        annual_due="1. März",
        annual_text="Für das Vorjahr legen die Kirchen ihre Abrechnung samt Belegen vor. Die Geförderten dokumentieren den Ausbildungsverlauf und gegebenenfalls ihren Abschluss.",
        interim_due="15. August",
        interim_text="Die Kirchen reichen Berichte und Abrechnungen für das erste Halbjahr zur Zwischenprüfung ein.",
        rules_path="/de/die-stiftung/stiftungszweck/vergabeordnung-2023",
    )])
    table = op.create_table(
        "site_settings",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("statutes_path", sa.String(2000), nullable=False),
        sa.Column("volunteers", sa.String(2000), nullable=False),
        sa.Column("cooperation", sa.String(2000), nullable=False),
        sa.Column("revista_title", sa.String(160), nullable=False),
        sa.Column("revista_text", sa.String(2000), nullable=False),
        sa.Column("issue", sa.String(160), nullable=False),
        sa.Column("supplement_path", sa.String(2000), nullable=False),
        sa.Column("downloads_path", sa.String(2000), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_site_settings"),
    )
    op.bulk_insert(table, [dict(
        id=1, version=1,
        statutes_path="/de/transparenz/satzung-2021",
        volunteers="Die Stiftung hat keine Angestellten. Annette und Wolfgang Döbrich organisieren die laufende Arbeit. Ehrenamtliche helfen bei Übersetzungen, Abrechnungen, Website und Redaktion der Revista. Eine freie Mitarbeiterin gestaltet das Heft.",
        cooperation="Das Lateinamerikareferat von Mission EineWelt in Neuendettelsau koordiniert die Partnerschaft. Daneben arbeiten einzelne Dekanate und Gemeinden direkt zusammen.",
        revista_title="Revista Informativa",
        revista_text="Zweimal im Jahr berichten Geförderte über ihre Ausbildung. Das Heft enthält außerdem Beiträge aus Zentralamerika, Einblicke in die Partnerkirchen, Buchhinweise und Informationen zu den Finanzen der Stiftung.",
        issue="32",
        supplement_path="/de/revista/revista-ab-2020/revista-juni-2026/dokumentation",
        downloads_path="/de/download",
    )])
    permissions(True)


def downgrade():
    permissions(False)
    op.drop_table("donations")
    op.drop_table("funding")
    op.drop_table("site_settings")
