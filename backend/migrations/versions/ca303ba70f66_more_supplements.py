"""Allow additional named links for a Revista issue."""
import sqlalchemy as sa
from alembic import op

revision = "ca303ba70f66"
down_revision = "af882ea97a11"
branch_labels = depends_on = None


def upgrade():
    op.add_column("revista", sa.Column("supplement_links", sa.JSON()))


def downgrade():
    op.drop_column("revista", "supplement_links")
