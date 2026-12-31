from datetime import date

import pytest

from app.extensions import db
from app.models import Church, Country, Language, Role, ScholarshipRecipient
from .test_auth import admin, login
from .test_media_api import api, upload

ROOT = "/api/publications"
PUBLIC = "/api/public/publications"
DE = dict(language_code="de", title="Über uns", content={"type": "doc"})


@pytest.fixture
def editor(admin):
    admin.environ_base["HTTP_X_CSRF_TOKEN"] = login(admin).json["csrf_token"]
    with admin.application.app_context():
        db.session.add_all(Language(code=c, name=c, native_name=c) for c in ("de", "es"))
        db.session.commit()
    return admin


def create(client, kind="news", fields=None, translation=DE):
    result = client.post(ROOT, json=dict(type=kind, details=fields or {}, translation=translation))
    assert result.status_code == 201, result.json
    return ROOT + "/" + str(result.json["id"])


def test_public_news_excerpt_is_from_the_released_revision(editor):
    from app.models import PublicationTranslation

    def document(text):
        return {"type": "doc", "content": [{"type": "paragraph", "content": [
            {"type": "text", "text": text}]}]}

    path = create(editor, translation=dict(DE, content=document("Public paragraph")))
    release = dict(version=1, translation_version=1, language_code="de")
    assert editor.post(path + "/publish", json=release).status_code == 200
    assert editor.get(ROOT + "?quality=changes").json["total"] == 0
    with editor.application.app_context():
        PublicationTranslation.query.one().content = document("Private edit")
        db.session.commit()
    assert editor.get(ROOT + "?quality=changes").json["total"] == 1
    visitor = editor.application.test_client()
    item, = visitor.get(PUBLIC + "?language=de").json["items"]
    assert item["excerpt"] == "Public paragraph"
    assert "content" not in item


def test_types_and_permissions(editor):
    with editor.application.app_context():
        country = Country(name="Guatemala", iso_code="GT")
        db.session.add_all([Church(name="A", country=country), ScholarshipRecipient(
            country=country, first_name="A", last_name="B", scholarship_start=date.today())])
        db.session.commit()
    for kind, fields in [
        ("news", dict(country_ids=[1])), ("foundation_news", {}),
        ("travel_report", dict(travel_start="2026-01-01")), ("yearly_report", dict(year=2026)),
        ("event", dict(start_date="2026-01-01T10:00:00Z")), ("revista", dict(issue_number=2, release_year=2026)),
        ("page", dict(identifier="about")), ("church_information", dict(church_id=1)),
        ("scholarship_profile", dict(recipient_id=1, church_id=1)),
    ]:
        path = create(editor, kind, fields)
        assert editor.get(path).json["type"] == kind
    assert editor.get(ROOT + "?language=de&country_id=1&search=uns").json["total"] == 1
    options = editor.get("/api/editor-options?scope=catalog").json
    assert "users" in options and "recipients" not in options
    assert options["churches"] == [{"id": 1, "name": "A"}]
    assert editor.get(ROOT + "?limit=2").json["total"] == 9
    for query, count in [
        ("countries=1", 3), ("churches=1", 2), ("years=2025,2026", 3),
        ("issues=2&years=2026", 1), ("path=bou", 1), ("quality=no_cover", 3),
        ("period_from=2026-01-01&period_to=2026-01-02&type=travel_report", 1),
        ("languages=es&translation=missing", 9), ("languages=de&translation=missing", 0),
        ("quality=missing", 9), ("languages=de&translation=unpublished", 9),
        ("kinds=page,event", 2), ("authors=1&editor_ids=1", 9),
        ("since=2000-01-01T00:00:00Z&until=2100-01-01T00:00:00Z", 9),
    ]:
        response = editor.get(ROOT + "?" + query)
        assert response.status_code == 200 and response.json["total"] == count, (query, response.json)
    for key in ["type", "editor", "author", "title", "languages", "path", "status"]:
        assert len(editor.get(ROOT + "?sort=-" + key + "&limit=2").json["items"]) == 2
    assert editor.post(ROOT, json=dict(type="event", details={}, translation=DE)).status_code == 400
    with editor.application.app_context():
        db.session.scalar(db.select(Role).filter_by(name="admin")).permissions = ["news.read", "news.update"]
        db.session.commit()
    assert editor.get(ROOT).json["total"] == 1
    options = editor.get("/api/editor-options?scope=catalog").json
    assert set(options) == {"countries"}
    assert editor.get(ROOT + "?kinds=news,page&sort=type").json["total"] == 1
    assert editor.get(path).status_code == 403
    assert editor.patch(path, json=dict(type="news", version=1, details=dict(country_ids=[]))).status_code == 403


