from app.extensions import db
from app.models import Media, Role, User
from app.services.publications.workflow import public_media
from .test_auth import admin
from .test_editorial_api import editor


def test_reports(editor):
    path = "/api/transparency"
    item = path + "/2026"
    def public():
        return editor.get("/api/public/foundation").json["reports"]

    data = dict(year=2026, recipients=12, donations=100, returns=10, funds=1000,
                endowments=0, scholarships=80, operations=10, bank_fees=5, balance=15, notes="")
    assert editor.post(path, json=data).status_code == 201
    assert not public()
    assert editor.post(item + "/publish", json={"version": 1}).status_code == 200
    assert public() == [data]
    data.pop("year")
    data.update(version=2, notes="Revised")
    assert editor.put(item, json=data).status_code == 200
    assert editor.put(item, json=data).status_code == 409
    assert public()[0]["notes"] == ""
    assert editor.delete(item + "?version=3").status_code == 409
    assert editor.post(item + "/unpublish", json={"version": 3}).status_code == 200
    assert not public()
    assert editor.delete(item + "?version=4").status_code == 204


def test_mandates(editor):
    data = dict(name="Test", body="board", position="", rank=1, start_date=None, end_date=None)
    for extra in ({}, {"start_date": "2199-01-01"}, {"end_date": "2000-01-01"}):
        assert editor.post("/api/mandates", json=data | extra).status_code == 201
    assert len(editor.get("/api/mandates").json["items"]) == 3
    assert len(editor.get("/api/public/foundation").json["mandates"]) == 1
    data.update(start_date="2027-01-01", end_date="2026-01-01")
    assert editor.post("/api/mandates", json=data).status_code == 400


def test_access(editor):
    with editor.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["transparency.read"]
        db.session.commit()
    assert editor.get("/api/foundation").status_code == 403
    assert editor.post("/api/transparency/2025/publish", json={"version": 1}).status_code == 403


def test_contact(editor):
    data = dict(name="Foundation " * 12, short_name="Foundation", founded="2004-01-01",
                legal_form="Foundation", contact="Contact", street="Street", city="Town",
                postcode="12345", email="test@example.org", revista_email="test@example.org",
                editorial_contact="Editor", phone="123", tax_office="Office",
                tax_notice="2024-07-16", tax_from="2025-01-01", tax_until="2027-12-31", version=0)
    assert editor.put("/api/foundation", json=data).status_code == 200
    assert editor.get("/api/public/foundation").json["foundation"]["name"] == data["name"].strip()
    data.update(version=1, email="a")
    assert editor.put("/api/foundation", json=data).status_code == 400
    data.update(email="changed@example.org")
    assert editor.put("/api/foundation", json=data).status_code == 200
    assert editor.get("/api/foundation").json["email"] == data["email"]


