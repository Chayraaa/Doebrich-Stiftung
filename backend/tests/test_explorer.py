from io import BytesIO

import pytest
from flask_security import hash_password

from app.extensions import db
from app.models import ExplorerNode, ExplorerVersion, User, Role
from app.services.storage import get_media_bucket, get_explorer_bucket
from .test_auth import admin
from .test_media_api import api


@pytest.fixture
def drive(api):
    with api.application.app_context():
        db.session.add(ExplorerNode(id="root", name="/", folder=True, inherit=False))
        db.session.commit()
    return api


def index(client):
    response = client.get("/api/explorer")
    assert response.status_code == 200, response.json
    return {i["id"]: i for i in response.json["items"]}


def folder(api, name, parent="root"):
    r = api.post(f"/api/explorer/{parent}/folders", json={"name": name})
    assert r.status_code == 201, r.json
    return r.json["id"]


def upload(api, parent, name="example.txt", body=b"hello"):
    return api.post(f"/api/explorer/{parent}/upload", data={"file": (BytesIO(body), name)})


def action(api, ident, op, **extra):
    return api.post("/api/explorer/actions", json=dict(ids=[ident], action=op, **extra))


def test_explorer_lifecycle(drive):
    a = folder(drive, "A")
    b = folder(drive, "B", a)
    assert action(drive, a, "move", destination=b).status_code == 409
    assert action(drive, "root", "delete").status_code == 403
    assert upload(drive, a, "../evil.txt").status_code == 400
    assert upload(drive, a, "bad.pdf").status_code == 415
    assert upload(drive, a, "bad.exe").status_code == 415
    response = upload(drive, a)
    assert response.status_code == 201, response.json
    ident = response.json["id"]
    assert upload(drive, a, "EXAMPLE.txt").status_code == 409
    assert upload(drive, ident, body=b"replacement").status_code == 201
    url = f"/api/explorer/{ident}/content"
    partial = drive.get(url + "?preview=true", headers={"Range": "bytes=1-3"})
    assert partial.status_code == 206 and partial.data == b"epl"
    assert drive.get(url, headers={"Range": "bytes=900-"}).status_code == 416
    assert drive.get(url).data == b"replacement"
    assert action(drive, ident, "rename", name="neu.txt").status_code == 204
    assert action(drive, ident, "copy", destination=b, name="copy.txt").status_code == 204
    assert action(drive, ident, "move", destination=b).status_code == 204
    assert index(drive)[ident]["parent_id"] == b
    assert action(drive, a, "delete").status_code == 204
    assert drive.get(url).status_code == 404 and ident not in index(drive)
    assert action(drive, a, "restore").status_code == 204
    assert drive.get(url).data == b"replacement"
    with drive.application.app_context():
        assert ExplorerVersion.query.count() == 3
        assert not list(get_media_bucket().objects.all())
    assert action(drive, a, "delete").status_code == 204
    assert action(drive, a, "purge").status_code == 204
    assert list(index(drive)) == ["root"]
    with drive.application.app_context():
        assert not list(get_explorer_bucket().objects.all())


def test_private_subtrees(drive):
    outer = folder(drive, "hidden")
    shared = folder(drive, "shared", outer)
    child = folder(drive, "child", shared)
    ident = upload(drive, child).json["id"]
    with drive.application.app_context():
        role = Role(name="files", permissions=["explorer.read", "explorer.delete", "media.read"])
        user = User(username="guest", first_name="A", last_name="B", roles=[role],
                    email="guest@example.org", active=True, fs_uniquifier="guest",
                    password=hash_password("test-password-12345"))
        db.session.add(user)
        db.session.commit()
        uid, rid = user.id, role.id
    guest = drive.application.test_client()
    token = guest.get("/api/auth/csrf").json["csrf_token"]
    login = guest.post("/api/auth/login", json=dict(username="guest", password="test-password-12345"),
                       headers={"X-CSRF-Token": token})
    guest.environ_base["HTTP_X_CSRF_TOKEN"] = login.json["csrf_token"]
    assert not index(guest)
    acl = f"/api/explorer/{shared}/access"
    rules = [dict(role_id=rid, permissions=["read", "download", "delete"])]
    data = dict(revision=1, inherit=True, rules=rules)
    assert drive.put(acl, json=data).status_code == 204
    assert drive.put(acl, json=data).status_code == 409
    assert guest.put(acl, json=data).status_code == 403
    assert set(index(guest)) == {shared, child, ident}
    assert index(guest)[shared]["parent_id"] is None
    assert guest.get(f"/api/explorer/{ident}/content").status_code == 403
    assert upload(guest, shared).status_code == 403
    nested = f"/api/explorer/{child}/access"
    assert drive.put(nested, json=dict(revision=1, inherit=False, rules=[])).status_code == 204
    assert set(index(guest)) == {shared}
    assert action(guest, shared, "delete").status_code == 404
    assert guest.get(f"/api/explorer/{ident}/content").status_code == 404
    rule = dict(user_id=uid, permissions=["read"])
    assert drive.put(nested, json=dict(revision=2, inherit=False, rules=[rule])).status_code == 204
    assert action(guest, child, "delete").status_code == 403
    assert drive.put(acl, json=dict(revision=2, inherit=True, rules=[])).status_code == 204
    assert set(index(guest)) == {child, ident}