def test_revisions(editor):
    path = create(editor)
    tr = path + "/translations/de"
    assert editor.post(path + "/translations", json=DE).status_code == 409
    assert editor.get(tr).json["slug"] == "ueber-uns"
    change = dict(version=1, title="Neu", autosave=True)
    assert editor.patch(tr, json=change).json["version"] == 2
    assert editor.patch(tr, json=change).status_code == 409
    revisions = tr + "/revisions"
    for version in (2, 3, 4):
        autosave = dict(version=version, title=f"Entwurf {version}", autosave=True)
        assert editor.patch(tr, json=autosave).json["version"] == version + 1
    assert editor.get(tr).json["unversioned_changes"] is True
    assert len(editor.get(revisions).json["items"]) == 1
    assert editor.patch(tr, json=dict(version=5, title="Entwurf 4")).status_code == 200
    assert editor.get(tr).json["unversioned_changes"] is False
    assert len(editor.get(revisions).json["items"]) == 2
    assert editor.post(revisions + "/1/restore", json=dict(version=6)).json["title"] == DE["title"]
    assert len(editor.get(revisions).json["items"]) == 3
    assert editor.delete(tr).status_code == 409
    assert editor.delete(path).status_code == 204


def test_embedded_media_release(api):
    with api.application.app_context():
        db.session.add(Language(code="de", name="German", native_name="Deutsch"))
        db.session.commit()
    visitor = api.application.test_client()
    mid = upload(api).json["id"]
    path = create(api)
    tr = path + "/translations/de"
    image = {"type": "image", "attrs": {"mediaId": mid}}
    for invalid in ({"display": "iframe"}, {"widthPercent": 101}, {"readerHeight": -5}):
        bad = {"type": "image", "attrs": {"mediaId": mid, **invalid}}
        assert api.patch(tr, json=dict(version=1, content={"type": "doc", "content": [bad]})).status_code == 400
    image["attrs"].update(display="embed", widthPercent=75)
    doc = {"type": "doc", "content": [image]}
    assert api.patch(tr, json=dict(version=1, content=doc)).status_code == 200
    assert api.get(tr + "/media").json["items"][0]["id"] == mid
    assert api.post(path + "/publish", json=dict(
        version=1, translation_version=2, language_code="de")).status_code == 200
    assert api.patch(tr, json=dict(version=3, content=DE["content"])).status_code == 200
    assert visitor.get(f"/media/{mid}/download").status_code == 302
    thumb = visitor.get(f"/media/{mid}/thumbnail")
    assert thumb.status_code == 200 and thumb.mimetype == "image/webp"
    assert visitor.get(f"/media/{mid}/thumbnail").data == thumb.data
    assert visitor.get(f"/api/media/{mid}/preview").status_code == 401
    assert api.post(path + "/publish", json=dict(
        version=2, translation_version=4, language_code="de")).status_code == 200
    assert visitor.get(f"/media/{mid}").status_code == 401
    assert visitor.get(f"/media/{mid}/thumbnail").status_code == 401


def test_language_release_and_media(api):
    with api.application.app_context():
        db.session.add_all(Language(code=c, name=c, native_name=c) for c in ("de", "es"))
        db.session.commit()
    visitor = api.application.test_client()
    mid = upload(api).json["id"]
    url = f"/media/{mid}"
    path = create(api, fields=dict(thumbnail_id=mid))
    tr = path + "/translations"
    assert api.post(tr, json=dict(DE, language_code="es")).status_code == 201
    assert visitor.get(url).status_code == 401
    release = dict(version=1, translation_version=1, language_code="de")
    assert api.post(path + "/publish", json=release).status_code == 200
    assert visitor.get(url).status_code == 302
    assert visitor.get(PUBLIC + "?language=es").json["items"] == []
    assert api.patch(tr + "/de", json=dict(version=2, title="Draft")).status_code == 200
    assert api.patch(path, json=dict(type="news", version=2, details=dict(thumbnail_id=None))).status_code == 200
    item, = visitor.get(PUBLIC + "/1").json["items"]
    assert item["title"] == DE["title"] and item["details"]["thumbnail_id"] == mid
    assert api.post(path + "/publish", json=dict(release, version=3, language_code="es")).status_code == 200
    assert api.post(path + "/unpublish", json=dict(release, version=4, translation_version=3)).status_code == 200
    assert visitor.get(url).status_code == 401
    assert visitor.get(PUBLIC).json["items"][0]["language_code"] == "es"
    assert api.post(path + "/archive", json=dict(version=5)).status_code == 200
    assert api.post(path + "/restore", json=dict(version=6)).json["status"] == "draft"
    assert visitor.get(PUBLIC + "/1").status_code == 404


