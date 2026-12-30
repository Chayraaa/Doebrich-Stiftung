from flask_security import hash_password, verify_password

from app.extensions import db
from app.security import public, requires


def test_routes_and_csrf(client):
    app = client.application

    @app.post("/submit")
    @public
    def submit():
        return "ok"

    response = client.post("/submit", json={})
    assert client.post("/api/auth/login", json={}).status_code == 400
    assert client.get("/register").status_code == 404
    assert response.status_code == 400
    assert response.json == {"error": "CSRF validation failed"}


def test_password_hash(client):
    with client.application.app_context():
        hashed = hash_password("test-password")
        assert hashed.startswith("$argon2id$")
        assert verify_password("test-password", hashed)


def test_access_policy(client):
    app = client.application

    @app.get("/unclassified")
    def unclassified():
        return "ok"

    @app.get("/protected")
    @requires("test.read")
    def protected():
        return "ok"

    assert client.get("/protected").status_code == 401
    with app.app_context():
        db.create_all()
        store = app.extensions["security"].datastore
        user = store.create_user(email="test@example.org", first_name="Test", last_name="User")
        db.session.commit()
        uid = user.get_id()

    from app.services.session import start
    with app.test_request_context():
        start(store.find_user(fs_uniquifier=uid))
        from flask import session
        state = dict(session)
    with client.session_transaction() as cookie:
        cookie.update(state)
    assert client.get("/protected").status_code == 403
    with app.app_context():
        role = store.create_role(name="reader", permissions=["test.read"])
        store.add_role_to_user(store.find_user(fs_uniquifier=uid), role)
        db.session.commit()
    assert client.get("/protected").status_code == 200
    assert client.get("/unclassified").status_code == 403
    with app.app_context():
        store.deactivate_user(store.find_user(fs_uniquifier=uid))
        db.session.commit()
    assert client.get("/protected").status_code == 401
