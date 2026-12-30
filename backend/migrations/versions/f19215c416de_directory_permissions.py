"""Enable church and scholarship recipient management for the protected role."""
import sqlalchemy as sa
from alembic import op

revision = "f19215c416de"
down_revision = "ed91572ac844"
branch_labels = None
depends_on = None

rights = {f"{kind}.{action}" for kind in ("churches", "scholarship_recipients")
          for action in ("read", "create", "update", "delete")}


def update_permissions(grant):
    role = sa.table("role", sa.column("id"), sa.column("permissions"), sa.column("is_system"))
    conn = op.get_bind()
    query = sa.select(role.c.id, role.c.permissions)
    if grant:
        query = query.where(role.c.is_system)
    for ident, permissions in conn.execute(query).all():
        before = set(filter(None, (permissions or "").split(",")))
        after = before | rights if grant else before - rights
        if before != after:
            conn.execute(role.update().where(role.c.id == ident).values(permissions=",".join(sorted(after))))


def upgrade():
    update_permissions(True)


def downgrade():
    update_permissions(False)
