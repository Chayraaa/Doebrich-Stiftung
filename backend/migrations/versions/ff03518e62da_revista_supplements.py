"""Move site-wide supplements to the corresponding Revista and its live translations."""
import sqlalchemy as sa
from alembic import op

revision = "ff03518e62da"
down_revision = "eba72e8dca93"
branch_labels = depends_on = None


def tables(conn):
    metadata = sa.MetaData()
    return [sa.Table(name, metadata, autoload_with=conn) for name in (
        "site_settings", "revista", "publication_translation", "publication_revision",
        "revision_media", "website_media")]


def upgrade():
    conn = op.get_bind()
    op.add_column("revista", sa.Column("supplement_page", sa.String(2000)))
    if conn.dialect.name == "sqlite":
        op.execute("ALTER TABLE revista ADD COLUMN supplement_pdf_id INTEGER REFERENCES media(id)")
    else:
        op.add_column("revista", sa.Column("supplement_pdf_id", sa.Integer, sa.ForeignKey("media.id")))
    site, issues, translations, revisions, links, website = tables(conn)
    settings = conn.execute(sa.select(site)).mappings().first()
    for entry in settings["supplements"] if settings else []:
        issue, path = entry["issue"], entry["path"]
        pid = conn.scalar(sa.select(issues.c.publication_id).where(issues.c.issue_number == issue))
        if pid is None:
            # Empty installations include a sample reference to issue 32.
            if issue == 32 and path == "/de/revista/revista-ab-2020/revista-juni-2026/dokumentation":
                continue
            raise RuntimeError(f"No Revista found for supplement {issue}")
        pdf = int(path[7:]) if path.startswith("/media/") else None
        values = {"supplement_pdf_id": pdf} if pdf else {"supplement_page": path}
        conn.execute(issues.update().where(issues.c.publication_id == pid).values(**values))
        live = sa.select(revisions).join(translations, translations.c.published_revision_id == revisions.c.id)
        for row in conn.execute(live.where(translations.c.publication_id == pid)).mappings().all():
            data = dict(row)
            old = data.pop("id")
            data["details"] = {**data["details"], **values}
            new = conn.execute(revisions.insert().values(**data)).inserted_primary_key[0]
            ids = set(conn.scalars(sa.select(links.c.media_id).where(links.c.revision_id == old)))
            if pdf:
                ids.add(pdf)
            for ident in ids:
                conn.execute(links.insert().values(revision_id=new, media_id=ident))
            conn.execute(translations.update().where(translations.c.id == row["translation_id"])
                         .values(published_revision_id=new))
        if pdf and path not in (settings["statutes_path"], settings["downloads_path"]):
            conn.execute(website.delete().where(website.c.section == "site_settings", website.c.media_id == pdf))
    op.drop_column("site_settings", "supplements")


def downgrade():
    conn = op.get_bind()
    op.add_column("site_settings", sa.Column("supplements", sa.JSON, nullable=False, server_default="[]"))
    site, issues, _, _, _, website = tables(conn)
    entries = []
    existing = set(conn.scalars(sa.select(website.c.media_id).where(website.c.section == "site_settings")))
    for row in conn.execute(sa.select(issues)).mappings():
        pdf = row["supplement_pdf_id"]
        path = f"/media/{pdf}" if pdf else row["supplement_page"]
        if path:
            entries.append(dict(issue=row["issue_number"], path=path))
        if pdf and pdf not in existing:
            conn.execute(website.insert().values(section="site_settings", media_id=pdf))
            existing.add(pdf)
    conn.execute(site.update().values(supplements=entries))
    op.drop_column("revista", "supplement_page")
    op.drop_column("revista", "supplement_pdf_id")
