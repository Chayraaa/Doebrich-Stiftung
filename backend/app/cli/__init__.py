import os

import click
from flask import current_app
from flask.cli import AppGroup
from flask_security import hash_password

from ..extensions import db
from ..models import Role, User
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
    label = os.getenv("ADMIN_ROLE_NAME", "admin").strip()
    if not 1 <= len(label) <= 80:
        raise click.ClickException("ADMIN_ROLE_NAME must contain 1 to 80 characters")
    role = db.session.scalar(db.select(Role).filter_by(is_system=True))
    if any(other is not role and other.name.casefold() == label.casefold()
           for other in db.session.scalars(db.select(Role))):
        raise click.ClickException("Admin role name already in use")
    matches = db.session.scalars(db.select(User).where(
        (User.username == name) | (db.func.lower(User.email) == email)
    )).unique().all()
    if matches:
        user = matches[0]
        if (len(matches) != 1 or user.username != name or user.email.lower() != email
                or not user.is_admin):
            raise click.ClickException("Admin identity conflict, no changes made")
        if role.name != label:
            role.name = label
            db.session.commit()
            click.echo("Admin role renamed")
        else:
            click.echo("Admin already exists, unchanged")
        return
    first_name = os.getenv("ADMIN_FIRST_NAME", "").strip() or "-"
    last_name = os.getenv("ADMIN_LAST_NAME", "").strip() or "-"
    if max(len(first_name), len(last_name)) > 255:
        raise click.ClickException("ADMIN_FIRST_NAME and ADMIN_LAST_NAME must not exceed 255 characters")
    if len(name) > 255 or not current_app.config["PASSWORD_POLICY"].accepts(password):
        raise click.ClickException("Check ADMIN_USERNAME and ADMIN_PASSWORD against the password policy")
    store = current_app.extensions["security"].datastore
    if role:
        role.name = label
    else:
        role = store.create_role(name=label, is_system=True, permissions=ADMIN_PERMISSIONS.copy())
    store.create_user(username=name, email=email, password=hash_password(password),
                      first_name=first_name, last_name=last_name,
                      active=True, roles=[role])
    db.session.commit()
    click.echo("Admin created")


@security.command()
def cleanup():
    cleanup_expired()
    db.session.commit()


@admin.command("cleanup-explorer")
def cleanup_explorer():
    """Retry deletion of purged explorer objects."""
    from ..services.explorer_storage import remove_pending
    remove_pending()


@admin.command("import-internal")
@click.option("--shared-revision", type=click.IntRange(min=1))
@click.option("--review", is_flag=True)
@click.option("--repair", is_flag=True)
def import_internal(shared_revision, review, repair):
    """Receive validated files from the local Stiftung browser import."""
    from .explorer_import import run_import
    run_import(shared_revision, review, repair)
