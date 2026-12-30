from datetime import datetime, timedelta, timezone

from app.extensions import db
from app.models import AuditLog, Role, User
from .test_auth import admin, login


def send(client, path="", data=None, method="POST"):
    token = client.get("/api/auth/csrf").json["csrf_token"]
    return client.open("/api/users" + path, method=method, json=data,
                       headers={"X-CSRF-Token": token})


def sign_in(client, password):
    token = client.get("/api/auth/csrf").json["csrf_token"]
    return client.post("/api/auth/login", json=dict(username="anna", password=password),
                       headers={"X-CSRF-Token": token})


account = dict(username="anna", email="anna@example.org", first_name="Anna María", last_name="Müller")


def test_manage_profile(admin):
    login(admin)
    created = send(admin, data=account).json
    path = f"/{created['id']}"
    assert admin.get("/api/users" + path).json == dict(account, id=created["id"], identity_locked=False)
    for fields in ({}, {"first_name": " "}, {"email": "invalid"}, {"username": "bad name"},
                   {"roles": ["admin"]}, {"active": False}, {"password": "forbidden"}):
        assert send(admin, path, fields, "PATCH").status_code == 400
    for fields in ({"email": "ADMIN@example.org"}, {"username": "admin"}):
        assert send(admin, path, fields, "PATCH").status_code == 409
    updated = send(admin, path, dict(first_name=" Anne ", last_name="Test", email="NEW@example.org",
                                     username="anne"), "PATCH")
    assert updated.json == dict(id=created["id"], first_name="Anne", last_name="Test",
                                username="anne", email="new@example.org", identity_locked=False)
    assert send(admin, "/1", {"username": "different"}, "PATCH").status_code == 403
    assert send(admin, "/1", {"first_name": "Ada B."}, "PATCH").status_code == 200
    assert send(admin, "/1", method="DELETE").status_code == 403


def test_delete_preserves_audit_and_revokes_access(admin):
    login(admin)
    created = send(admin, data=account).json
    path = f"/{created['id']}"
    member = admin.application.test_client()
    assert sign_in(member, created["initial_password"]).status_code == 200
    assert send(admin, path, method="DELETE").status_code == 204
    assert member.get("/api/auth/me").status_code == 401
    assert admin.get("/api/users" + path).status_code == 404
    assert send(admin, path, {"first_name": "Test"}, "PATCH").status_code == 404
    assert send(admin, path + "/reset-password").status_code == 404
    assert send(admin, path, method="DELETE").status_code == 404
    for endpoint in ("users", "role-assignments"):
        assert all(u["id"] != created["id"] for u in admin.get("/api/" + endpoint).json["users"])
    events = admin.get("/api/audit-logs").json["items"]
    assert any(e["action"] == "user.deleted" and e["target"] == "[deleted]" for e in events)
    assert account["email"] not in str(events)
    assert send(admin, data=account).status_code == 201


def test_account_names(admin):
    login(admin)
    for field in ("first_name", "last_name"):
        missing = account.copy()
        del missing[field]
        assert send(admin, data=missing).status_code == 400
        assert send(admin, data={**account, field: "   "}).status_code == 400
    result = send(admin, data={**account, "first_name": "  Anna María "}).json
    member = admin.application.test_client()
    profile = sign_in(member, result["initial_password"]).json["user"]
    assigned = admin.get("/api/role-assignments").json["users"]
    entry = next(row for row in assigned if row["id"] == result["id"])
    for row in (result, profile, entry, member.get("/api/auth/me").json):
        assert (row["first_name"], row["last_name"]) == ("Anna María", "Müller")


