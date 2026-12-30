from pathlib import PurePath
from uuid import uuid4
from zipfile import BadZipFile, ZipFile

from botocore.exceptions import BotoCoreError, ClientError
from flask import current_app
from flask_security import current_user
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge, UnsupportedMediaType

from ..extensions import db
from ..models import ExplorerRemoval, ExplorerVersion
from .explorer import clean_name, record
from .media import inspect_file
from .storage import get_explorer_bucket, StorageConfigurationError

OFFICE = {
    "docx": ("word/document.xml", "wordprocessingml.document"),
    "xlsx": ("xl/workbook.xml", "spreadsheetml.sheet"),
    "pptx": ("ppt/presentation.xml", "presentationml.presentation"),
}
TYPES = {"jpg", "jpeg", "png", "webp", "mp4", "pdf", "txt", "csv", "zip", *OFFICE}


def extensions():
    """Return configured upload formats supported by the explorer validators."""
    return TYPES & {v.strip().lower().lstrip(".") for v in current_app.config["EXPLORER_EXTENSIONS"].split(",")}


def inspect(upload):
    """Check size, extension and format before writing any object."""
    limit = current_app.config["EXPLORER_MAX_UPLOAD_MB"]
    name = clean_name(upload.filename or "")
    ext = PurePath(name).suffix.lower()[1:]
    if ext not in extensions():
        raise UnsupportedMediaType()
    stream = upload.stream
    size = stream.seek(0, 2)
    if size > limit * 1024**2:
        raise RequestEntityTooLarge()
    stream.seek(0)
    if not size:
        raise BadRequest()
    try:
        if ext in ("txt", "csv"):
            if "\x00" in stream.read().decode("utf-8-sig"):
                raise UnsupportedMediaType()
            mime = "text/plain" if ext == "txt" else "text/csv"
        elif ext == "zip" or ext in OFFICE:
            with ZipFile(stream) as archive:
                mime = "application/zip"
                if ext in OFFICE:
                    path, kind = OFFICE[ext]
                    if path not in archive.namelist() or "[Content_Types].xml" not in archive.namelist():
                        raise UnsupportedMediaType()
                    mime = "application/vnd.openxmlformats-officedocument." + kind
        else:
            mime = inspect_file(upload, limit_mb=limit)["mime_type"]
    except (UnicodeDecodeError, BadZipFile) as exc:
        raise UnsupportedMediaType() from exc
    stream.seek(0)
    return name, size, mime


def store(node, size, mime, *, stream=None, source=None, action):
    """Commit a fresh immutable object and its revision or clean up the failed write."""
    bucket = get_explorer_bucket()
    key = "objects/" + uuid4().hex
    obj = bucket.Object(key)
    db.session.add(ExplorerVersion(node_id=node.id, object_key=key, size=size,
                                    mime_type=mime, uploaded_by=current_user.id))
    node.revision += 1
    record(node, action)
    db.session.flush()
    if source:
        obj.copy_from(CopySource={"Bucket": bucket.name, "Key": source})
    else:
        obj.put(Body=stream, ContentType=mime, CacheControl="private, no-store")
    try:
        db.session.commit()
    except Exception:
        db.session.rollback()
        obj.delete()
        raise


def remove_pending():
    """Retry physical removal of purged revisions, retaining failed keys for the next run."""
    pending = db.session.scalars(db.select(ExplorerRemoval)).all()
    for entry in pending:
        try:
            get_explorer_bucket().Object(entry.object_key).delete()
        except (BotoCoreError, ClientError, StorageConfigurationError):
            current_app.logger.warning("Explorer object deletion pending")
            continue
        db.session.delete(entry)
    db.session.commit()
