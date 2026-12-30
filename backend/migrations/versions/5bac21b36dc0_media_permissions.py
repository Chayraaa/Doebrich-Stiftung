"""Grant the admin role the media permissions."""
from alembic import op
import sqlalchemy as sa

revision = "5bac21b36dc0"
down_revision = "9139fabf3235"


def update_admin(grant):
    rights = ["media.create", "media.read", "media.update", "media.delete"]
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
