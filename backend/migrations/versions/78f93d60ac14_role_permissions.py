"""Grant role management permissions to the existing system role."""
from alembic import op
import sqlalchemy as sa

revision = "78f93d60ac14"
down_revision = "301c389de115"

rights = ["users.assign_role", "roles.read", "roles.create", "roles.update",
          "roles.delete", "roles.manage_permissions"]


def update_admin(grant):
    role = sa.table("role", sa.column("name"), sa.column("permissions"))
    conn = op.get_bind()
    current = conn.scalar(sa.select(role.c.permissions).where(role.c.name == "admin"))
    values = [p for p in (current or "").split(",") if p and p not in rights]
    if grant:
        values.extend(rights)
    conn.execute(role.update().where(role.c.name == "admin").values(permissions=",".join(values)))


def upgrade():
    update_admin(True)


def downgrade():
    update_admin(False)
