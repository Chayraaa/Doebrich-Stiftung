import os

import click
from flask import current_app
from flask.cli import AppGroup
from flask_security import hash_password

from ..extensions import db
from ..models import User
from ..permissions import ADMIN_PERMISSIONS
from ..services.session import cleanup_expired

admin = AppGroup("admin")
security = AppGroup("security")


@admin.command()
def bootstrap():
    name = os.getenv("ADMIN_USERNAME", "").strip()
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "")
    if not name or not email:
        raise click.ClickException("Set ADMIN_USERNAME and ADMIN_EMAIL")
    matches = db.session.scalars(db.select(User).where(
        (User.username == name) | (db.func.lower(User.email) == email)
    )).unique().all()
    if matches:
        user = matches[0]
        if (len(matches) != 1 or user.username != name or user.email.lower() != email
                or not user.has_role("admin")):
            raise click.ClickException("Admin identity conflict, no changes made")
        click.echo("Admin already exists, unchanged")
        return
    first_name = os.getenv("ADMIN_FIRST_NAME", "").strip() or "-"
    last_name = os.getenv("ADMIN_LAST_NAME", "").strip() or "-"
    if max(len(first_name), len(last_name)) > 255:
        raise click.ClickException("ADMIN_FIRST_NAME and ADMIN_LAST_NAME must not exceed 255 characters")
    if len(name) > 255 or not current_app.config["PASSWORD_POLICY"].accepts(password):
        raise click.ClickException("Check ADMIN_USERNAME and ADMIN_PASSWORD against the password policy")
    store = current_app.extensions["security"].datastore
    role = store.find_role("admin") or store.create_role(name="admin", permissions=ADMIN_PERMISSIONS.copy())
    store.create_user(username=name, email=email, password=hash_password(password),
                      first_name=first_name, last_name=last_name,
                      active=True, roles=[role])
    db.session.commit()
    click.echo("Admin created")


@security.command()
def cleanup():
    cleanup_expired()
    db.session.commit()
