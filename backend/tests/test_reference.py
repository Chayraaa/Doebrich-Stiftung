from app.extensions import db
from app.models import Role
from .test_auth import admin, login
from .test_editorial_api import create, editor


def test_countries(editor):
    path = "/api/countries"
    assert editor.post(path, json=dict(name="A", iso_code="abc")).status_code == 400
    data = dict(name=" Guatemala ", iso_code="gt")
    result = editor.post(path, json=data)
    assert result.status_code == 201
    assert result.json == dict(id=1, name="Guatemala", iso_code="GT")
    assert editor.post(path, json=data).status_code == 409
    assert editor.get(path).json["items"] == [result.json]
    assert editor.patch(path + "/1", json={"name": "Guatemala City"}).status_code == 200
    assert editor.get(path + "/1").json["name"] == "Guatemala City"
    create(editor, fields={"country_ids": [1]})
    assert editor.delete(path + "/1").status_code == 409
    assert editor.post(path, json=dict(name="Chile", iso_code="CL")).status_code == 201
    assert editor.delete(path + "/2").status_code == 204
    assert editor.get(path + "/2").status_code == 404
    assert editor.get("/api/audit-logs?search=country.deleted").json["total"] == 1


def test_languages(editor):
    path = "/api/languages"
    data = dict(name="Französisch", native_name="Français", code="fr", sort_order=4)
    assert editor.post(path, json=data).status_code == 201
    assert editor.post(path, json={**data, "code": "FR"}).status_code == 409
    assert editor.patch(path + "/fr", json={"code": "it"}).status_code == 400
    assert editor.patch(path + "/fr", json={"is_default": True}).status_code == 200
    for changes in ({"active": False}, {"is_default": False}):
        assert editor.patch(path + "/fr", json=changes).status_code == 409
    assert editor.delete(path + "/fr").status_code == 409
    assert editor.patch(path + "/es", json={"is_default": True}).status_code == 200
    assert not editor.get(path + "/fr").json["is_default"]
    assert editor.delete(path + "/fr").status_code == 204
    create(editor)
    assert editor.patch(path + "/de", json={"active": False}).status_code == 200
    assert editor.delete(path + "/de").status_code == 409
    assert len(editor.get(path + "?include_inactive=true").json["items"]) == 2
    assert [r["code"] for r in editor.get(path).json["items"]] == ["es"]
    assert editor.patch(path + "/de", json={"active": True}).status_code == 200


def test_restricted_access(admin):
    assert admin.get("/api/countries").status_code == 401
    admin.environ_base["HTTP_X_CSRF_TOKEN"] = login(admin).json["csrf_token"]
    with admin.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["news.update"]
        db.session.commit()
    assert admin.get("/api/languages").status_code == 200
    for path in ("/api/countries", "/api/languages?include_inactive=true", "/api/languages/de"):
        assert admin.get(path).status_code == 403
    assert admin.delete("/api/countries/1").status_code == 403
    assert admin.patch("/api/languages/de", json={"active": False}).status_code == 403


def test_deactivation_preserves_release(editor):
    path = create(editor)
    public = "/api/public/publications?language=de"
    release = dict(version=1, translation_version=1, language_code="de")
    assert editor.post(path + "/publish", json=release).status_code == 200
    visitor = editor.application.test_client()
    before = visitor.get(public).json["items"]
    assert len(before) == 1
    assert editor.patch("/api/languages/de", json={"active": False}).status_code == 200
    assert visitor.get(public).json["items"] == []
    assert editor.patch("/api/languages/de", json={"active": True}).status_code == 200
    assert visitor.get(public).json["items"] == before


def test_create_cannot_replace_default_without_update(editor):
    assert editor.patch("/api/languages/de", json={"is_default": True}).status_code == 200
    with editor.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["languages.create"]
        db.session.commit()
    data = dict(name="Französisch", native_name="Français", code="fr")
    assert editor.post("/api/languages", json=dict(data, is_default=True)).status_code == 403
    assert editor.post("/api/languages", json=data).status_code == 201
    assert next(row for row in editor.get("/api/languages").json["items"] if row["is_default"])["code"] == "de"


