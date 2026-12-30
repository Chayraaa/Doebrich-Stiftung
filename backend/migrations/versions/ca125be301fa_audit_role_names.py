"""Keep the role label available after renames or deletion."""
from alembic import op
import sqlalchemy as sa

revision = "ca125be301fa"
down_revision = "baac9082d132"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("audit_logs", sa.Column("role_name", sa.String(255), nullable=True))
    conn = op.get_bind()
    roles = sa.table("role", sa.column("id"), sa.column("name"))
    logs = sa.table("audit_logs", sa.column("id"), sa.column("action"), sa.column("role_name"))
    names = {str(key): name for key, name in conn.execute(sa.select(roles.c.id, roles.c.name))}
    for key, action in conn.execute(sa.select(logs.c.id, logs.c.action)):
        parts = action.split(":")
        if len(parts) > 1 and parts[1] in names:
            conn.execute(logs.update().where(logs.c.id == key).values(role_name=names[parts[1]]))


def downgrade():
    with op.batch_alter_table("audit_logs") as batch:
        batch.drop_column("role_name")