def test_event_excerpt(editor):
    def paragraph(text):
        return dict(type="paragraph", content=[dict(type="text", text=text)])

    doc = dict(type="doc", content=[
        paragraph("07.05.2020"), paragraph("Sommerfest (1. Juni 2025)"),
        dict(type="heading", content=[dict(type="text", text="Bericht")]),
        dict(type="paragraph", content=[dict(type="text", text="Ein "),
             dict(type="text", text="Treffen ", marks=[{"type": "bold"}]),
             dict(type="text", text="in der Gemeinde " * 25)]),
    ])
    path = create(editor, "event", dict(start_date="2025-06-01T10:00:00Z"),
                  dict(DE, content=doc))
    release = dict(version=1, translation_version=1, language_code="de")
    assert editor.post(path + "/publish", json=release).status_code == 200
    item = editor.get(PUBLIC + "?language=de").json["items"][0]
    assert item["excerpt"].startswith("Ein Treffen in der Gemeinde")
    assert len(item["excerpt"]) <= 220
    assert item["excerpt"].endswith("…")
    assert "content" not in item


def test_preferred_language_falls_back_per_publication(editor):
    first = create(editor)
    second = create(editor, translation=dict(DE, title="Nur Deutsch"))
    assert editor.post(first + "/translations", json=dict(DE, language_code="es", title="Español")).status_code == 201
    release = dict(version=1, translation_version=1, language_code="de")
    for path in (first, second):
        assert editor.post(path + "/publish", json=release).status_code == 200
    query = "?language=es&fallback=de"
    assert editor.get(PUBLIC + "/1" + query).json["items"][0]["title"] == DE["title"]
    assert editor.post(first + "/publish", json=dict(release, version=2, language_code="es")).status_code == 200
    items = editor.get(PUBLIC + query).json["items"]
    assert sorted(i["title"] for i in items) == ["Español", "Nur Deutsch"]
    assert editor.get(PUBLIC + "/1" + query).json["items"][0]["language_code"] == "es"
    assert editor.get(PUBLIC + "/2" + query).json["items"][0]["language_code"] == "de"
    assert len(editor.get(PUBLIC + "?language=es").json["items"]) == 1


def test_revista_supplement_follows_release(editor):
    from app.models import Media, User
    from app.services.publications.workflow import public_media

    with editor.application.app_context():
        pdf = Media(uploader=db.session.scalar(db.select(User)), object_key="extra.pdf",
                    original_filename="extra.pdf", mime_type="application/pdf", size=125)
        db.session.add(pdf)
        db.session.commit()
        mid = pdf.id
    path = create(editor, "revista", dict(issue_number=32, release_year=2026, supplement_pdf_id=mid))
    with editor.application.app_context():
        assert not public_media(mid)
    release = dict(version=1, translation_version=1, language_code="de")
    assert editor.post(path + "/publish", json=release).status_code == 200
    def update(**fields):
        return editor.patch(path, json=dict(type="revista", version=2, details=fields))
    assert update(supplement_page="https://example.org", supplement_pdf_id=None).status_code == 400
    assert update(supplement_page="/de/download").status_code == 400
    links = [dict(title="Fotos", path="/de/fotos"), dict(title="Reise", path="/de/reise")]
    assert update(supplement_links=[dict(title="Bad", path="//example.org")]).status_code == 400
    assert update(supplement_pdf_id=None, supplement_page="/de/download", supplement_links=links).status_code == 200
    assert editor.get(PUBLIC).json["items"][0]["details"]["supplement_pdf_id"] == mid
    with editor.application.app_context():
        assert public_media(mid)
    assert editor.post(path + "/publish", json=dict(release, version=3, translation_version=2)).status_code == 200
    assert editor.get(PUBLIC).json["items"][0]["details"]["supplement_links"] == links
    assert editor.get(PUBLIC).json["items"][0]["details"]["supplement_page"] == "/de/download"
    with editor.application.app_context():
        assert not public_media(mid)


