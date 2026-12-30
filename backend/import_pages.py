"""One-time, repeatable import of public archive pages into German editorial pages."""
import json
import shutil
import sys
import tempfile
from pathlib import PurePosixPath
from zipfile import ZipFile

from flask_login import login_user
from werkzeug.datastructures import FileStorage

from app.services.publications.galleries import group_images
from app import create_app
from app.extensions import db
from app.models import Media, Page, Publication, User, Role
from app.services.media import inspect_file
from app.services.publications import versions, workflow
from app.services.storage import get_media_bucket


def blocks(nodes, attachment):
    """Translate archived paragraphs, formatting, tables and full-size pictures into Tiptap."""
    result, line = [], []

    def flush():
        if line:
            result.append(dict(type="paragraph", content=line.copy()))
            line.clear()

    def visit(node, marks):
        if isinstance(node, str):
            if node:
                line.append(dict(type="text", text=node, marks=marks))
            return
        tag, *args = node
        if tag == "hr":
            flush()
            result.append(dict(type="horizontalRule"))
            return
        if tag == "br":
            flush()
            return
        if tag in ("a", "file", "img") and args[0].startswith("/archiv/"):
            flush()
            label = ""
            if tag == "a":
                label = "".join(x for x in args[1] if isinstance(x, str)).strip()
            media = attachment(args[0], label)
            if not result or result[-1] != media:
                result.append(media)
            return
        if tag == "table":
            flush()
            rows = []
            for _, cells in args[0]:
                content = [dict(type="tableCell", content=blocks(children, attachment) or
                                [dict(type="paragraph")]) for _, children in cells]
                rows.append(dict(type="tableRow", content=content))
            result.append(dict(type="table", content=rows))
            return
        if tag == "a":
            marks = [*marks, dict(type="link", attrs={"href": args[0]})]
        elif tag in ("b", "strong", "i", "em"):
            marks = [*marks, dict(type="bold" if tag in ("b", "strong") else "italic")]
        elif tag not in ("p", "h1", "ul", "ol", "li"):
            raise ValueError(f"Unknown archive element {tag}")
        if tag in ("p", "h1", "li"):
            flush()
        for child in args[-1]:
            visit(child, marks)
        if tag == "h1" and line:
            result.append(dict(type="heading", attrs={"level": 2}, content=line.copy()))
            line.clear()
        if tag in ("p", "li"):
            flush()

    for node in nodes:
        visit(node, [])
    flush()
    return result


def import_page(bundle, key, page, actor):
    """Publish a previously missing page with its own media and revision history."""
    if db.session.scalar(db.select(Page).filter_by(identifier=key)):
        print("Already present:", key, flush=True)
        return
    uploaded, cache = [], {}
    bucket = get_media_bucket()

    def attachment(path, label):
        if path not in cache:
            suffix = PurePosixPath(path).suffix
            name = (label or page["title"] + " " + str(len(cache) + 1)).replace("/", "-")
            if not name.lower().endswith(suffix):
                name += suffix
            with bundle.open(path.lstrip("/")) as src, tempfile.TemporaryFile() as stream:
                shutil.copyfileobj(src, stream)
                stream.seek(0)
                data = inspect_file(FileStorage(stream, filename=name), limit_mb=250)
                item = Media(**data, uploaded_by=actor.id)
                db.session.add(item)
                db.session.flush()
                obj = bucket.Object(item.object_key)
                obj.put(Body=stream, ContentType=item.mime_type, CacheControl="private, no-store")
                uploaded.append(obj)
                cache[path] = item
        item = cache[path]
        image = item.mime_type.startswith("image/")
        display = "embed" if image or item.mime_type == "video/mp4" or key.startswith("transparenz/") else "preview"
        return dict(type="image" if image else "file",
                    attrs=dict(mediaId=item.id, name=item.original_filename,
                               mimeType=item.mime_type, display=display))

    try:
        document = group_images(dict(type="doc", content=blocks(page["body"], attachment)))
        detail = Page(identifier=key, publication=Publication(author_id=actor.id))
        db.session.add(detail)
        with db.session.no_autoflush:
            translation = versions.save(detail, dict(language_code="de", title=page["title"],
                                                      content=document, autosave=True))
        workflow.transition(detail, "publish", translation)
        db.session.commit()
    except Exception:
        db.session.rollback()
        for obj in uploaded:
            obj.delete()
        raise
    print("Imported:", key, len(uploaded), flush=True)


def run():
    """Read the selected public entries from the host-side archive exporter."""
    with create_app().test_request_context(), tempfile.TemporaryFile() as stream:
        shutil.copyfileobj(sys.stdin.buffer, stream)
        actor = db.session.scalars(db.select(User).where(User.roles.any(Role.is_system), User.active)).unique().one()
        if not actor or not login_user(actor) or not all(actor.has_permission(p) for p in
                ("page.create", "page.publish", "media.create", "media.read")):
            raise RuntimeError("Configured administrator lacks publishing permissions")
        with ZipFile(stream) as bundle:
            pages = json.loads(bundle.read("pages.json"))
            for key, page in pages.items():
                import_page(bundle, key, page, actor)


if __name__ == "__main__":
    run()
