from flask import Flask

from .config import Config
from .services.password import PasswordPolicy
from .security import init_security
from .extensions import db, migrate
from .validation import init_validation
from .routes.reference import reference
from .routes.foundation import foundation
from .routes.main import main
from .routes.media import media
from .routes.explorer import explorer
from .routes.auth import auth
from .routes.audit import audit
from .routes.users import users
from .routes.roles import roles
from .routes.publications import editor
from . import cli


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    app.config["PASSWORD_POLICY"] = PasswordPolicy.from_env()
    app.config.update(config or {})
    db.init_app(app)
    migrate.init_app(app, db)
    app.register_blueprint(media)
    app.register_blueprint(explorer)
    init_security(app)
    init_validation(app)
    app.cli.add_command(cli.admin)
    app.cli.add_command(cli.security)
    app.register_blueprint(auth, url_prefix="/api/auth")
    app.register_blueprint(users, url_prefix="/api/users")
    app.register_blueprint(roles, url_prefix="/api")
    app.register_blueprint(reference, url_prefix="/api")
    app.register_blueprint(foundation, url_prefix="/api")
    app.register_blueprint(editor, url_prefix="/api")
    app.register_blueprint(audit, url_prefix="/api")
    app.register_blueprint(main, url_prefix="/api")
    return app
