"""Merge legacy reports into the exact published events that link to them."""
import json
import re
import shutil
import sys
import tempfile
from pathlib import PurePosixPath
from urllib.parse import urlsplit
from zipfile import ZipFile

from flask_login import login_user
from werkzeug.datastructures import FileStorage

from app.services.publications.galleries import group_images
from app import create_app
from app.extensions import db
from app.models import Event, Media, PublicationTranslation, Role, User
from app.services.media import inspect_file
from app.services.publications import details, versions, workflow
from app.services.storage import get_media_bucket
from import_pages import blocks


def source(document):
    """Match only standalone read-more links to the old foundation site."""
    for node in document["content"]:
        for part in node.get("content", []):
            if part.get("text", "").strip().lower() != "weiterlesen":
                continue
            for mark in part.get("marks", []):
                url = urlsplit(mark.get("attrs", {}).get("href", ""))
                if url.hostname == "doebrich-stiftung.de" and url.path.startswith("/pages/de/"):
                    return url.path.removeprefix("/pages/de/").removesuffix(".php")


def normalized(doc):
    """Ignore empty paragraphs and defaults added by Tiptap on reopening a document."""
    def clean(node):
        result = dict(node)
        attrs = {k: v for k, v in node.get("attrs", {}).items()
                 if v is not None and k not in ("rel", "target") and (k, v) != ("readerHeight", 500)}
        result.pop("attrs", None)
        if attrs:
            result["attrs"] = attrs
        for key in ("marks", "content"):
            if key in node:
                result[key] = [clean(n) for n in node[key]]
        return result
    return [clean(n) for n in doc["content"] if n["type"] != "paragraph" or n.get("content")]


def merge(bundle, pages, pid, actor):
    """Publish a complete report while retaining old files and the previous revision."""
    event = details.lookup(pid, "update", lock=True)
    row = versions.find_translation(event.publication, "de")
    revision = row.published_revision
    key = revision and source(revision.content)
    if key not in pages:
        db.session.rollback()
        return
    if (row.title != revision.title or normalized(row.content) != normalized(revision.content)
            or details.serialize(event) != revision.details):
        raise ValueError(f"Unpublished changes in event {pid}")
    bucket = get_media_bucket()
    previous = {item.size: item for item in row.media}
    old = {n["attrs"]["mediaId"]: n for n in row.content["content"] if n["type"] in ("image", "file")}
    uploaded, seen = [], set()

    def attachment(path, label):
        info = bundle.getinfo(path.lstrip("/"))
        existing = previous.get(info.file_size)
        if existing and existing.id in old:
            with bundle.open(info) as src:
                body = bucket.Object(existing.object_key).get()["Body"]
                try:
                    same = all(chunk == body.read(len(chunk)) for chunk in iter(lambda: src.read(1048576), b""))
                finally:
                    body.close()
            if same:
                return old.pop(existing.id)
        suffix = PurePosixPath(path).suffix
        filename = f"{row.title.replace('/', '-')} - {len(uploaded) + 1:03d}{suffix}"
        with bundle.open(info) as src, tempfile.TemporaryFile() as stream:
            shutil.copyfileobj(src, stream)
            stream.seek(0)
            data = inspect_file(FileStorage(stream, filename=filename), limit_mb=250)
            item = Media(**data, uploaded_by=actor.id)
            db.session.add(item)
            db.session.flush()
            obj = bucket.Object(item.object_key)
            obj.put(Body=stream, ContentType=item.mime_type, CacheControl="private, no-store")
            uploaded.append(obj)
        image = item.mime_type.startswith("image/")
        return dict(type="image" if image else "file",
                    attrs=dict(mediaId=item.id, name=label or filename, mimeType=item.mime_type,
                               display="preview" if item.mime_type == "application/pdf" else "embed"))

    try:
        def unique(path, label):
            if path not in seen:
                seen.add(path)
                return attachment(path, label)
            return dict(type="paragraph")

        report = blocks(pages[key]["body"], unique)
        result = []
        for n in report:
            if n["type"] == "paragraph":
                text = "".join(t.get("text", "") for t in n.get("content", [])).strip()
                if not text or (not result and re.fullmatch(r"(Stiftungsfest|Sommerfest|Stiftungstreffen) .{1,40}", text)):
                    continue
            result.append(n)
        result.extend(old.values())
        doc = group_images(dict(type="doc", content=result))
        if not any(n["type"] == "paragraph" for n in result) or source(doc):
            raise ValueError(f"Incomplete report {pid}")
        versions.save(event, dict(version=row.version, content=doc, autosave=True), row)
        workflow.transition(event, "publish", row)
        workflow.touch(event.publication)
        event.publication.version += 1
        db.session.commit()
    except Exception:
        db.session.rollback()
        for obj in uploaded:
            obj.delete()
        raise
    print(f"Event {pid}: {len(result)} blocks, {len(uploaded)} new media", flush=True)


def run():
    """Import only existing German language releases from the archive bundle."""
    with create_app().test_request_context(), tempfile.TemporaryFile() as stream:
        shutil.copyfileobj(sys.stdin.buffer, stream)
        actor = db.session.scalars(db.select(User).where(User.roles.any(Role.is_system), User.active)).unique().one()
        if not login_user(actor) or not all(actor.has_permission(p) for p in
                ("event.update", "event.publish", "media.create", "media.read")):
            raise RuntimeError("Missing import permissions")
        ids = db.session.scalars(db.select(Event.publication_id).join(
            PublicationTranslation, Event.publication_id == PublicationTranslation.publication_id
        ).where(PublicationTranslation.language_code == "de").order_by(Event.publication_id)).all()
        with ZipFile(stream) as bundle:
            pages = json.loads(bundle.read("pages.json"))
            for pid in ids:
                merge(bundle, pages, pid, actor)


if __name__ == "__main__":
    run()
