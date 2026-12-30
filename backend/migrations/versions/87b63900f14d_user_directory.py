"""Grant the admin role the user directory permissions."""
from alembic import op
import sqlalchemy as sa

revision = "87b63900f14d"
down_revision = "78f93d60ac14"


def update_admin(grant):
    rights = ["users.read", "users.update", "users.delete"]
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
