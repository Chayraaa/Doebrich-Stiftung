from functools import lru_cache
from pathlib import Path

from flask import request
from openapi_core import OpenAPI
from openapi_core.contrib.flask import FlaskOpenAPIRequest
from openapi_core.exceptions import OpenAPIError
from openapi_core.templating.paths.exceptions import OperationNotFound, PathNotFound


SPEC = Path(__file__).resolve().parents[2] / "openapi" / "openapi.yaml"


class APIRequest(FlaskOpenAPIRequest):
    @property
    def method(self):
        # Flask dispatches HEAD to the GET handler by default.
        return "get" if self.request.method == "HEAD" else super().method


def init_validation(app):
    app.config.setdefault("OPENAPI_PATH", SPEC)

    @lru_cache(maxsize=1)
    def load_api():
        return OpenAPI.from_file_path(str(app.config["OPENAPI_PATH"]))

    @app.before_request
    def validate_request():
        rule = request.url_rule
        if rule is None or not (rule.rule == "/api" or rule.rule.startswith(("/api/", "/media/"))):
            return
        if request.method == "OPTIONS" and rule.provide_automatic_options:
            return

        try:
            api = load_api()
        except Exception:
            app.logger.exception("Cannot load OpenAPI specification")
            return {"error": "API specification unavailable"}, 503

        try:
            api.validate_request(APIRequest(request))
        except PathNotFound:
            return {"error": "Unknown API path"}, 404
        except OperationNotFound:
            return {"error": "Operation not allowed"}, 405
        except OpenAPIError:
            return {"error": "Request does not match the API specification"}, 400
