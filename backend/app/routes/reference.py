from flask import Blueprint, request
from flask_security import current_user
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import Forbidden, HTTPException

from ..extensions import db
from ..models import Church, Country, Language, ScholarshipRecipient
from ..permissions import Permission
from ..security import authenticated, requires
from ..services import reference as service

reference = Blueprint("reference", __name__)


@reference.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


@reference.errorhandler(HTTPException)
def error(exc):
    db.session.rollback()
    return {"error": exc.description}, exc.code


@reference.errorhandler(IntegrityError)
def conflict(exc):
    db.session.rollback()
    if request.method == "DELETE":
        return {"error": "record_in_use"}, 409
    if request.path.startswith(("/api/churches", "/api/scholarship-recipients")):
        return {"error": "Reference conflict"}, 409
    return {"error": "duplicate_code"}, 409


@reference.get("/languages")
@authenticated
def languages():
    include_inactive = request.args.get("include_inactive", "").lower() == "true"
    if include_inactive and not current_user.has_permission(Permission.LANGUAGES_READ):
        raise Forbidden()
    return service.listing(Language, editor=not include_inactive)


@reference.get("/countries")
@requires(Permission.COUNTRIES_READ)
def countries():
    return service.listing(Country)


@reference.get("/countries/<int:country_id>")
@requires(Permission.COUNTRIES_READ)
def read_country(country_id):
    return service.serialize(service.lookup(Country, country_id))


@reference.post("/countries")
@requires(Permission.COUNTRIES_CREATE)
def create_country():
    return service.save_country(request.get_json()), 201


@reference.patch("/countries/<int:country_id>")
@requires(Permission.COUNTRIES_UPDATE)
def update_country(country_id):
    return service.save_country(request.get_json(), country_id)


@reference.delete("/countries/<int:country_id>")
@requires(Permission.COUNTRIES_DELETE)
def delete_country(country_id):
    service.remove(Country, country_id)
    return "", 204


@reference.get("/languages/<code>")
@requires(Permission.LANGUAGES_READ)
def read_language(code):
    return service.serialize(service.lookup(Language, code))


@reference.post("/languages")
@requires(Permission.LANGUAGES_CREATE)
def create_language():
    return service.save_language(request.get_json()), 201


@reference.patch("/languages/<code>")
@requires(Permission.LANGUAGES_UPDATE)
def update_language(code):
    return service.save_language(request.get_json(), code)


@reference.delete("/languages/<code>")
@requires(Permission.LANGUAGES_DELETE)
def delete_language(code):
    service.remove(Language, code)
    return "", 204


@reference.put("/languages/order")
@requires(Permission.LANGUAGES_UPDATE)
def reorder_languages():
    service.reorder_languages(request.get_json()["codes"])
    return "", 204


@reference.get("/churches")
@requires(Permission.CHURCHES_READ)
def list_churches():
    return service.listing(Church)


@reference.get("/churches/<int:ident>")
@requires(Permission.CHURCHES_READ)
def read_church(ident):
    return service.serialize(service.lookup(Church, ident))


@reference.post("/churches")
@requires(Permission.CHURCHES_CREATE)
def create_church():
    return service.save_directory(Church, request.get_json()), 201


@reference.patch("/churches/<int:ident>")
@requires(Permission.CHURCHES_UPDATE)
def update_church(ident):
    return service.save_directory(Church, request.get_json(), ident)


@reference.delete("/churches/<int:ident>")
@requires(Permission.CHURCHES_DELETE)
def delete_church(ident):
    service.remove(Church, ident)
    return "", 204


@reference.get("/scholarship-recipients")
@requires(Permission.SCHOLARSHIP_RECIPIENTS_READ)
def list_recipients():
    return service.listing(ScholarshipRecipient)


@reference.get("/scholarship-recipients/<int:ident>")
@requires(Permission.SCHOLARSHIP_RECIPIENTS_READ)
def read_recipient(ident):
    return service.serialize(service.lookup(ScholarshipRecipient, ident))


@reference.post("/scholarship-recipients")
@requires(Permission.SCHOLARSHIP_RECIPIENTS_CREATE)
def create_recipient():
    return service.save_directory(ScholarshipRecipient, request.get_json()), 201


@reference.patch("/scholarship-recipients/<int:ident>")
@requires(Permission.SCHOLARSHIP_RECIPIENTS_UPDATE)
def update_recipient(ident):
    return service.save_directory(ScholarshipRecipient, request.get_json(), ident)


@reference.delete("/scholarship-recipients/<int:ident>")
@requires(Permission.SCHOLARSHIP_RECIPIENTS_DELETE)
def delete_recipient(ident):
    service.remove(ScholarshipRecipient, ident)
    return "", 204
