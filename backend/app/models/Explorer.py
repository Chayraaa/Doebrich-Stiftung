from uuid import uuid4

from ..extensions import db


class ExplorerNode(db.Model):
    __tablename__ = "explorer_node"
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid4()))
    parent_id = db.Column(db.String(36), db.ForeignKey("explorer_node.id"), index=True)
    name = db.Column(db.String(255), nullable=False)
    folder = db.Column(db.Boolean, nullable=False)
    inherit = db.Column(db.Boolean, nullable=False, default=True)
    created_by = db.Column(db.Integer, db.ForeignKey("user.id"))
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now(),
                           onupdate=db.func.now())
    deleted_at = db.Column(db.DateTime(timezone=True))
    revision = db.Column(db.Integer, nullable=False, default=1)


class ExplorerVersion(db.Model):
    __tablename__ = "explorer_version"
    id = db.Column(db.Integer, primary_key=True)
    node_id = db.Column(db.String(36), db.ForeignKey("explorer_node.id"), nullable=False, index=True)
    object_key = db.Column(db.String(128), unique=True, nullable=False)
    mime_type = db.Column(db.String(128), nullable=False)
    size = db.Column(db.BigInteger, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())


class ExplorerAccess(db.Model):
    __tablename__ = "explorer_access"
    __table_args__ = (
        db.CheckConstraint("(user_id IS NULL) <> (role_id IS NULL)", name="ck_explorer_principal"),
        db.UniqueConstraint("node_id", "user_id"),
        db.UniqueConstraint("node_id", "role_id"),
    )
    id = db.Column(db.Integer, primary_key=True)
    node_id = db.Column(db.String(36), db.ForeignKey("explorer_node.id"), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"))
    role_id = db.Column(db.Integer, db.ForeignKey("role.id", ondelete="CASCADE"))
    permissions = db.Column(db.JSON, nullable=False)


class ExplorerRemoval(db.Model):
    """Object keys awaiting physical deletion after a committed purge."""
    __tablename__ = "explorer_removal"
    object_key = db.Column(db.String(128), primary_key=True)
