from botocore.exceptions import BotoCoreError, ClientError
from flask import Response, Blueprint, current_app, redirect, request
from flask_security import current_user
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import HTTPException, NotFound

from ..extensions import db
from ..models import Media
from ..permissions import Permission
from ..security import requires
from ..services import media as service
from ..services.storage import StorageConfigurationError

media = Blueprint("media", __name__)


@media.before_app_request
def prepare_upload():
    if request.endpoint == "media.create":
        # CSRF reads form data before OpenAPI needs the original multipart body.
        request.max_content_length = (current_app.config["MEDIA_MAX_UPLOAD_MB"] + 1) * 1024**2
        request.get_data(cache=True)


@media.after_request
def prevent_caching(response):
    response.cache_control.no_store = True
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@media.errorhandler(HTTPException)
def invalid_request(exc):
    return {"error": exc.name}, exc.code


@media.errorhandler(BotoCoreError)
@media.errorhandler(ClientError)
@media.errorhandler(StorageConfigurationError)
def unavailable(exc):
    db.session.rollback()
    return {"error": "Media storage unavailable"}, 503


def find(media_id, lock=False):
    item = db.session.get(Media, media_id, with_for_update=lock or None)
    if item is None:
        raise NotFound()
    return item


@media.post("/api/media")
@requires(Permission.MEDIA_CREATE)
def create():
    if (set(request.files) != {"file"} or len(request.files.getlist("file")) != 1
            or set(request.form) - {"alt_text", "copyright"}
            or any(len(request.form.getlist(key)) != 1 for key in request.form)):
        return {"error": "Expected one file and optional metadata"}, 400
    result = service.create(request.files["file"], current_user.id, request.form.to_dict())
    return result, 201, {"Location": f"/api/media/{result['id']}"}


@media.get("/api/media")
@requires(Permission.MEDIA_READ)
def list_media():
    query = db.select(Media).order_by(Media.id.desc()).limit(request.args.get("limit", 30, int))
    if request.args.get("pdf") == "true":
        query = query.where(Media.mime_type == "application/pdf")
    if query_text := request.args.get("q"):
        query = query.where(Media.original_filename.icontains(query_text, autoescape=True))
    query = query.offset(request.args.get("offset", 0, int))
    return {"items": [service.describe(item) for item in db.session.scalars(query)]}


@media.get("/api/media/<int:media_id>")
@requires(Permission.MEDIA_READ)
def read(media_id):
    return service.describe(find(media_id))


@media.patch("/api/media/<int:media_id>")
@requires(Permission.MEDIA_UPDATE)
def update(media_id):
    return service.update(find(media_id, lock=True), request.get_json())


@media.delete("/api/media/<int:media_id>")
@requires(Permission.MEDIA_DELETE)
def delete(media_id):
    try:
        service.delete(find(media_id, lock=True))
    except IntegrityError:
        db.session.rollback()
        return {"error": "Media is still in use"}, 409
    return "", 204


@media.get("/media/<int:media_id>/thumbnail")
@requires(Permission.MEDIA_READ)
def thumbnail(media_id):
    return Response(service.thumbnail(find(media_id)), mimetype="image/webp")


@media.get("/media/<int:media_id>")
@requires(Permission.MEDIA_READ)
def content(media_id):
    return redirect(service.link(find(media_id), method=request.method))


@media.get("/api/media/<int:media_id>/preview")
@requires(Permission.MEDIA_READ)
def preview(media_id):
    item = find(media_id)
    if item.mime_type != "application/pdf":
        return redirect(service.link(item, method=request.method))
    # PDF.js reads bytes on our origin, independent of the bucket's CORS settings.
    response = Response(mimetype="application/pdf")
    if request.method != "HEAD":
        stream = service.open_pdf(item)
        response.response = stream.iter_chunks(chunk_size=65536)
        response.call_on_close(stream.close)
    response.headers["Content-Disposition"] = "inline"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.content_length = item.size
    return response


@media.get("/media/<int:media_id>/download")
@requires(Permission.MEDIA_READ)
def download(media_id):
    return redirect(service.link(find(media_id), download=True, method=request.method))
