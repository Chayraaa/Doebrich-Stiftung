"""Multiple Revista supplements and explicit public media references."""
import sqlalchemy as sa
from alembic import op

revision = "ca231c4bb226"
down_revision = "b801aabbf421"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("website_media",
                    sa.Column("section", sa.String(32), primary_key=True),
                    sa.Column("media_id", sa.Integer, sa.ForeignKey("media.id"), primary_key=True))
    op.add_column("site_settings", sa.Column("supplements", sa.JSON, nullable=True))
    table = sa.table("site_settings", sa.column("issue"), sa.column("supplement_path"),
                     sa.column("supplements", sa.JSON))
    conn = op.get_bind()
    for issue, path in conn.execute(sa.select(table.c.issue, table.c.supplement_path)):
        entries = [dict(issue=int(issue), path=path)] if issue and path else []
        conn.execute(table.update().values(supplements=entries))
    with op.batch_alter_table("site_settings") as batch:
        batch.alter_column("supplements", existing_type=sa.JSON(), nullable=False)
        batch.drop_column("issue")
        batch.drop_column("supplement_path")
    op.execute("""UPDATE donations SET wecanhelp_url=replace(wecanhelp_url, '/donation_frame.php?', '/donation.php?'),
                version=version+1 WHERE wecanhelp_url LIKE '%/donation_frame.php?%'""")


def downgrade():
    conn = op.get_bind()
    table = sa.table("site_settings", sa.column("supplements", sa.JSON))
    entries = conn.scalar(sa.select(table.c.supplements)) or []
    if len(entries) > 1 or conn.scalar(sa.text("SELECT count(*) FROM website_media")):
        raise RuntimeError("Detach website media and reduce supplements to one before downgrading.")
    op.add_column("site_settings", sa.Column("issue", sa.String(160), nullable=False, server_default=""))
    op.add_column("site_settings", sa.Column("supplement_path", sa.String(2000), nullable=False, server_default=""))
    if entries:
        conn.execute(sa.text("UPDATE site_settings SET issue=:issue, supplement_path=:path"),
                     dict(issue=str(entries[0]["issue"]), path=entries[0]["path"]))
    op.drop_column("site_settings", "supplements")
    op.drop_table("website_media")
