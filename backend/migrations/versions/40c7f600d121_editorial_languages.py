"""Use a shared language catalog for publication translations."""
from alembic import op
import sqlalchemy as sa

revision = "40c7f600d121"
down_revision = "e69a371cfaf7"


def upgrade():
    catalog = op.create_table(
        "language",
        sa.Column("code", sa.String(35), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("native_name", sa.String(100), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.CheckConstraint("NOT is_default OR active", name="ck_language_default_active"),
    )
    op.create_index("uq_language_default", "language", ["is_default"], unique=True,
                    postgresql_where=sa.text("is_default"), sqlite_where=sa.text("is_default"))
    op.bulk_insert(catalog, [
        dict(code="de", name="Deutsch", native_name="Deutsch", is_default=True, sort_order=1),
        dict(code="es", name="Spanisch", native_name="Español", is_default=False, sort_order=2),
        dict(code="en", name="Englisch", native_name="English", is_default=False, sort_order=3),
    ])
    # Preserve unrecognized tags without enabling them for new content.
    op.execute("""
        INSERT INTO language (code, name, native_name, active, sort_order)
        SELECT DISTINCT language, language, language, false, 4
        FROM publication_translation WHERE language NOT IN ('de', 'es', 'en')
    """)
    op.alter_column("publication_translation", "language", new_column_name="language_code")
    with op.batch_alter_table("publication_translation") as batch:
        batch.create_foreign_key("fk_translation_language", "language", ["language_code"], ["code"])


def downgrade():
    with op.batch_alter_table("publication_translation") as batch:
        batch.drop_constraint("fk_translation_language", type_="foreignkey")
    op.alter_column("publication_translation", "language_code", new_column_name="language")
    op.drop_table("language")
