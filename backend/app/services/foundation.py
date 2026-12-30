import re
from urllib.parse import urlsplit
from datetime import date, datetime
from zoneinfo import ZoneInfo

from flask import abort
from flask_security import current_user
from email_validator import EmailNotValidError, validate_email

from ..extensions import db
from ..models import Language, Media
from ..models.Foundation import WebsiteMedia
from ..permissions import Permission
from ..models.Foundation import Foundation, Mandate, TransparencyReport, DonationSettings, FundingSettings, SiteSettings
from .users import audit


SETTINGS = {
    "foundation": Foundation,
    "donations": DonationSettings,
    "funding": FundingSettings,
    "site_settings": SiteSettings,
}
PORTALS = {
    "portal_url": {"www.spendenportal.de", "spendenportal.de"},
    "gooding_url": {"spenden.gooding.de", "www.gooding.de"},
    "wecanhelp_url": {"www.wecanhelp.de", "wecanhelp.de"},
}


def validate_settings(row):
    """Check payment identifiers, trusted donation hosts and local document paths."""
    for column in row.__table__.columns:
        key = column.name
        value = getattr(row, key)
        if not value:
            continue
        if key in PORTALS:
            try:
                url = urlsplit(value)
            except ValueError:
                abort(400, "invalid_url")
            if url.scheme != "https" or url.netloc not in PORTALS[key] or any(c.isspace() for c in value):
                abort(400, "invalid_url")
            if key == "wecanhelp_url" and url.path.endswith("/donation_frame.php"):
                row.wecanhelp_url = url._replace(path="/donation.php").geturl()
    if not isinstance(row, DonationSettings):
        return
    iban = "".join(row.iban.split()).upper()
    if not re.fullmatch("[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}", iban) or (iban.startswith("DE") and not re.fullmatch("DE[0-9]{20}", iban)):
        abort(400, "invalid_iban")
    digits = "".join(str(ord(c) - 55) if c.isalpha() else c for c in iban[4:] + iban[:4])
    if int(digits) % 97 != 1:
        abort(400, "invalid_iban")
    row.iban = " ".join(iban[i:i+4] for i in range(0, len(iban), 4))
    row.bic = row.bic.upper()
    if not re.fullmatch("[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?", row.bic):
        abort(400, "invalid_bic")


def release_resources(kind, row):
    """Release selected PDFs and revoke removed references in the settings transaction."""
    paths = {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name.endswith("_path")}
    if isinstance(row, SiteSettings):
        for entry in row.supplements:
            key = str(entry["issue"])
            if key in paths:
                abort(400, "invalid_issue")
            paths[key] = entry["path"]
    selected = set()
    for key, path in paths.items():
        if key == "pdf_path" and (not path or re.fullmatch(r"/archiv/[\w-]+\.pdf", path)):
            continue
        if key != "pdf_path" and re.fullmatch(r"/de/[\w/-]+", path):
            continue
        match = re.fullmatch(r"/media/([1-9][0-9]{0,9})", path)
        if not match or int(match[1]) > 2147483647:
            abort(400, "invalid_path")
        selected.add(int(match[1]))
    current = set(db.session.scalars(db.select(WebsiteMedia.media_id).where(WebsiteMedia.section == kind)))
    for ident in sorted(selected - current):
        if not current_user.has_permission(Permission.MEDIA_READ):
            abort(403)
        media = db.session.get(Media, ident, with_for_update=True)
        if not media or media.mime_type != "application/pdf":
            abort(400, "invalid_pdf")
        db.session.add(WebsiteMedia(section=kind, media_id=ident))
    if current - selected:
        db.session.execute(db.delete(WebsiteMedia).where(
            WebsiteMedia.section == kind, WebsiteMedia.media_id.in_(current - selected)))


def serialize(row):
    """Return editable values and the version currently visible to visitors."""
    data = {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name != "published"}
    if isinstance(row, TransparencyReport):
        data["published_version"] = (row.published or {}).get("version")
    return {k: v.isoformat() if isinstance(v, date) else v for k, v in data.items()}


def records(model):
    """Return mandates in display order or reports newest first."""
    order = (Mandate.body, Mandate.rank, Mandate.id) if model is Mandate else (model.year.desc(),)
    return db.session.scalars(db.select(model).order_by(*order))


def list_records(model):
    """Include historic and planned mandates and unpublished edits for authorized staff."""
    if model in SETTINGS.values():
        row = db.session.get(model, 1)
        return serialize(row) if row else {"version": 0}
    return {"items": [serialize(row) for row in records(model)]}


def website():
    """Expose only current mandates and the last released figures for each year."""
    today = datetime.now(ZoneInfo("Europe/Berlin")).date()
    def visible(data):
        return {k: v for k, v in data.items() if k not in ("id", "version", "rank", "start_date", "end_date")}
    settings = {key: db.session.get(model, 1) for key, model in SETTINGS.items()}
    languages = db.session.scalars(db.select(Language).where(Language.active.is_(True))
                                    .order_by(Language.sort_order, Language.code))
    return {
        **{key: visible(serialize(info)) if info else None for key, info in settings.items()},
        "languages": [{"code": lang.code, "native_name": lang.native_name} for lang in languages],
        "mandates": [visible(serialize(m)) for m in records(Mandate)
                     if (m.start_date or date.min) <= today <= (m.end_date or date.max)],
        "reports": [visible(r.published) for r in records(TransparencyReport) if r.published],
    }


def assign(row, data):
    """Validate contact information and inclusive date ranges before saving."""
    for column in row.__table__.columns:
        key = column.name
        if key in ("id", "version", "published", "year"):
            continue
        value = data[key]
        if isinstance(value, str):
            value = value.strip()
            if not value and key not in (*PORTALS, "pdf_path", "notes", "position"):
                abort(400, "invalid_input")
            try:
                if isinstance(column.type, db.Date):
                    value = date.fromisoformat(value)
                if key.endswith("email"):
                    value = validate_email(value, check_deliverability=False).normalized
            except (ValueError, EmailNotValidError):
                abort(400, "invalid_input")
        setattr(row, key, value)
    if isinstance(row, Foundation) and row.tax_from > row.tax_until:
        abort(400, "invalid_period")
    if isinstance(row, Mandate) and row.start_date and row.end_date and row.start_date > row.end_date:
        abort(400, "invalid_period")


def change(model, kind, action, key, data):
    """Apply a version-checked edit or release and record the action atomically."""
    row = db.session.get(model, key, with_for_update=True) if key else None
    if action == "create" or (model in SETTINGS.values() and not row and data["version"] == 0):
        row = model(version=0)
        if model in SETTINGS.values():
            row.id = 1
        if model is TransparencyReport:
            row.year = data["year"]
        db.session.add(row)
    elif not row:
        abort(404)
    elif row.version != data["version"]:
        abort(409, "conflict")
    row.version += 1
    if action == "delete":
        if model is TransparencyReport and row.published:
            abort(409, "published")
        db.session.delete(row)
    elif action == "publish":
        snapshot = serialize(row)
        snapshot.pop("published_version")
        row.published = snapshot
    elif action == "unpublish":
        row.published = None
    else:
        assign(row, data)
        if model in SETTINGS.values():
            validate_settings(row)
            release_resources(kind, row)
    event = action + ("ed" if action.endswith("publish") else "d")
    entry = f"{kind}.{event}"
    if model is TransparencyReport:
        entry += f":{row.year}"
    elif model is Mandate:
        db.session.flush()
        entry += f":{row.id}"
    audit(current_user, entry)
    db.session.commit()
    if action == "delete":
        return "", 204
    return serialize(row), 201 if action == "create" else 200
