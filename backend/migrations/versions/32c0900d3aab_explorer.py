"""Private explorer folders, access rules, file revisions and removal queue."""
import sqlalchemy as sa
from alembic import op

revision = "32c0900d3aab"
down_revision = "1325fbabe165"
branch_labels = None
depends_on = None

actions = ("read download upload create_folder rename move copy overwrite delete restore "
           "purge manage_permissions full_access").split()


def permissions(grant):
    role = sa.table("role", sa.column("id"), sa.column("permissions"), sa.column("is_system"))
    conn = op.get_bind()
    rights = {"explorer." + action for action in actions}
    for ident, values, system in conn.execute(sa.select(role)).all():
        if grant and not system:
            continue
        before = set(filter(None, (values or "").split(",")))
        after = before | rights if grant else before - rights
        if before != after:
            conn.execute(role.update().where(role.c.id == ident).values(permissions=",".join(sorted(after))))


def upgrade():
    nodes = op.create_table("explorer_node",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("parent_id", sa.String(36), sa.ForeignKey("explorer_node.id"), index=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("folder", sa.Boolean(), nullable=False),
        sa.Column("inherit", sa.Boolean(), nullable=False),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("user.id")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.Column("revision", sa.Integer(), nullable=False))
    op.bulk_insert(nodes, [dict(id="root", name="/", folder=True, inherit=False, revision=1)])
    op.create_table("explorer_version",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("node_id", sa.String(36), sa.ForeignKey("explorer_node.id"), nullable=False, index=True),
        sa.Column("object_key", sa.String(128), unique=True, nullable=False),
        sa.Column("mime_type", sa.String(128), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("user.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    op.create_table("explorer_access",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("node_id", sa.String(36), sa.ForeignKey("explorer_node.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="CASCADE")),
        sa.Column("role_id", sa.Integer(), sa.ForeignKey("role.id", ondelete="CASCADE")),
        sa.Column("permissions", sa.JSON(), nullable=False),
        sa.CheckConstraint("(user_id IS NULL) <> (role_id IS NULL)", name="ck_explorer_principal"),
        sa.UniqueConstraint("node_id", "user_id"), sa.UniqueConstraint("node_id", "role_id"))
    op.create_table("explorer_removal", sa.Column("object_key", sa.String(128), primary_key=True))
    permissions(True)


def downgrade():
    permissions(False)
    for name in ("removal", "access", "version", "node"):
        op.drop_table("explorer_" + name)
