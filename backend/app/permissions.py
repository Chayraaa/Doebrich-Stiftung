from enum import StrEnum


class Permission(StrEnum):
    MEDIA_CREATE = "media.create"
    MEDIA_READ = "media.read"
    MEDIA_UPDATE = "media.update"
    MEDIA_DELETE = "media.delete"
    USERS_READ = "users.read"
    USERS_UPDATE = "users.update"
    USERS_DELETE = "users.delete"
    USERS_CREATE = "users.create"
    USERS_RESET_PASSWORD = "users.reset_password"
    USERS_ASSIGN_ROLE = "users.assign_role"
    ROLES_READ = "roles.read"
    ROLES_CREATE = "roles.create"
    ROLES_UPDATE = "roles.update"
    ROLES_DELETE = "roles.delete"
    ROLES_MANAGE_PERMISSIONS = "roles.manage_permissions"


ADMIN_PERMISSIONS = [permission.value for permission in Permission]

USER_LIST_PERMISSIONS = (
    Permission.USERS_READ, Permission.USERS_UPDATE, Permission.USERS_DELETE,
    Permission.USERS_ASSIGN_ROLE, Permission.USERS_RESET_PASSWORD,
)
