"""Local-only import of files from a signed-in browser, without browser credentials."""
import base64
import hashlib
import io
import json
import sys

import click
from flask import current_app, g
from werkzeug.datastructures import FileStorage
from werkzeug.exceptions import BadRequest, Conflict, UnsupportedMediaType

from ..extensions import db
from ..models import ExplorerNode, Role, User
from ..services import explorer_storage as storage
from ..services.explorer import Directory, ROOT, clean_name, record


class AccessChanged(Exception):
    """The approved destination has changed during import."""


def import_entry(parts, payload, approved_root=None):
    """Add one entry under a private Intern folder, keeping existing files intact."""
    if not isinstance(parts, list) or not parts or len(parts) > 62:
        raise BadRequest()
    names = [clean_name(part) for part in parts]
    if payload is not None:
        file = FileStorage(stream=io.BytesIO(payload), filename=names[-1])
        _, size, mime = storage.inspect(file)
    tree = Directory(write=True, import_path=["Intern", *names])
    if not tree.full:
        raise BadRequest()
    parent = tree.nodes[ROOT]
    for depth, name in enumerate(["Intern", *names]):
        folder = depth < len(names) or payload is None
        existing = next((child for child in tree.children[parent.id]
                         if child.name.casefold() == name.casefold() and not child.deleted_at), None)
        approved = depth == 0 and approved_root is not None
        if approved and (not existing or (existing.id, existing.revision) != approved_root
                         or existing.inherit):
            raise AccessChanged()
        if existing:
            if (existing.folder != folder or existing.name != name or (tree.rules[existing.id] and not approved)
                    or (depth == 0 and existing.inherit)):
                raise Conflict()
            if not folder:
                version = tree.versions[existing.id]
                if version.size != size:
                    raise Conflict()
                stream = storage.get_explorer_bucket().Object(version.object_key).get()["Body"]
                try:
                    if hashlib.sha256(stream.read()).digest() != hashlib.sha256(payload).digest():
                        raise Conflict()
                finally:
                    stream.close()
                return "existing"
            if depth == len(names):
                return "existing"
            parent = existing
            continue
        node = tree.create(parent, name, folder)
        if not folder:
            storage.store(node, size, mime, stream=file.stream, action="upload")
            return "files"
        if depth == 0:
            node.inherit = False
        record(node, "create_folder")
        parent = node
    db.session.commit()
    return "folders"


def known_files():
    """Index existing paths for a missing-only retry without transferring any contents."""
    tree = Directory()
    files = set()
    for node in tree.nodes.values():
        if node.folder or node.deleted_at:
            continue
        ancestors = list(tree.ancestors(node))
        if any(p.deleted_at for p in ancestors):
            continue
        path = [p.name for p in reversed(ancestors) if p.id != ROOT]
        if path and path[0] == "Intern":
            files.add((*path[1:], node.name))
    db.session.rollback()
    return files


def review_index():
    """Index active paths by case-insensitive name without exposing them to the caller."""
    tree = Directory()
    index = {}
    for node in tree.nodes.values():
        parents = list(tree.ancestors(node))
        if node.deleted_at or any(p.deleted_at for p in parents):
            continue
        path = [p.name for p in reversed(parents) if p.id != ROOT]
        if path and path[0] == "Intern":
            parts = (*path[1:], node.name)
            version = tree.versions.get(node.id)
            index[tuple(s.casefold() for s in parts)] = (parts, node.folder, version.object_key if version else None)
    db.session.rollback()
    return index


def review_entry(index, entry):
    """Classify a missing source entry without saving any data."""
    parts = tuple(clean_name(s) for s in entry["parts"])
    match = index.get(tuple(s.casefold() for s in parts))
    if match:
        if match[1] != entry.get("folder", False):
            return "type_conflict"
        return "existing" if match[0] == parts else "case_conflict"
    if "data" not in entry:
        return "missing"
    data = base64.b64decode(entry["data"], validate=True)
    if not data:
        return "empty"
    try:
        storage.inspect(FileStorage(stream=io.BytesIO(data), filename=parts[-1]))
    except (BadRequest, UnsupportedMediaType):
        if parts[-1].lower().endswith(".pdf"):
            from pypdf import PdfReader
            if not data.startswith(b"%PDF-"):
                return "pdf_header"
            try:
                reader = PdfReader(io.BytesIO(data), strict=False)
                if reader.is_encrypted:
                    return "pdf_encrypted"
                return "pdf_strict" if reader.pages else "pdf_empty"
            except Exception:
                return "pdf_invalid"
        return "format"
    return "available"


