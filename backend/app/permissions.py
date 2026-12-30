from enum import StrEnum


class Permission(StrEnum):
    USERS_CREATE = "users.create"
    USERS_RESET_PASSWORD = "users.reset_password"
    USERS_ASSIGN_ROLE = "users.assign_role"
    ROLES_READ = "roles.read"
    ROLES_CREATE = "roles.create"
    ROLES_UPDATE = "roles.update"
    ROLES_DELETE = "roles.delete"
    ROLES_MANAGE_PERMISSIONS = "roles.manage_permissions"


ADMIN_PERMISSIONS = [permission.value for permission in Permission]
