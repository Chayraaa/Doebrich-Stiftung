
from flask_security.models import fsqla_v3 as fsqla

from ..extensions import db

fsqla.FsModels.set_db_info(db)


class Role(db.Model, fsqla.FsRoleMixin):
    is_system = db.Column(db.Boolean, nullable=False, server_default=db.false())
    __table_args__ = (
        db.Index("uq_system_role", "is_system", unique=True,
                 postgresql_where=db.text("is_system"), sqlite_where=db.text("is_system")),
    )


class User(db.Model, fsqla.FsUserMixin):
    @property
    def is_admin(self):
        return any(role.is_system for role in self.roles)

    first_name = db.Column(db.String(255), nullable=False)
    last_name = db.Column(db.String(255), nullable=False)
    must_change_password = db.Column(db.Boolean, nullable=False, server_default=db.false())
    password_changed_at = db.Column(db.DateTime(timezone=True))
