"""Add first and last names without changing existing accounts."""
from alembic import op
import sqlalchemy as sa

revision = "1fcb4a831eb2"
down_revision = "5bac21b36dc0"


def upgrade():
    op.add_column("user", sa.Column("first_name", sa.String(255)))
    op.add_column("user", sa.Column("last_name", sa.String(255)))


def downgrade():
    op.drop_column("user", "last_name")
    op.drop_column("user", "first_name")