def test_settings(editor):
    values = {
        "donations": {
            "recipient": "Döbrich-Stiftung",
            "bank": "Evangelische Bank",
            "iban": "DE30 5206 0410 0003 4060 08",
            "bic": "GENODEF1EK1",
            "purpose": "Spende für Stipendium",
            "capital_purpose": "Grundstockvermögen",
            "receipt": "Für die Zuwendungsbestätigung benötigen wir zusätzlich Ihre Postanschrift. Die Stiftung führt ein Spendenbuch und verzeichnet Zustiftungen im Stiftungsbuch.",
            "pdf_path": "/archiv/e523c9c11b25737385e0.pdf",
            "portal_url": "https://www.spendenportal.de/main/org.php?projekt_id=9104",
            "gooding_url": "https://spenden.gooding.de/doebrich-stiftung-fuer-jugendliche-in-zentralamerika-120345",
            "wecanhelp_url": "https://www.wecanhelp.de/donation.php?org_id=482340001&border=1&amount=50&comment=f%C3%BCr%20den%20Stiftungszweck"
        },
        "funding": {
            "overview": "Die Stiftung unterstützt Schülerinnen, Schüler, Auszubildende und Studierende in fünf Ländern. Ein Stipendium hilft bei Schul- und Studiengebühren und den täglichen Fahrtkosten.",
            "application": "Interessierte reichen ein persönliches Schreiben und den Stipendienantrag bei ihrer Kirche ein. Die Kirche muss der Bewerbung zustimmen.",
            "selection": "Die örtlichen Komitees prüfen den finanziellen Bedarf, die Eignung für die Ausbildung und das Engagement in der Gemeinde. Beirat und Vorstand treffen die endgültige Auswahl.",
            "support": "Die Komitees bleiben während der Ausbildung in Kontakt. Am Jahresende berichten die Geförderten über ihre Leistungen und ihre Mitarbeit in der Gemeinde.",
            "proposal_due": "15. Februar",
            "proposal_text": "Die Kirchen reichen ihre Vorschläge ein. Für neue Anträge gehören Bewerbungsschreiben, Personalblatt und Foto dazu. Für eine Weiterförderung zählen der persönliche Bericht und der Ausbildungsnachweis.",
            "annual_due": "1. März",
            "annual_text": "Für das Vorjahr legen die Kirchen ihre Abrechnung samt Belegen vor. Die Geförderten dokumentieren den Ausbildungsverlauf und gegebenenfalls ihren Abschluss.",
            "interim_due": "15. August",
            "interim_text": "Die Kirchen reichen Berichte und Abrechnungen für das erste Halbjahr zur Zwischenprüfung ein.",
            "rules_path": "/de/die-stiftung/stiftungszweck/vergabeordnung-2023"
        },
        "site_settings": {
            "statutes_path": "/de/transparenz/satzung-2021",
            "volunteers": "Die Stiftung hat keine Angestellten. Annette und Wolfgang Döbrich organisieren die laufende Arbeit. Ehrenamtliche helfen bei Übersetzungen, Abrechnungen, Website und Redaktion der Revista. Eine freie Mitarbeiterin gestaltet das Heft.",
            "cooperation": "Das Lateinamerikareferat von Mission EineWelt in Neuendettelsau koordiniert die Partnerschaft. Daneben arbeiten einzelne Dekanate und Gemeinden direkt zusammen.",
            "revista_title": "Revista Informativa",
            "revista_text": "Zweimal im Jahr berichten Geförderte über ihre Ausbildung. Das Heft enthält außerdem Beiträge aus Zentralamerika, Einblicke in die Partnerkirchen, Buchhinweise und Informationen zu den Finanzen der Stiftung.",
            "supplements": [{"issue": 32, "path": "/de/revista/revista-ab-2020/revista-juni-2026/dokumentation"}],
            "downloads_path": "/de/download"
        }
    }
    for kind, data in values.items():
        path = "/api/" + kind.replace("_", "-")
        assert editor.put(path, json=dict(data, version=0)).status_code == 200
        assert editor.get("/api/public/foundation").json[kind] == data
        assert editor.put(path, json=dict(data, version=0)).status_code == 409
    with editor.application.app_context():
        uploader = db.session.scalar(db.select(User))
        pdf = Media(uploader=uploader, object_key="report.pdf", original_filename="Report.pdf",
                    mime_type="application/pdf", size=125)
        db.session.add(pdf)
        db.session.commit()
        ident = pdf.id
        assert not public_media(ident)
    assert editor.get("/api/media?pdf=true&q=report").json["items"][0]["id"] == ident
    site = dict(values["site_settings"], version=1)
    more = dict(site, supplements=site["supplements"] + [{"issue": 33, "path": f"/media/{ident}"}])
    assert editor.put("/api/site-settings", json=more).status_code == 200
    assert len(editor.get("/api/public/foundation").json["site_settings"]["supplements"]) == 2
    with editor.application.app_context():
        assert public_media(ident)
    assert editor.put("/api/site-settings", json=dict(site, version=2)).status_code == 200
    with editor.application.app_context():
        assert not public_media(ident)
    donation = dict(values["donations"], version=1)
    for invalid in [dict(iban="DE00 5206 0410 0003 4060 08"), dict(bic="123"),
                    dict(portal_url="https://www.spendenportal.de.example.org"),
                    dict(pdf_path="//example.org/a.pdf")]:
        assert editor.put("/api/donations", json=donation | invalid).status_code == 400
    assert editor.put("/api/donations", json=dict(donation, portal_url="")).status_code == 200
    assert editor.get("/api/public/foundation").json["donations"]["portal_url"] == ""
    with editor.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["foundation.read", "foundation.update"]
        db.session.commit()
    assert editor.put("/api/donations", json=dict(donation, version=2)).status_code == 403
