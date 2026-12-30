import os
import secrets
import string
import unicodedata
from dataclasses import dataclass


def flag(key):
    """Read a boolean environment variable, defaulting to False if unset.

    Raise ValueError for values other than true or false.
    """
    value = os.getenv(key, "false").strip().lower()
    if value not in {"true", "false"}:
        raise ValueError(f"{key} must be true or false")
    return value == "true"


@dataclass(frozen=True)
class PasswordPolicy:
    """Define length and character requirements for new passwords."""

    min_length: int
    max_length: int
    require_uppercase: bool
    require_lowercase: bool
    require_digit: bool
    require_special: bool

    @classmethod
    def from_env(cls):
        """Build a password policy from the PASSWORD_* environment variables."""
        return cls(
            int(os.getenv("PASSWORD_MIN_LENGTH", "15")),
            int(os.getenv("PASSWORD_MAX_LENGTH", "256")),
            flag("PASSWORD_REQUIRE_UPPERCASE"),
            flag("PASSWORD_REQUIRE_LOWERCASE"),
            flag("PASSWORD_REQUIRE_DIGIT"),
            flag("PASSWORD_REQUIRE_SPECIAL"),
        )

    def __post_init__(self):
        """Raise ValueError if the password length limits are invalid or inconsistent."""
        if not 1 <= self.min_length <= self.max_length <= 1024 or self.max_length < 15:
            raise ValueError("Check PASSWORD_MIN_LENGTH and PASSWORD_MAX_LENGTH (maximum must be 15–1024)")

    def accepts(self, value):
        """Return True if the password meets all policy requirements."""
        return (
            self.min_length <= len(value) <= self.max_length
            and (not self.require_uppercase or any(map(str.isupper, value)))
            and (not self.require_lowercase or any(map(str.islower, value)))
            and (not self.require_digit or any(map(str.isdecimal, value)))
            and (not self.require_special or any(unicodedata.category(c)[0] in "PS" for c in value))
        )

    def generate(self):
        """Generate a random initial password that meets the policy requirements."""
        length = min(self.max_length, max(24, self.min_length))
        alphabet = string.ascii_letters + string.digits + "-_!@#%+"
        while True:
            value = "".join(secrets.choice(alphabet) for _ in range(length))
            if self.accepts(value):
                return value
