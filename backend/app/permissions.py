from enum import StrEnum


class Permission(StrEnum):
    DONATIONS_READ = "donations.read"
    DONATIONS_UPDATE = "donations.update"
    FUNDING_READ = "funding.read"
    FUNDING_UPDATE = "funding.update"
    SITE_SETTINGS_READ = "site_settings.read"
    SITE_SETTINGS_UPDATE = "site_settings.update"
    FOUNDATION_READ = "foundation.read"
    FOUNDATION_UPDATE = "foundation.update"
    MANDATES_READ = "mandates.read"
    MANDATES_CREATE = "mandates.create"
    MANDATES_UPDATE = "mandates.update"
    MANDATES_DELETE = "mandates.delete"
    TRANSPARENCY_READ = "transparency.read"
    TRANSPARENCY_CREATE = "transparency.create"
    TRANSPARENCY_UPDATE = "transparency.update"
    TRANSPARENCY_DELETE = "transparency.delete"
    TRANSPARENCY_PUBLISH = "transparency.publish"
    CHURCHES_READ = "churches.read"
    CHURCHES_CREATE = "churches.create"
    CHURCHES_UPDATE = "churches.update"
    CHURCHES_DELETE = "churches.delete"
    SCHOLARSHIP_RECIPIENTS_READ = "scholarship_recipients.read"
    SCHOLARSHIP_RECIPIENTS_CREATE = "scholarship_recipients.create"
    SCHOLARSHIP_RECIPIENTS_UPDATE = "scholarship_recipients.update"
    SCHOLARSHIP_RECIPIENTS_DELETE = "scholarship_recipients.delete"
    COUNTRIES_READ = "countries.read"
    COUNTRIES_CREATE = "countries.create"
    COUNTRIES_UPDATE = "countries.update"
    COUNTRIES_DELETE = "countries.delete"
    LANGUAGES_READ = "languages.read"
    LANGUAGES_CREATE = "languages.create"
    LANGUAGES_UPDATE = "languages.update"
    LANGUAGES_DELETE = "languages.delete"
    AUDIT_READ = "audit.read"
    MEDIA_CREATE = "media.create"
    MEDIA_READ = "media.read"
    MEDIA_UPDATE = "media.update"
    MEDIA_DELETE = "media.delete"
    EXPLORER_READ = "explorer.read"
    EXPLORER_DOWNLOAD = "explorer.download"
    EXPLORER_UPLOAD = "explorer.upload"
    EXPLORER_CREATE_FOLDER = "explorer.create_folder"
    EXPLORER_RENAME = "explorer.rename"
    EXPLORER_MOVE = "explorer.move"
    EXPLORER_COPY = "explorer.copy"
    EXPLORER_OVERWRITE = "explorer.overwrite"
    EXPLORER_DELETE = "explorer.delete"
    EXPLORER_RESTORE = "explorer.restore"
    EXPLORER_PURGE = "explorer.purge"
    EXPLORER_MANAGE_PERMISSIONS = "explorer.manage_permissions"
    EXPLORER_FULL_ACCESS = "explorer.full_access"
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


PUBLICATION_TYPES = [
    "news", "foundation_news", "travel_report", "yearly_report", "event",
    "revista", "page", "church_information", "scholarship_profile",
]
EDITORIAL_PERMISSIONS = [
    f"{kind}.{action}" for kind in PUBLICATION_TYPES
    for action in ("create", "read", "update", "delete", "publish")
]
ADMIN_PERMISSIONS = [permission.value for permission in Permission] + EDITORIAL_PERMISSIONS
PERMISSION_CATALOG = frozenset(ADMIN_PERMISSIONS)

USER_LIST_PERMISSIONS = (
    Permission.USERS_READ, Permission.USERS_UPDATE, Permission.USERS_DELETE,
    Permission.USERS_ASSIGN_ROLE, Permission.USERS_RESET_PASSWORD,
)


# Suggested prerequisites for complete workflows in the admin UI.
DEPENDENCIES = {
    **{p.value: [p.split(".")[0] + ".read"] for p in Permission
       if p.startswith(("donations.", "funding.", "site_settings.", "foundation.", "mandates.", "transparency.")) and not p.endswith(".read")},
    **{p.value: ["explorer.read"] for p in Permission
       if p.startswith("explorer.") and p != Permission.EXPLORER_READ},
    "explorer.copy": ["explorer.read", "explorer.download", "explorer.upload"],
    "explorer.manage_permissions": ["explorer.read", "users.read", "roles.read"],
    "explorer.full_access": ["explorer.read", "users.read", "roles.read"],
    **{f"{kind}.{action}": [f"{kind}.read"] for kind in ("countries", "languages")
       for action in ("create", "update", "delete")},
    **{f"{kind}.{action}": [f"{kind}.read", "countries.read"]
       for kind in ("churches", "scholarship_recipients") for action in ("create", "update")},
    **{f"{kind}.delete": [f"{kind}.read"] for kind in ("churches", "scholarship_recipients")},
    "audit.read": ["users.read", "roles.read"],
    "users.assign_role": ["users.read", "roles.read"],
    **{f"users.{a}": ["users.read"] for a in ("update", "delete", "reset_password")},
    **{f"roles.{a}": ["roles.read"] for a in ("create", "update", "delete", "manage_permissions")},
    **{f"media.{a}": ["media.read"] for a in ("create", "update", "delete")},
}
for kind in PUBLICATION_TYPES:
    DEPENDENCIES[f"{kind}.delete"] = [f"{kind}.read"]
    DEPENDENCIES[f"{kind}.publish"] = [f"{kind}.read", "media.read"]
    for action in ("create", "update"):
        DEPENDENCIES[f"{kind}.{action}"] = [f"{kind}.read", "media.read", "media.create"]


def missing_permissions(values):
    """List the prerequisites absent from a role's permission set."""
    return sorted({p for value in values for p in DEPENDENCIES.get(value, [])}.difference(values))