def test_access_limits_and_revocation(drive):
    a = folder(drive, "A")
    b = folder(drive, "B")
    doc = upload(drive, a, "notes.txt").json["id"]
    with drive.application.app_context():
        role = Role(name="editor", permissions=[
            "users.read", "roles.read", "explorer.read", "explorer.move",
            "explorer.upload", "explorer.download", "explorer.manage_permissions",
        ])
        editor = User(username="manager", first_name="A", last_name="B", roles=[role],
                      email="manager@example.org", active=True, fs_uniquifier="manager",
                      password=hash_password("test-password-12345"))
        db.session.add(editor)
        db.session.commit()
        uid = editor.id
    member = drive.application.test_client()
    token = member.get("/api/auth/csrf").json["csrf_token"]
    login = member.post("/api/auth/login", json=dict(username="manager", password="test-password-12345"),
                        headers={"X-CSRF-Token": token})
    member.environ_base["HTTP_X_CSRF_TOKEN"] = login.json["csrf_token"]
    acl = f"/api/explorer/{a}/access"
    grant = dict(user_id=uid, permissions=["read", "download", "move", "upload", "manage_permissions"])
    data = dict(revision=1, inherit=True, rules=[grant])
    assert drive.put(acl, json=data).status_code == 204
    assert member.get(f"/api/explorer/{doc}/content").data == b"hello"
    assert action(member, doc, "move", destination=b).status_code == 404
    assert drive.put(f"/api/explorer/{b}/access", json=data).status_code == 204
    assert action(member, doc, "move", destination=b).status_code == 403
    assert member.put(acl, json=dict(data, revision=2, inherit=False)).status_code == 403
    more = dict(user_id=1, permissions=["read", "purge"])
    assert member.put(acl, json=dict(data, revision=2, rules=[grant, more])).status_code == 403
    assert drive.put(acl, json=dict(data, revision=2, rules=[])).status_code == 204
    assert member.get(f"/api/explorer/{doc}/content").status_code == 404
    assert drive.get("/api/audit-logs").json["items"][0]["record_name"] == "A"


def test_atomic_batch_and_format_limits(drive):
    a = folder(drive, "A")
    b = folder(drive, "B")
    assert drive.post("/api/explorer/actions", json=dict(
        ids=[a, b], action="move", destination=b)).status_code == 409
    assert index(drive)[a]["parent_id"] == "root"
    assert upload(drive, a, "bad.docx").status_code == 415
    assert upload(drive, a, "bad.txt", b"\x00").status_code == 415
    drive.application.config.update(EXPLORER_EXTENSIONS="csv", EXPLORER_MAX_UPLOAD_MB=1)
    assert upload(drive, a, "denied.txt").status_code == 415
    assert upload(drive, a, "too-big.csv", b"a" * (1024**2 + 1)).status_code == 413
    ident = upload(drive, a, "Grüße.csv").json["id"]
    response = drive.get(f"/api/explorer/{ident}/content?preview=true")
    assert response.mimetype == "text/plain"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Content-Disposition"].startswith("inline; filename*=UTF-8''Gr%")
