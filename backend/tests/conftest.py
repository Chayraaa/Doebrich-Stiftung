import pytest

from app import create_app
from app.config import Config


@pytest.fixture(autouse=True)
def test_secrets(monkeypatch):
    for key in ("MIN_LENGTH", "MAX_LENGTH", "REQUIRE_UPPERCASE", "REQUIRE_LOWERCASE",
                "REQUIRE_DIGIT", "REQUIRE_SPECIAL"):
        monkeypatch.delenv("PASSWORD_" + key, raising=False)
    monkeypatch.setattr(Config, "SECRET_KEY", "isolated-test-key")
    monkeypatch.setattr(Config, "SECURITY_PASSWORD_SALT", "isolated-test-salt")


@pytest.fixture
def client():
    app = create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": "sqlite://"})
    return app.test_client()