def rebuild_pdf(data):
    """Rewrite a readable unsigned PDF and verify its page content streams."""
    from pypdf import PdfReader, PdfWriter

    def fingerprint(reader):
        for page in reader.pages:
            content = page.get_contents()
            yield hashlib.sha256(content.get_data() if content is not None else b"").digest()

    reader = PdfReader(io.BytesIO(data), strict=False)
    if reader.is_encrypted or not reader.pages or b"/ByteRange" in data:
        return None
    if any(field.get("/FT") == "/Sig" for field in (reader.get_fields() or {}).values()):
        return None
    before = list(fingerprint(reader))
    out = io.BytesIO()
    PdfWriter(clone_from=reader).write(out)
    out.seek(0)
    if before != list(fingerprint(PdfReader(out, strict=True))):
        return None
    return out.getvalue()


def repair_entry(index, entry, approved_root):
    """Compare case collisions and import only repaired, revalidated missing PDFs."""
    reason = review_entry(index, entry)
    if "data" not in entry:
        return reason
    data = base64.b64decode(entry["data"], validate=True)
    if reason == "case_conflict":
        key = tuple(clean_name(s).casefold() for s in entry["parts"])
        stream = storage.get_explorer_bucket().Object(index[key][2]).get()["Body"]
        try:
            same = hashlib.sha256(stream.read()).digest() == hashlib.sha256(data).digest()
            return "duplicate" if same else "different"
        finally:
            stream.close()
    if reason == "pdf_header":
        if data.startswith((b"PK\x03\x04", b"\xd0\xcf\x11\xe0")):
            return "office_container"
        if data.startswith((b"\xff\xd8\xff", b"\x89PNG")):
            return "image"
        data = data.removeprefix(b"\xef\xbb\xbf").lstrip()
        if not data.startswith(b"%PDF-"):
            return reason
    elif reason not in ("pdf_strict", "pdf_invalid"):
        return reason
    try:
        result = rebuild_pdf(data)
    except Exception:
        return "repair_failed"
    if not result:
        return "repair_skipped"
    status = import_entry(entry["parts"], result, approved_root)
    return "repaired" if status == "files" else status


def run_import(shared_revision=None, review=False, repair=False):
    """Receive one record at a time from the local importer and return only status codes."""
    if current_app.config["S3_ENDPOINT_URL"] != "http://s3:8333":
        raise click.ClickException("Only local Compose storage is supported.")
    with current_app.test_request_context("/"):
        admins = db.session.scalars(db.select(User).filter_by(active=True)
                                    .where(User.roles.any(Role.is_system))).unique().all()
        if len(admins) != 1:
            raise click.ClickException("Expected a single active system administrator.")
        g._login_user = admins[0]
        approved_root = None
        if shared_revision is not None:
            root = ExplorerNode.query.filter_by(parent_id=ROOT, name="Intern", folder=True,
                                                inherit=False, deleted_at=None, revision=shared_revision).one_or_none()
            if not root:
                raise click.ClickException("Destination changed.")
            approved_root = (root.id, root.revision)
        db.session.rollback()
        if repair and (review or not approved_root):
            raise click.ClickException("Repair requires an approved revision and excludes review.")
        existing = review_index() if review or repair else None
        limit = current_app.config["EXPLORER_MAX_UPLOAD_MB"] * 1024**2
        print(json.dumps({"limit": limit, "extensions": sorted(storage.extensions())}), flush=True)
        for line in sys.stdin.buffer:
            try:
                entry = json.loads(line)
                if repair:
                    print(repair_entry(existing, entry, approved_root), flush=True)
                    continue
                if review:
                    print(review_entry(existing, entry), flush=True)
                    continue
                if entry.get("check"):
                    if existing is None:
                        existing = known_files()
                    key = tuple(clean_name(part) for part in entry["parts"])
                    print("existing" if key in existing else "missing", flush=True)
                    continue
                data = base64.b64decode(entry["data"], validate=True) if "data" in entry else None
                status = import_entry(entry["parts"], data, approved_root)
            except AccessChanged:
                print("access_changed", flush=True)
                return
            except Conflict:
                status = "conflicts"
            except (BadRequest, UnsupportedMediaType):
                status = "unsupported"
            except Exception:
                status = "errors"
            finally:
                db.session.rollback()
            print(status, flush=True)
