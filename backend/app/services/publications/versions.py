import re
import unicodedata
from datetime import datetime, timezone

from flask_security import current_user
from werkzeug.exceptions import BadRequest, Conflict, NotFound

from ...extensions import db
from ...models import Language, Media, PublicationRevision as Revision, PublicationTranslation as Translation
from ..media import describe
from .details import require, serialize


def slugify(title):
    """Return a URL segment for a title; publication IDs disambiguate duplicates."""
    value = title.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    value = "".join(c for c in unicodedata.normalize("NFKD", value) if not unicodedata.combining(c))
    return re.sub(r"[^\w]+", "-", value)[:255].strip("-") or "article"


def media_ids(document):
    """Collect media references from supported Tiptap nodes and reject malformed trees."""
    if document.get("type") != "doc":
        raise BadRequest("Expected a Tiptap document")
    ids = set()
    stack = [document]
    while stack:
        node = stack.pop()
        if not isinstance(node, dict) or not isinstance(node.get("type"), str):
            raise BadRequest("Invalid document node")
        children = node.get("content", [])
        attrs = node.get("attrs", {})
        if not isinstance(children, list) or not isinstance(attrs, dict):
            raise BadRequest("Invalid node attributes or children")
        stack.extend(children)
        if node["type"] in ("image", "file", "attachment"):
            ident = attrs.get("mediaId")
            if type(ident) is not int or not 1 <= ident <= 2147483647 or "src" in attrs:
                raise BadRequest("Use a mediaId instead of a source URL")
            if attrs.get("display", "preview") not in ("preview", "download", "embed"):
                raise BadRequest("Invalid media display")
            for key, low, high in (("widthPercent", 20, 100), ("readerHeight", 200, 1200)):
                value = attrs.get(key)
                if value is not None and (type(value) is not int or not low <= value <= high):
                    raise BadRequest("Invalid media dimensions")
            ids.add(ident)
        elif "mediaId" in attrs:
            raise BadRequest("Unexpected media reference")
    return ids


def referenced(ids):
    """Resolve media references only for editors allowed to read the files."""
    if not ids:
        return []
    require("media", "read")
    files = db.session.scalars(db.select(Media).where(Media.id.in_(ids))).all()
    if len(files) != len(ids):
        raise BadRequest("Unknown media")
    return files


def snapshot(detail, translation, publish=False):
    """Record an immutable language snapshot including shared metadata and file usage."""
    data = serialize(detail)
    ids = media_ids(translation.content)
    if data.get("thumbnail_id"):
        ids.add(data["thumbnail_id"])
    row = Revision(translation=translation, author_id=current_user.id,
                   title=translation.title, slug=translation.slug, content=translation.content,
                   details=data, media=referenced(ids),
                   published_at=datetime.now(timezone.utc) if publish else None)
    db.session.add(row)
    db.session.flush()
    return row


def save(detail, data, translation=None):
    """Create or edit a working document and optionally record a manual revision."""
    if translation is None:
        language = db.session.get(Language, data["language_code"])
        if not language or not language.active:
            raise BadRequest("Unknown or inactive language")
        translation = Translation(publication=detail.publication, language=language)
        db.session.add(translation)
    else:
        check_version(translation, data)
        translation.version += 1
    if "title" in data:
        translation.title = data["title"].strip()
        translation.slug = slugify(translation.title)
    if "content" in data:
        translation.content = data["content"]
        translation.media = referenced(media_ids(translation.content))
    db.session.flush()
    if not data.get("autosave"):
        snapshot(detail, translation)
    return translation


def check_version(row, data):
    """Reject changes based on a stale client version."""
    if data["version"] != row.version:
        raise Conflict("version_conflict")


def find_translation(publication, code):
    """Resolve a translation within the specified publication only."""
    for row in publication.translations:
        if row.language_code == code:
            return row
    raise NotFound()


def summary(row, full=False):
    """Return editorial metadata and optionally the current working document."""
    result = dict(id=row.id, publication_id=row.publication_id, language_code=row.language_code,
                  title=row.title, slug=row.slug, version=row.version,
                  published_revision_id=row.published_revision_id)
    if full:
        latest = db.session.execute(
            db.select(Revision.title, Revision.content)
            .where(Revision.translation_id == row.id)
            .order_by(Revision.id.desc()).limit(1)
        ).first()
        result["unversioned_changes"] = (
            latest is None or latest.title != row.title or latest.content != row.content
        )
        result["content"] = row.content
        result["media"] = [describe(m) for m in row.media] if current_user.has_permission("media.read") else []
    return result


def revision_data(row, full=False):
    """Return a revision header or its complete read-only snapshot."""
    result = dict(id=row.id, translation_id=row.translation_id, title=row.title,
                  author_id=row.author_id, created_at=row.created_at.isoformat(),
                  published_at=row.published_at.isoformat() if row.published_at else None)
    if full:
        result.update(content=row.content, slug=row.slug, details=row.details)
    return result
