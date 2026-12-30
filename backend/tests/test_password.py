import pytest

from app.services.password import PasswordPolicy
from .test_auth import admin, login
from .test_users import send


def test_policy_change(admin, monkeypatch):
    monkeypatch.setenv("PASSWORD_MIN_LENGTH", "30")
    monkeypatch.setenv("PASSWORD_MAX_LENGTH", "32")
    for kind in ("UPPERCASE", "LOWERCASE", "DIGIT", "SPECIAL"):
        monkeypatch.setenv("PASSWORD_REQUIRE_" + kind, "true")
    policy = PasswordPolicy.from_env()
    admin.application.config["PASSWORD_POLICY"] = policy
    result = login(admin)
    assert result.json["user"]["password_policy"]["min_length"] == 30
    created = send(admin, data={"username": "demo", "email": "demo@example.org",
                                "first_name": "Demo", "last_name": "Test"})
    assert policy.accepts(created.json["initial_password"])
    data = {"current_password": "test-password-12345", "new_password": "x" * 30}
    assert send(admin, "/me/password", data, "PATCH").status_code == 400
    data["new_password"] = "A1!" + "x" * 27
    assert send(admin, "/me/password", data, "PATCH").status_code == 204
    assert login(admin, data["new_password"]).status_code == 200


def test_character_rules_and_length():
    policy = PasswordPolicy(15, 20, True, True, True, True)
    for value in ("A1!a", "a1!", "A1!", "Aa!", "Aa1 "):
        assert not policy.accepts(value.ljust(15) if value != "A1!a" else value)
    assert policy.accepts("Aa1!" + " " * 16)
    assert not policy.accepts("Aa1!" + " " * 17)
    with pytest.raises(ValueError):
        PasswordPolicy(21, 20, False, False, False, False)
