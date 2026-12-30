"""Track editorial changes and optional partner churches on profiles."""
from alembic import op
import sqlalchemy as sa

revision = "eba72e8dca93"
down_revision = "ca231c4bb226"
branch_labels = depends_on = None


def upgrade():
    if op.get_bind().dialect.name == "sqlite":
        # Inline references keep existing parent rows intact on SQLite.
        op.execute('ALTER TABLE publication ADD COLUMN editor_id INTEGER REFERENCES "user"(id) ON DELETE SET NULL')
        op.execute('ALTER TABLE scholarship_profile ADD COLUMN church_id INTEGER REFERENCES church(id)')
        return
    op.add_column("publication", sa.Column("editor_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="SET NULL")))
    op.add_column("scholarship_profile", sa.Column("church_id", sa.Integer(), sa.ForeignKey("church.id")))


def downgrade():
    op.drop_column("scholarship_profile", "church_id")
    op.drop_column("publication", "editor_id")
