from openapi_core import OpenAPI
from openapi_spec_validator import validate
from openapi_spec_validator.readers import read_from_filename

from app import create_app
from app.security import public
from app.validation import SPEC


def test_spec():
    schema, uri = read_from_filename(str(SPEC))
    validate(schema, base_uri=uri)
    OpenAPI.from_file_path(str(SPEC))


def test_missing_spec_blocks_requests(client, tmp_path):
    client.application.config["OPENAPI_PATH"] = tmp_path / "missing.yaml"
    assert client.get("/api/health").status_code == 503


def test_request_validation(tmp_path):
    spec = tmp_path / "api.yaml"
    spec.write_text("""
openapi: 3.0.3
info: {title: Test, version: '1'}
paths:
  /api/items:
    post:
      parameters:
        - name: limit
          in: query
          required: true
          schema: {type: integer, minimum: 1}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [name]
              properties:
                name: {type: string}
      responses:
        '201': {description: Created}
""")
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "OPENAPI_PATH": spec,
                      "WTF_CSRF_ENABLED": False})
    calls = []

    @app.post("/api/items")
    @public
    def create_item():
        calls.append(True)
        return {}, 201

    client = app.test_client()
    url = "/api/items?limit=1"
    assert client.get("/api/health").status_code == 404
    assert client.post("/api/items", json={"name": "ok"}).status_code == 400
    assert client.post(url, json={}).status_code == 400
    assert client.post(url, json={"name": 1}).status_code == 400
    assert client.post(url, data="{", content_type="application/json").status_code == 400
    assert not calls
    assert client.post(url, json={"name": "ok"}).status_code == 201
    assert calls == [True]
