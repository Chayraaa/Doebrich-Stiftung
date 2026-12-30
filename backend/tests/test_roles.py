from .test_auth import admin, login
from .test_users import account, send, sign_in


def call(client, method, path, body=None):
    csrf = client.get("/api/auth/csrf").json["csrf_token"]
    return client.open("/api/" + path, method=method, json=body,
                       headers={"X-CSRF-Token": csrf})


def test_roles(admin):
    login(admin)
    assert "users.assign_role" in admin.get("/api/permissions").json["permissions"]
    system = admin.get("/api/roles").json["roles"][0]["id"]
    assert call(admin, "DELETE", f"roles/{system}").status_code == 403
    assert call(admin, "POST", "roles", {"name": "admin"}).status_code == 400
    assert call(admin, "POST", "roles", {"name": "x", "permissions": ["users.create"]}).status_code == 400
    response = call(admin, "POST", "roles", {"name": "team"})
    assert response.status_code == 201
    role = f"roles/{response.json['id']}"
    assert call(admin, "POST", "roles", {"name": "team"}).status_code == 409
    assert call(admin, "PATCH", role, {"description": "Team", "name": "team2"}).json["name"] == "team2"
    assert call(admin, "PATCH", role, {"permissions": []}).status_code == 400
    assert call(admin, "PUT", role + "/permissions/no.such").status_code == 400
    assert call(admin, "PUT", "users/1/" + role).status_code == 403
    assert call(admin, "PUT", "users/999/" + role).status_code == 404
    assert call(admin, "DELETE", role).status_code == 204
    assert admin.get("/api/" + role).status_code == 404


def test_delegation(admin):
    login(admin)
    result = send(admin, data=account).json
    uid = result["id"]
    member = admin.application.test_client()
    sign_in(member, result["initial_password"])
    password = "new password for the team"
    assert send(member, "/me/password", dict(current_password=result["initial_password"],
                                           new_password=password), "PATCH").status_code == 204
    sign_in(member, password)
    role = "roles/" + str(call(admin, "POST", "roles", {"name": "team"}).json["id"])
    path = f"users/{uid}/" + role
    assert call(admin, "PUT", f"users/{uid}/roles/1").status_code == 403
    assert call(member, "PUT", path).status_code == 403
    assert member.get("/api/role-assignments").status_code == 403
    for _ in range(2):
        assert call(admin, "PUT", path).status_code == 204
    assert call(admin, "DELETE", role).status_code == 409
    overview = admin.get("/api/role-assignments")
    assert overview.cache_control.no_store
    assert overview.json["users"][0]["protected"]
    assert overview.json["users"][1]["role_ids"] == [int(role.split("/")[1])]
    assert member.get("/api/roles").status_code == 403
    for permission in ("roles.read", "roles.manage_permissions", "users.assign_role"):
        assert call(admin, "PUT", role + "/permissions/" + permission).status_code == 204
    assert member.get("/api/roles").status_code == 200
    assert call(member, "PUT", role + "/permissions/users.create").status_code == 403
    assert call(member, "DELETE", path).status_code == 403
    assert call(admin, "DELETE", role + "/permissions/roles.read").status_code == 204
    assert member.get("/api/roles").status_code == 403
    assert member.get("/api/role-assignments").status_code == 200
    for _ in range(2):
        assert call(admin, "DELETE", path).status_code == 204
    assert member.get("/api/role-assignments").status_code == 403
    assert call(admin, "DELETE", role).status_code == 204


def test_bootstrap_rename(admin, monkeypatch):
    login(admin)
    runner = admin.application.test_cli_runner()
    monkeypatch.setenv("ADMIN_ROLE_NAME", "Leitung")
    assert runner.invoke(args=["admin", "bootstrap"]).exit_code == 0
    role = admin.get("/api/roles").json["roles"][0]
    assert role["is_system"] and role["name"] == "Leitung"
    assert call(admin, "DELETE", f"roles/{role['id']}").status_code == 403
    assert call(admin, "POST", "roles", {"name": "team"}).status_code == 201
    monkeypatch.setenv("ADMIN_ROLE_NAME", "Team")
    assert runner.invoke(args=["admin", "bootstrap"]).exit_code != 0


def test_prerequisites_and_grouped_changes(admin):
    login(admin)
    uid = send(admin, data=account).json["id"]
    rid = call(admin, "POST", "roles", {"name": "team"}).json["id"]
    assert call(admin, "PUT", f"roles/{rid}/permissions/audit.read").status_code == 204
    path = f"users/{uid}/roles/{rid}"
    assert call(admin, "PUT", path, {"grant": []}).status_code == 409
    assert call(admin, "PUT", path, {"grant": ["roles.read", "users.read"]}).status_code == 204
    log = admin.get("/api/audit-logs?grouped=true&offset=1&limit=1").json
    assert len(log["items"][0]["changes"]) == 3
    assert admin.get("/api/audit-logs").json["total"] == log["total"] + 2
