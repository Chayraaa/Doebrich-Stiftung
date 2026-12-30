from datetime import datetime, timedelta, timezone

import pytest

from app.extensions import db
from app.models import User, UserSession


@pytest.fixture
def admin(client, monkeypatch):
    app = client.application
    with app.app_context():
        db.create_all()
    monkeypatch.setenv("ADMIN_ROLE_NAME", "admin")
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    monkeypatch.setenv("ADMIN_FIRST_NAME", "Ada")
    monkeypatch.setenv("ADMIN_LAST_NAME", "Beispiel")
    monkeypatch.setenv("ADMIN_EMAIL", "admin@example.org")
    monkeypatch.setenv("ADMIN_PASSWORD", "test-password-12345")
    runner = app.test_cli_runner()
    assert runner.invoke(args=["admin", "bootstrap"]).exit_code == 0
    monkeypatch.delenv("ADMIN_PASSWORD")
    monkeypatch.setenv("ADMIN_FIRST_NAME", "Changed")
    monkeypatch.setenv("ADMIN_LAST_NAME", "Changed")
    assert runner.invoke(args=["admin", "bootstrap"]).exit_code == 0
    return client


def test_admin_names_only_set_on_creation(admin):
    profile = login(admin).json["user"]
    assert (profile["first_name"], profile["last_name"]) == ("Ada", "Beispiel")


def login(client, password="test-password-12345"):
    token = client.get("/api/auth/csrf").json["csrf_token"]
    return client.post("/api/auth/login", json={"username": "admin", "password": password},
                       headers={"X-CSRF-Token": token})


def test_logout_revokes_cookie(admin):
    assert admin.get("/api/auth/me").status_code == 401
    result = login(admin)
    assert result.status_code == 200, result.json
    assert admin.get("/api/auth/me").json["roles"] == ["admin"]
    cookie = admin.get_cookie("session").value
    assert admin.post("/api/auth/logout").status_code == 400
    response = admin.post("/api/auth/logout", headers={"X-CSRF-Token": result.json["csrf_token"]})
    assert response.status_code == 204
    admin.set_cookie("session", cookie)
    assert admin.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize("column", ["last_activity", "expires_at"])
def test_expiry(admin, column):
    assert login(admin).status_code == 200
    with admin.application.app_context():
        row = db.session.scalar(db.select(UserSession))
        setattr(row, column, datetime.now(timezone.utc) - timedelta(hours=1))
        db.session.commit()
    assert admin.get("/api/auth/me").status_code == 401


def test_limit(admin):
    for _ in range(5):
        assert login(admin, "wrong").status_code == 401
    assert login(admin).status_code == 429


def test_disabled_admin(admin):
    with admin.application.app_context():
        db.session.scalar(db.select(User)).active = False
        db.session.commit()
    assert admin.application.test_cli_runner().invoke(args=["admin", "bootstrap"]).exit_code == 0
    assert login(admin).status_code == 401
