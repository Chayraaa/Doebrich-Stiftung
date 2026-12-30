"""Keep the bootstrap role protected across renames."""
from alembic import op
import sqlalchemy as sa

revision = "d26a1c570ff2"
down_revision = "ca125be301fa"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("role", sa.Column("is_system", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute("UPDATE role SET is_system=true WHERE name='admin'")
    op.create_index("uq_system_role", "role", ["is_system"], unique=True,
                    postgresql_where=sa.text("is_system"), sqlite_where=sa.text("is_system"))


def downgrade():
    op.execute("UPDATE role SET name='admin' WHERE is_system")
    op.drop_index("uq_system_role", table_name="role")
    op.drop_column("role", "is_system")
