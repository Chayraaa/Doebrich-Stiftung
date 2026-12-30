"""Backfill missing names before making both columns mandatory."""
from alembic import op
import sqlalchemy as sa

revision = "df085960b43c"
down_revision = "1fcb4a831eb2"


def upgrade():
    users = sa.table("user", sa.column("first_name"), sa.column("last_name"))
    for column in users.c:
        missing = column.is_(None) | (sa.func.trim(column) == "")
        op.execute(users.update().where(missing).values({column: "-"}))
    set_nullable(False)


def downgrade():
    set_nullable(True)


def set_nullable(nullable):
    with op.batch_alter_table("user") as batch:
        for name in ("first_name", "last_name"):
            batch.alter_column(name, existing_type=sa.String(255), nullable=nullable)
