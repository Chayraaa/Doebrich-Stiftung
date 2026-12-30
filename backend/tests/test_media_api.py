from io import BytesIO
from urllib.parse import parse_qs, urlsplit

import av
import pytest
from moto import mock_aws
from PIL import Image
from pypdf import PdfWriter

from app.extensions import db
from app.models import Role
from app.services.storage import get_media_bucket, get_explorer_bucket
from .test_auth import admin, login


def image():
    stream = BytesIO()
    Image.new("RGB", (4, 3)).save(stream, "PNG")
    return stream.getvalue()


@pytest.fixture
def api(admin):
    app = admin.application
    app.config.update(S3_ENDPOINT_URL="https://s3.amazonaws.com", S3_PUBLIC_ENDPOINT_URL=None,
                      S3_MEDIA_BUCKET="test-media", S3_EXPLORER_BUCKET="test-explorer",
                      S3_ACCESS_KEY="testing", S3_SECRET_KEY="testing", S3_REGION="us-east-1",
                      S3_PRESIGNED_URL_TTL_SECONDS=90)
    with mock_aws():
        with app.app_context():
            get_media_bucket().create()
            get_explorer_bucket().create()
        admin.environ_base["HTTP_X_CSRF_TOKEN"] = login(admin).json["csrf_token"]
        yield admin


def upload(api, **fields):
    return api.post("/api/media", data={"file": (BytesIO(image()), "test.png"), **fields})


def test_video_upload(api):
    data = BytesIO()
    with av.open(data, "w", format="mp4") as movie:
        stream = movie.add_stream("libx264", rate=24)
        stream.codec_context.width = stream.codec_context.height = 32
        frame = av.VideoFrame.from_image(Image.new("RGB", (32, 32)))
        movie.mux(stream.encode(frame))
        movie.mux(stream.encode())
    data.seek(0)
    response = upload(api, file=(data, "film.mp4"))
    assert response.status_code == 201
    item = response.json
    assert (item["width"], item["height"], item["mime_type"]) == (32, 32, "video/mp4")
    assert api.get(item["urls"]["preview"]).status_code == 302
    assert upload(api, file=(BytesIO(image()), "fake.mp4")).status_code == 415
    assert upload(api, file=(BytesIO(b"\x00\x00\x00\x14ftypisom"), "broken.mp4")).status_code == 415


def test_lifecycle(api):
    response = upload(api, alt_text="Foto", copyright="Anna")
    assert response.status_code == 201, response.json
    item = response.json
    assert (item["width"], item["height"], item["mime_type"]) == (4, 3, "image/png")
    assert item["alt_text"] == "Foto" and "object_key" not in item
    assert api.get("/api/media?limit=1").json["items"] == [item]
    path = response.location
    assert api.get(path).json == item
    assert api.patch(path, json={"object_key": "test-explorer"}).status_code == 400
    assert api.patch(path, json={"alt_text": "Neu"}).json["alt_text"] == "Neu"
    for action, url in item["urls"].items():
        result = api.get(url)
        assert result.status_code == 302 and result.cache_control.no_store
        parsed = urlsplit(result.location)
        assert parsed.path.startswith("/test-media/media/")
        query = parse_qs(parsed.query)
        assert query["X-Amz-Expires"] == ["90"]
        mode = "attachment" if action == "download" else "inline"
        assert query["response-content-disposition"][0].startswith(mode)
    assert api.delete(path).status_code == 204
    assert api.get(path).status_code == 404
    with api.application.app_context():
        assert not list(get_media_bucket().objects.all())
        assert not list(get_explorer_bucket().objects.all())


def test_formats(api):
    assert upload(api, file=(BytesIO(b"fake"), "test.jpg")).status_code == 415
    assert upload(api, bucket="test-explorer").status_code == 400
    pdf = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.write(pdf)
    pdf.seek(0)
    response = upload(api, file=(pdf, "report.pdf"))
    assert response.status_code == 201
    assert response.json["mime_type"] == "application/pdf"
    url = response.json["urls"]["preview"]
    preview = api.get(url)
    assert preview.status_code == 200 and preview.cache_control.no_store
    assert preview.headers["Content-Disposition"] == "inline"
    assert preview.data.startswith(b"%PDF-") and len(preview.data) == preview.content_length
    assert api.head(url).data == b""
    assert api.application.test_client().get(url).status_code == 401
    download = api.get(response.json["urls"]["download"])
    assert "attachment" in download.location


