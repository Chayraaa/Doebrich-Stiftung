
from flask_security.models import fsqla_v3 as fsqla

from ..extensions import db

fsqla.FsModels.set_db_info(db)


class Role(db.Model, fsqla.FsRoleMixin):
    pass


class User(db.Model, fsqla.FsUserMixin):
    first_name = db.Column(db.String(255), nullable=False)
    last_name = db.Column(db.String(255), nullable=False)
    must_change_password = db.Column(db.Boolean, nullable=False, server_default=db.false())
    password_changed_at = db.Column(db.DateTime(timezone=True))
