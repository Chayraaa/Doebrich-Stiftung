from pathlib import PurePath
from urllib.parse import quote

from botocore.exceptions import BotoCoreError, ClientError
from flask import Blueprint, Response, current_app, request
from flask_security import current_user
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import BadRequest, Forbidden, HTTPException, RequestedRangeNotSatisfiable

from ..extensions import db
from ..permissions import Permission
from ..security import requires
from ..services import explorer_storage as storage
from ..services.explorer import Directory, record
from ..services.storage import get_explorer_bucket, StorageConfigurationError

explorer = Blueprint("explorer", __name__, url_prefix="/api/explorer")
read = requires(Permission.EXPLORER_READ)


@explorer.before_app_request
def limit_upload():
    if request.endpoint == "explorer.upload":
        request.max_content_length = (current_app.config["EXPLORER_MAX_UPLOAD_MB"] + 1) * 1024**2
        request.get_data(cache=True)


@explorer.after_request
def private(response):
    response.cache_control.no_store = True
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@explorer.errorhandler(HTTPException)
def invalid(exc):
    return {"error": exc.description}, exc.code


@explorer.errorhandler(IntegrityError)
def conflict(exc):
    db.session.rollback()
    return {"error": "acl_changed"}, 409


@explorer.errorhandler(BotoCoreError)
@explorer.errorhandler(ClientError)
@explorer.errorhandler(StorageConfigurationError)
def unavailable(exc):
    db.session.rollback()
    return {"error": "Storage unavailable"}, 503


@explorer.get("")
@read
def index():
    return dict(items=Directory().listing(), extensions=sorted(storage.extensions()),
                max_mb=current_app.config["EXPLORER_MAX_UPLOAD_MB"])


@explorer.post("/<ident>/folders")
@read
def folder(ident):
    tree = Directory(write=True)
    parent = tree.get(ident, "create_folder", folder=True)
    node = tree.create(parent, request.get_json()["name"], True)
    record(node, "create_folder")
    result = {"id": node.id}
    db.session.commit()
    return result, 201


@explorer.post("/<ident>/upload")
@read
def upload(ident):
    if request.form or set(request.files) != {"file"} or len(request.files.getlist("file")) != 1:
        raise BadRequest()
    file = request.files["file"]
    tree = Directory(write=True)
    target = tree.get(ident)
    action = "upload" if target.folder else "overwrite"
    if action not in tree.rights(target):
        raise Forbidden()
    name, size, mime = storage.inspect(file)
    if target.folder:
        node = tree.create(target, name, False)
    else:
        node = target
        if PurePath(node.name).suffix.lower() != PurePath(name).suffix.lower():
            raise BadRequest("file_extension")
    result = {"id": node.id}
    storage.store(node, size, mime, stream=file.stream, action=action)
    return result, 201


@explorer.post("/actions")
@read
def actions():
    data = request.get_json()
    action = data["action"]
    ids = data["ids"]
    if action in ("rename", "copy") and len(ids) != 1:
        raise BadRequest()
    if action in ("copy", "move") and "destination" not in data:
        raise BadRequest()
    if action == "rename" and "name" not in data:
        raise BadRequest()
    tree = Directory(write=True)
    nodes = [tree.get(i, action, trash=action in ("restore", "purge")) for i in ids]
    if action not in ("restore", "purge") and len({n.parent_id for n in nodes}) != 1:
        raise BadRequest()
    if action == "copy":
        node = nodes[0]
        if node.folder or "download" not in tree.rights(node):
            raise Forbidden()
        target = tree.get(data["destination"], "upload", folder=True)
        copy = tree.create(target, data.get("name", node.name), False)
        if PurePath(copy.name).suffix.lower() != PurePath(node.name).suffix.lower():
            raise BadRequest("file_extension")
        version = tree.versions[node.id]
        storage.store(copy, version.size, version.mime_type, source=version.object_key, action="copy")
    else:
        for node in nodes:
            tree.change(node, action, data)
        db.session.commit()
        if action == "purge":
            storage.remove_pending()
    return "", 204


@explorer.route("/<ident>/access", methods=["GET", "PUT"])
@read
def access(ident):
    if not all(current_user.has_permission(p) for p in (Permission.ROLES_READ, Permission.USERS_READ)):
        raise Forbidden()
    tree = Directory(write=request.method == "PUT")
    node = tree.get(ident, "manage_permissions", folder=True)
    if request.method != "PUT":
        return tree.access(node)
    tree.replace_access(node, request.get_json())
    db.session.commit()
    return "", 204


@explorer.get("/<ident>/content")
@read
def content(ident):
    tree = Directory()
    node = tree.get(ident, "download")
    if node.folder:
        raise BadRequest()
    version = tree.versions[ident]
    mime = version.mime_type
    preview = request.args.get("preview") == "true" and (
        mime.startswith("image/") or mime in ("application/pdf", "video/mp4", "text/plain", "text/csv"))
    if mime == "text/csv" and preview:
        mime = "text/plain"
    size = version.size
    response = Response(mimetype=mime)
    mode = "inline" if preview else "attachment"
    response.headers["Content-Disposition"] = f"{mode}; filename*=UTF-8''{quote(node.name, safe='')}"
    response.headers["Accept-Ranges"] = "bytes"
    options = {}
    if request.headers.get("Range") and request.method == "GET":
        interval = request.range and request.range.range_for_length(size)
        if not interval:
            return RequestedRangeNotSatisfiable(size).get_response()
        start, stop = interval
        options["Range"] = f"bytes={start}-{stop - 1}"
        response.headers["Content-Range"] = f"bytes {start}-{stop - 1}/{size}"
        response.status_code = 206
        size = stop - start
    response.content_length = size
    if request.method == "GET":
        stream = get_explorer_bucket().Object(version.object_key).get(**options)["Body"]
        response.response = stream.iter_chunks(chunk_size=65536)
        response.call_on_close(stream.close)
        if not options or options["Range"].startswith("bytes=0-"):
            record(node, "preview" if preview else "download")
            db.session.commit()
    return response
