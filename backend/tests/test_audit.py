from app.extensions import db
from app.models import Role
from .test_auth import admin, login


def test_audit_access(admin):
    assert admin.get("/api/audit-logs").status_code == 401
    admin.environ_base["HTTP_X_CSRF_TOKEN"] = login(admin).json["csrf_token"]
    role = admin.post("/api/roles", json={"name": "Editor"}).json
    result = admin.get("/api/audit-logs?search=admin&limit=1")
    assert result.cache_control.no_store
    entry, = result.json["items"]
    assert entry["action"] == f"role.created:{role['id']}"
    assert entry["actor"] == "admin"
    assert entry["actor_name"] == "Ada Beispiel"
    assert entry["role_name"] == "Editor"
    assert admin.get("/api/audit-logs?search=").json == admin.get("/api/audit-logs").json
    path = f"/api/roles/{role['id']}/permissions"
    rights = ["news.read", "news.create"]
    assert admin.patch(path, json=dict(grant=rights, revoke=[])).json["permissions"] == sorted(rights)
    assert admin.patch(path, json=dict(grant=["invalid"], revoke=rights)).status_code == 400
    assert admin.get(f"/api/roles/{role['id']}").json["permissions"] == sorted(rights)
    assert admin.patch(path, json=dict(grant=[], revoke=rights)).json["permissions"] == []
    assert admin.get("/api/audit-logs?limit=999").status_code == 400
    with admin.application.app_context():
        db.session.scalar(db.select(Role).filter_by(name="admin")).permissions = ["audit.read"]
        db.session.commit()
    hidden = admin.get("/api/audit-logs").json["items"][0]
    assert set(hidden) == {"id", "action", "created_at"}
    assert admin.get("/api/audit-logs?search=Beispiel").json["total"] == 0
    with admin.application.app_context():
        db.session.scalar(db.select(Role).filter_by(name="admin")).permissions = ["news.update"]
        db.session.commit()
    assert admin.get("/api/audit-logs").status_code == 403
    assert set(admin.get("/api/editor-options").json) == {"countries"}
