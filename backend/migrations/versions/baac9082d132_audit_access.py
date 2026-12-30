"""Grant audit access to existing administrators."""

import sqlalchemy as sa
from alembic import op

revision = "baac9082d132"
down_revision = "d9d40b437314"
branch_labels = None
depends_on = None


def update_admin(grant):
    role = sa.table("role", sa.column("name"), sa.column("permissions"))
    conn = op.get_bind()
    admin = role.c.name == "admin"
    current = conn.scalar(sa.select(role.c.permissions).where(admin))
    values = [p for p in (current or "").split(",") if p and p != "audit.read"]
    if grant:
        values.append("audit.read")
    conn.execute(role.update().where(admin).values(permissions=",".join(values)))


def upgrade():
    update_admin(True)


def downgrade():
    update_admin(False)
