"""Allow partial names and year-only scholarship periods without inventing dates."""
import sqlalchemy as sa
from alembic import op

revision = "1325fbabe165"
down_revision = "f19215c416de"
branch_labels = None
depends_on = None

table = "scholarship_recipient"


def upgrade():
    with op.batch_alter_table(table) as batch:
        batch.alter_column("last_name", existing_type=sa.String(255), nullable=True)
        batch.alter_column("scholarship_start", existing_type=sa.Date(), nullable=True)
        batch.add_column(sa.Column("is_former", sa.Boolean(), nullable=False, server_default=sa.false()))
        for part in ("start", "end"):
            name = f"scholarship_{part}"
            batch.add_column(sa.Column(name + "_year", sa.Integer()))
            batch.create_check_constraint(f"ck_{part}_precision",
                f"{name}_year BETWEEN 1 AND 9999 AND {name} IS NULL OR {name}_year IS NULL")
        batch.create_check_constraint("ck_scholarship_years", "scholarship_end_year >= scholarship_start_year")
    op.execute("UPDATE scholarship_recipient SET is_former=true WHERE scholarship_end < CURRENT_DATE")


def downgrade():
    if op.get_bind().scalar(sa.text(
            "SELECT count(*) FROM scholarship_recipient WHERE last_name IS NULL "
            "OR scholarship_start IS NULL OR scholarship_end_year IS NOT NULL")):
        raise RuntimeError("Complete unknown names and year-only dates before downgrading.")
    with op.batch_alter_table(table) as batch:
        for name in ("ck_start_precision", "ck_end_precision", "ck_scholarship_years"):
            batch.drop_constraint(name, type_="check")
        for field in ("scholarship_start_year", "scholarship_end_year", "is_former"):
            batch.drop_column(field)
        batch.alter_column("last_name", existing_type=sa.String(255), nullable=False)
        batch.alter_column("scholarship_start", existing_type=sa.Date(), nullable=False)
