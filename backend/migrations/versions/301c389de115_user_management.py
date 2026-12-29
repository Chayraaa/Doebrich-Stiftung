"""Initial credentials, audit history and admin permissions."""
from alembic import op
import sqlalchemy as sa

revision = "301c389de115"
down_revision = "08b84bdc7999"

rights = ["users.create", "users.reset_password"]


def update_admin(grant):
    role = sa.table("role", sa.column("name"), sa.column("permissions"))
    conn = op.get_bind()
    query = sa.select(role.c.permissions).where(role.c.name == "admin")
    current = (conn.scalar(query) or "").split(",")
    values = [p for p in current if p and p not in rights]
    if grant:
        values.extend(rights)
    conn.execute(role.update().where(role.c.name == "admin").values(permissions=",".join(values)))


def upgrade():
    op.add_column("user", sa.Column("must_change_password", sa.Boolean(),
                                    nullable=False, server_default=sa.false()))
    op.add_column("user", sa.Column("password_changed_at", sa.DateTime(timezone=True)))
    op.create_table("audit_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("actor_user_id", sa.Integer(), sa.ForeignKey("user.id"), nullable=False),
        sa.Column("target_user_id", sa.Integer(), sa.ForeignKey("user.id"), nullable=False),
        sa.Column("action", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    update_admin(True)


def downgrade():
    update_admin(False)
    op.drop_table("audit_logs")
    op.drop_column("user", "password_changed_at")
    op.drop_column("user", "must_change_password")
