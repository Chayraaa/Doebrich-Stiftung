from pathlib import PurePosixPath
from urllib.parse import quote
from uuid import uuid4

import av
from botocore.exceptions import BotoCoreError, ClientError
from flask import current_app, url_for
from PIL import Image
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge, ServiceUnavailable, UnsupportedMediaType

from ..extensions import db
from ..models import Media
from .storage import get_media_bucket, get_media_signer

FORMATS = {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".webp": "WEBP"}


def describe(item):
    """Return editor metadata and stable URLs without exposing the storage key."""
    return dict(
        id=item.id, uploaded_by=item.uploaded_by, original_filename=item.original_filename,
        mime_type=item.mime_type, size=item.size, width=item.width, height=item.height,
        alt_text=item.alt_text, copyright=item.copyright, created_at=item.created_at.isoformat(),
        urls={action: url_for("media." + action, media_id=item.id)
              for action in ("content", "download", "preview")},
    )


def inspect_video(stream):
    """Check a browser-compatible MP4 and return its first frame dimensions."""
    if stream.read(8)[4:] != b"ftyp":
        raise UnsupportedMediaType()
    stream.seek(0)
    with av.open(stream, format="mov", options={"enable_drefs": "0"}) as movie:
        if len(movie.streams.video) != 1 or any(s.name != "aac" for s in movie.streams.audio):
            raise UnsupportedMediaType()
        video = movie.streams.video[0].codec_context
        if video.name != "h264" or not 0 < video.width * video.height <= 9_000_000:
            raise UnsupportedMediaType()
        frame = next(movie.decode(video=0), None)
        if frame is None:
            raise UnsupportedMediaType()
        return frame.width, frame.height


def inspect_file(upload, *, limit_mb=None):
    """Validate an image, MP4 or PDF and return metadata and a unique storage key."""
    name = PurePosixPath((upload.filename or "").replace("\\", "/")).name
    if not name or len(name) > 255 or not name.isprintable():
        raise BadRequest("Invalid filename")
    suffix = PurePosixPath(name).suffix.lower()
    stream = upload.stream
    size = stream.seek(0, 2)
    if limit_mb is None:
        limit_mb = current_app.config["MEDIA_MAX_UPLOAD_MB"]
    if size > limit_mb * 1024**2:
        raise RequestEntityTooLarge()
    stream.seek(0)
    width = height = None
    try:
        if suffix == ".mp4":
            width, height = inspect_video(stream)
            mime = "video/mp4"
        elif suffix == ".pdf":
            if stream.read(5) != b"%PDF-":
                raise UnsupportedMediaType()
            stream.seek(0)
            reader = PdfReader(stream, strict=True)
            if reader.is_encrypted or not reader.pages:
                raise UnsupportedMediaType()
            mime = "application/pdf"
        elif suffix in FORMATS:
            with Image.open(stream, formats=[FORMATS[suffix]]) as image:
                width, height = image.size
                if width * height > 32_000_000:
                    raise RequestEntityTooLarge()
                mime = Image.MIME[image.format]
                image.verify()
            stream.seek(0)
            with Image.open(stream, formats=[FORMATS[suffix]]) as image:
                image.load()
        else:
            raise UnsupportedMediaType()
    except (OSError, ValueError, SyntaxError, av.FFmpegError, PdfReadError, Image.DecompressionBombError,
            KeyError, IndexError, EOFError) as exc:
        raise UnsupportedMediaType() from exc
    stream.seek(0)
    return dict(original_filename=name, size=size, mime_type=mime, width=width, height=height,
                object_key=f"media/{uuid4().hex}{suffix}")


def create(upload, uploader_id, fields):
    """Store a private file and commit its metadata. Clean up after a failed commit."""
    item = Media(**inspect_file(upload), uploaded_by=uploader_id, **fields)
    db.session.add(item)
    db.session.flush()
    result = describe(item)
    obj = get_media_bucket().Object(item.object_key)
    obj.put(Body=upload.stream, ContentType=item.mime_type, CacheControl="private, no-store")
    try:
        db.session.commit()
    except Exception:
        db.session.rollback()
        try:
            obj.delete()
        except (BotoCoreError, ClientError):
            current_app.logger.exception("Failed to remove orphaned media %s", obj.key)
        raise
    return result


def update(item, fields):
    """Save editable metadata without changing the file or its stable URLs."""
    for field in ("alt_text", "copyright"):
        if field in fields:
            setattr(item, field, fields[field])
    db.session.commit()
    return describe(item)


def delete(item):
    """Remove a media object and its database entry, checking database constraints first."""
    key = item.object_key
    db.session.delete(item)
    db.session.flush()
    get_media_bucket().Object(key).delete()
    db.session.commit()


def link(item, download=False, method="GET"):
    """Sign a short-lived URL for viewing or downloading one private media object."""
    ttl = current_app.config["S3_PRESIGNED_URL_TTL_SECONDS"]
    if not 1 <= ttl <= 604800:
        raise ServiceUnavailable()
    mode = "attachment" if download else "inline"
    params = dict(Bucket=get_media_bucket().name, Key=item.object_key)
    if method == "GET":
        params["ResponseContentDisposition"] = (
            f"{mode}; filename*=UTF-8''{quote(item.original_filename, safe='')}"
        )
    return get_media_signer().generate_presigned_url(
        "head_object" if method == "HEAD" else "get_object", Params=params, ExpiresIn=ttl
    )


def open_pdf(item):
    """Open a private PDF stream for the authenticated editor preview."""
    return get_media_bucket().Object(item.object_key).get()["Body"]