def test_directory_access(admin):
    assert admin.get("/api/users").status_code == 401
    login(admin)
    created = send(admin, data=account).json
    member = admin.application.test_client()
    sign_in(member, created["initial_password"])
    assert member.get("/api/users").status_code == 403
    password = "new password for anna"
    assert send(member, "/me/password", dict(current_password=created["initial_password"],
                                           new_password=password), "PATCH").status_code == 204
    sign_in(member, password)
    with admin.application.app_context():
        user = db.session.get(User, created["id"])
        user.roles.append(Role(name="directory"))
        db.session.commit()
    for permission in ("users.read", "users.update", "users.delete", "users.assign_role",
                       "users.reset_password", "users.create", "roles.read"):
        with admin.application.app_context():
            role = db.session.scalar(db.select(Role).where(Role.name == "directory"))
            role.permissions = [permission]
            db.session.commit()
        allowed = permission not in ("users.create", "roles.read")
        assert member.get("/api/auth/me").json["can_list_users"] == allowed
        response = member.get("/api/users")
        assert response.status_code == (200 if allowed else 403)
        path = f"/{created['id']}"
        detail = member.get("/api/users" + path)
        assert detail.status_code == (200 if permission == "users.read" else 403)
        patch = send(member, path, {"first_name": account["first_name"]}, "PATCH")
        assert patch.status_code == (200 if permission == "users.update" else 403)
        assert send(member, "/1", {"first_name": "Changed"}, "PATCH").status_code == 403
        assert send(member, path, method="DELETE").status_code == 403
        assert send(member, "/1", method="DELETE").status_code == 403
        missing = send(member, "/9999", method="DELETE")
        assert missing.status_code == (404 if permission == "users.delete" else 403)
        if allowed:
            assert response.cache_control.no_store
            assert response.json["users"] == [
                dict(id=1, username="admin", email="admin@example.org", first_name="Ada", last_name="Beispiel"),
                dict(id=created["id"], **account),
            ]


def test_lifecycle(admin):
    admin.application.config["INITIAL_PASSWORD_TTL_HOURS"] = 12
    assert login(admin).status_code == 200
    assert send(admin, data={**account, "roles": ["admin"]}).status_code == 400
    result = send(admin, data=account)
    assert result.status_code == 201
    assert result.json["initial_password_ttl_hours"] == 12
    assert result.cache_control.no_store and result.json["roles"] == []
    assert send(admin, data=account).status_code == 409
    password = result.json["initial_password"]
    client = admin.application.test_client()
    other = admin.application.test_client()
    assert sign_in(client, password).json["user"]["must_change_password"]
    assert sign_in(other, password).status_code == 200
    assert send(client, data=account).status_code == 403
    new = "a new long password"
    def change(old, value):
        return send(client, "/me/password", dict(current_password=old, new_password=value), "PATCH")
    assert change("wrong", new).status_code == 403
    assert change(password, password).status_code == 400
    assert change(password, "short").status_code == 400
    assert change(password, new).status_code == 204
    for browser in (client, other):
        assert browser.get("/api/auth/me").status_code == 401
    assert not sign_in(client, new).json["user"]["must_change_password"]
    assert send(client, data=account).status_code == 403
    assert send(admin, "/1/reset-password").status_code == 403
    reset = send(admin, f"/{result.json['id']}/reset-password")
    assert reset.status_code == 200
    assert reset.json["initial_password_ttl_hours"] == 12
    assert reset.cache_control.no_store
    assert client.get("/api/auth/me").status_code == 401
    assert sign_in(client, new).status_code == 401
    assert sign_in(client, reset.json["initial_password"]).status_code == 200
    with admin.application.app_context():
        assert list(db.session.scalars(db.select(AuditLog.action).order_by(AuditLog.id))) == [
            "user.created", "user.password_changed", "user.password_reset"]


def test_expired_password(admin):
    admin.application.config["INITIAL_PASSWORD_TTL_HOURS"] = 1
    login(admin)
    result = send(admin, data=account)
    with admin.application.app_context():
        user = db.session.get(User, result.json["id"])
        user.password_changed_at = datetime.now(timezone.utc) - timedelta(hours=2)
        db.session.commit()
    assert sign_in(admin.application.test_client(), result.json["initial_password"]).status_code == 401