def test_page_hierarchy(editor):
    root = create(editor, "page", {"identifier": "top"})
    parent = editor.get(root).json["id"]
    payload = dict(type="page", parent_id=parent, details={"identifier": "child"}, translation=DE)
    result = editor.post(ROOT, json=payload)
    assert result.status_code == 201, result.json
    child = result.json["id"]
    tree = editor.get(ROOT + "?hierarchy=tree&limit=1").json
    assert tree["total"] == 1
    assert tree["items"][0]["children"][0]["id"] == child
    assert editor.get(ROOT + "?hierarchy=children").json["total"] == 1
    assert len(editor.get("/api/editor-options?scope=hierarchy").json["items"]) == 2
    for target in (parent, child):
        assert editor.patch(root, json=dict(type="page", version=1, parent_id=target,
                                            details={"identifier": "top"})).status_code == 400
    assert editor.delete(root).status_code == 204
    assert editor.get(ROOT + "/" + str(child)).json["parent_id"] is None


def test_category_tree_respects_parent_and_child_permissions(editor):
    root = create(editor)
    parent = editor.get(root).json["id"]
    payload = dict(type="page", parent_id=parent, details={"identifier": "notes"}, translation=DE)
    child = editor.post(ROOT, json=payload).json["id"]
    payload.update(parent_id=child, details={"identifier": "photos"})
    grandchild = editor.post(ROOT, json=payload).json["id"]

    def tree(kind):
        result = editor.get(ROOT + "?hierarchy=tree&type=" + kind)
        assert result.status_code == 200
        assert result.json["total"] == 1
        return result.json["items"][0]

    for kind in ("news", "page"):
        row = tree(kind)
        assert row["id"] == parent
        assert row["children"][0]["id"] == child
        assert row["children"][0]["children"][0]["id"] == grandchild
    with editor.application.app_context():
        role = db.session.scalar(db.select(Role).filter_by(name="admin"))
        role.permissions = ["news.read"]
        db.session.commit()
    assert tree("news")["children"][0]["permission_type"] == "news"
    assert editor.get(f"{ROOT}/{grandchild}").status_code == 200
    assert editor.get(ROOT + "?type=page").json["total"] == 2
    with editor.application.app_context():
        role = db.session.scalar(db.select(Role).filter_by(name="admin"))
        role.permissions = ["page.read"]
        db.session.commit()
    assert editor.get(ROOT + "?hierarchy=tree&type=page").json["total"] == 0
    assert editor.get(f"{ROOT}/{grandchild}").status_code == 403
    assert editor.get("/api/editor-options?scope=hierarchy").json["items"] == []


def test_news_permissions_apply_to_child_actions_only(editor):
    root = create(editor)
    standalone = create(editor, "page", {"identifier": "independent"})
    parent = editor.get(root).json["id"]
    other = editor.get(standalone).json["id"]

    def grant(*actions):
        with editor.application.app_context():
            role = db.session.scalar(db.select(Role).filter_by(name="admin"))
            role.permissions = ["news." + a for a in actions]
            db.session.commit()

    grant("read", "create", "update")
    data = dict(type="page", details={"identifier": "extra"}, translation=DE)
    assert editor.post(ROOT, json=data).status_code == 403
    assert editor.post(ROOT, json=dict(data, parent_id=other)).status_code == 403
    response = editor.post(ROOT, json=dict(data, parent_id=parent))
    assert response.status_code == 201
    assert response.json["permission_type"] == "news"
    child = ROOT + "/" + str(response.json["id"])
    patch = dict(type="page", details=data["details"], version=1)
    assert editor.patch(standalone, json=dict(patch, parent_id=parent)).status_code == 403
    assert editor.patch(child, json=dict(patch, parent_id=None)).status_code == 403
    assert editor.patch(child, json=dict(patch, parent_id=other)).status_code == 403
    assert editor.patch(child, json=patch).status_code == 200
    assert editor.get(child + "/translations/de/revisions").status_code == 200
    release = dict(version=2, translation_version=1, language_code="de")
    assert editor.post(child + "/publish", json=release).status_code == 403
    assert editor.delete(child).status_code == 403
    grant("read", "publish")
    assert editor.patch(child, json=dict(patch, version=2)).status_code == 403
    assert editor.post(child + "/publish", json=release).status_code == 200
    assert editor.get(standalone).status_code == 403