def test_media_permissions(api):
    def grant(permission):
        with api.application.app_context():
            db.session.scalar(db.select(Role)).permissions = [permission]
            db.session.commit()

    grant("users.create")
    assert upload(api).status_code == 403
    grant("media.create")
    item = upload(api).json
    path = "/api/media/" + str(item["id"])
    assert api.get(path).status_code == 403
    for url in item["urls"].values():
        assert api.get(url).status_code == 403
    grant("media.read")
    assert api.get(path).status_code == 200
    assert api.patch(path, json={"alt_text": "x"}).status_code == 403
    grant("media.update")
    assert api.patch(path, json={"alt_text": "x"}).status_code == 200
    assert api.delete(path).status_code == 403
    grant("media.delete")
    assert api.delete(path).status_code == 204


def test_storage_failure_leaves_metadata_consistent(api):
    path = upload(api).location
    api.application.config["S3_ENDPOINT_URL"] = None
    assert upload(api).status_code == 503
    assert api.delete(path).status_code == 503
    assert len(api.get("/api/media").json["items"]) == 1


def test_referenced_thumbnail_cannot_be_deleted(api):
    from app.models import News, Publication

    response = upload(api)
    with api.application.app_context():
        db.session.execute(db.text("PRAGMA foreign_keys=ON"))
        db.session.add(News(publication=Publication(author_id=response.json["uploaded_by"]),
                            thumbnail_id=response.json["id"]))
        db.session.commit()
    assert api.delete(response.location).status_code == 409
    assert api.get(response.location).status_code == 200
    with api.application.app_context():
        assert len(list(get_media_bucket().objects.all())) == 1


def test_upload_limits(api):
    api.application.config["MEDIA_MAX_UPLOAD_MB"] = 1
    assert upload(api, file=(BytesIO(b"x" * (1024**2 + 1)), "file.pdf")).status_code == 413
    assert upload(api, file=(BytesIO(b"%PDF-1.4"), "broken.pdf")).status_code == 415
    assert upload(api, file=(BytesIO(image()), "image.jpg")).status_code == 415
    assert api.get("/api/media?limit=101").status_code == 400


def test_explorer_object_is_not_accessible_via_media(api):
    with api.application.app_context():
        get_explorer_bucket().put_object(Key="private.pdf", Body=b"private")
    assert upload(api, object_key="private.pdf").status_code == 400
    assert api.get("/media/private.pdf").status_code == 404
    assert api.get("/api/media").json["items"] == []
    with api.application.app_context():
        assert get_explorer_bucket().Object("private.pdf").get()["Body"].read() == b"private"


def test_directory_images(api):
    api.post("/api/countries", json=dict(name="Guatemala", iso_code="GT"))
    image_id = upload(api).json["id"]
    pdf = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.write(pdf)
    pdf.seek(0)
    pdf_id = upload(api, file=(pdf, "report.pdf")).json["id"]
    for path, key, data in [
        ("/api/churches", "logo_id", dict(name="Iglesia")),
        ("/api/scholarship-recipients", "profile_picture_id",
         dict(first_name="Ana", last_name="Luna", scholarship_start="2026-02-01")),
    ]:
        data["country_id"] = 1
        assert api.post(path, json={**data, key: pdf_id}).status_code == 400
        assert api.post(path, json={**data, key: image_id}).json[key] == image_id
        assert api.patch(path + "/1", json={key: None}).json[key] is None
    with api.application.app_context():
        db.session.scalar(db.select(Role)).permissions = ["churches.update"]
        db.session.commit()
    assert api.patch("/api/churches/1", json=dict(logo_id=image_id)).status_code == 403
