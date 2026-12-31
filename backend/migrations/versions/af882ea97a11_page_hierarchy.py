"""Organize editorial pages independently of released content."""
import sqlalchemy as sa
from alembic import op

revision = "af882ea97a11"
down_revision = "ff03518e62da"
branch_labels = depends_on = None


def upgrade():
    with op.batch_alter_table("publication") as batch:
        batch.add_column(sa.Column("parent_id", sa.Integer()))
        batch.add_column(sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"))
        batch.create_foreign_key("fk_publication_parent", "publication", ["parent_id"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_publication_parent_id", ["parent_id"])
    conn = op.get_bind()
    issues = conn.execute(sa.text("SELECT publication_id, issue_number, release_year, supplement_page FROM revista")).all()
    for pid, path in conn.execute(sa.text("SELECT publication_id, identifier FROM page")).all():
        parents = {i.publication_id for i in issues if i.supplement_page == "/de/" + path or
                   (i.issue_number == 32 and i.release_year == 2026 and
                    path.startswith("revista/revista-ab-2020/revista-juni-2026/"))}
        if len(parents) == 1:
            conn.execute(sa.text("UPDATE publication SET parent_id=:parent WHERE id=:pid"),
                         dict(parent=parents.pop(), pid=pid))


def downgrade():
    with op.batch_alter_table("publication") as batch:
        batch.drop_index("ix_publication_parent_id")
        batch.drop_constraint("fk_publication_parent", type_="foreignkey")
        batch.drop_column("parent_id")
        batch.drop_column("sort_order")
