from enum import StrEnum


class Permission(StrEnum):
    USERS_CREATE = "users.create"
    USERS_RESET_PASSWORD = "users.reset_password"


ADMIN_PERMISSIONS = [Permission.USERS_CREATE.value, Permission.USERS_RESET_PASSWORD.value]