def test_language_order(editor):
    path = "/api/languages"
    order = path + "/order"
    assert editor.patch(path + "/es", json={"active": False}).status_code == 200
    assert editor.put(order, json={"codes": ["es", "de"]}).status_code == 204
    assert editor.put(order, json={"codes": ["de"]}).status_code == 409
    assert editor.put(order, json={"codes": ["de", "de"]}).status_code == 400
    assert editor.put(order, json={"codes": ["de", "fr"]}).status_code == 409
    rows = editor.get(path + "?include_inactive=true").json["items"]
    assert [(row["code"], row["sort_order"]) for row in rows] == [("es", 1), ("de", 2)]
    assert editor.patch(path + "/es", json={"active": True}).status_code == 200
    result = editor.post(path, json=dict(code="fr", name="Französisch", native_name="Français"))
    assert result.json["sort_order"] == 3
    assert [row["code"] for row in editor.get(path).json["items"]] == ["es", "de", "fr"]
    with editor.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["languages.read"]
        db.session.commit()
    assert editor.put(order, json={"codes": ["de", "es", "fr"]}).status_code == 403


def test_directories_and_publications(editor):
    with editor.application.app_context():
        # Match PostgreSQL's cascading deletion of publication subtype records.
        db.session.execute(db.text("PRAGMA foreign_keys=ON"))
    country = editor.post("/api/countries", json=dict(name="Guatemala", iso_code="GT")).json
    for resource, fields, option, kind, key in [
        ("churches", dict(name="Church", abbreviation="ABC"), "churches", "church_information", "church_id"),
        ("scholarship-recipients", dict(first_name="Ana", last_name="Luna", scholarship_start="2026-02-01"),
         "recipients", "scholarship_profile", "recipient_id"),
    ]:
        path = "/api/" + resource
        assert editor.post(path, json=fields).status_code == 400
        assert editor.post(path, json=dict(fields, country_id=999)).status_code == 400
        result = editor.post(path, json=dict(fields, country_id=country["id"]))
        assert result.status_code == 201 and result.json["country_name"] == "Guatemala"
        assert editor.get(path).json["items"] == [result.json]
        item = path + "/" + str(result.json["id"])
        assert editor.get(item).json == result.json
        assert editor.delete("/api/countries/1").status_code == 409
        if key == "recipient_id":
            assert editor.patch(item, json=dict(scholarship_end="2026-01-31")).status_code == 400
            assert editor.patch(item, json=dict(scholarship_end="2026-04-30")).status_code == 200
            assert editor.patch(item, json=dict(scholarship_start="2027-01-01")).status_code == 400
            assert editor.patch(item, json=dict(scholarship_end=None)).json["scholarship_end"] is None
            name = "Ana Luna"
        else:
            assert editor.patch(item, json=dict(name="  ")).status_code == 400
            assert editor.patch(item, json=dict(name="Iglesia")).status_code == 200
            name = "Iglesia"
        assert editor.get("/api/editor-options").json[option] == [{"id": 1, "name": name}]
        assert editor.get("/api/audit-logs").json["items"][0]["record_name"] == name
        publication = create(editor, kind, {key: 1})
        assert editor.delete(item).status_code == 409
        assert editor.delete(publication).status_code == 204
        assert editor.delete(item).status_code == 204
        assert editor.get(item).status_code == 404


def test_directory_access(editor):
    editor.post("/api/countries", json=dict(name="Guatemala", iso_code="GT"))
    editor.post("/api/churches", json=dict(name="Iglesia", country_id=1))
    with editor.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["church_information.create", "audit.read"]
        db.session.commit()
    assert editor.get("/api/editor-options").json["churches"][0]["name"] == "Iglesia"
    assert "record_name" not in editor.get("/api/audit-logs").json["items"][0]
    for path in ("/api/churches", "/api/scholarship-recipients"):
        assert editor.get(path).status_code == 403
        assert editor.delete(path + "/1").status_code == 403


def test_partial_scholarship_period(editor):
    editor.post("/api/countries", json=dict(name="Guatemala", iso_code="GT"))
    path = "/api/scholarship-recipients"
    result = editor.post(path, json=dict(first_name="Ana Rosa", country_id=1,
                                         scholarship_start_year=2017, is_former=True))
    assert result.status_code == 201 and result.json["last_name"] is None
    assert result.json["scholarship_start"] is None and result.json["is_former"]
    assert editor.get("/api/editor-options").json["recipients"][0]["name"] == "Ana Rosa"
    assert editor.get("/api/audit-logs").json["items"][0]["record_name"] == "Ana Rosa"
    assert editor.patch(path+"/1", json={"scholarship_end": "2016-12-01"}).status_code == 400
    assert editor.patch(path+"/1", json={"scholarship_end_year": 2016}).status_code == 400
    assert editor.patch(path+"/1", json={"scholarship_end_year": 2020}).status_code == 200
    changed = editor.patch(path+"/1", json={"scholarship_start": "2018-03-01"}).json
    assert changed["scholarship_start_year"] is None and changed["scholarship_start"] == "2018-03-01"
