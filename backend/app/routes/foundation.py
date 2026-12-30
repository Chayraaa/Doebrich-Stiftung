from flask import Blueprint, request
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import HTTPException

from ..extensions import db
from ..models.Foundation import Foundation, Mandate, TransparencyReport, DonationSettings, FundingSettings, SiteSettings
from ..permissions import Permission
from ..security import public, requires
from ..services import foundation as service

foundation = Blueprint("foundation", __name__)


@foundation.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


@foundation.errorhandler(HTTPException)
@foundation.errorhandler(IntegrityError)
def error(exc):
    db.session.rollback()
    if isinstance(exc, IntegrityError):
        return {"error": "conflict"}, 409
    return {"error": exc.description}, exc.code


@foundation.get("/foundation")
@requires(Permission.FOUNDATION_READ)
def read_foundation():
    return service.list_records(Foundation)


@foundation.put("/foundation")
@requires(Permission.FOUNDATION_UPDATE)
def update_foundation():
    return service.change(Foundation, "foundation", "update", 1, request.get_json())


@foundation.get("/mandates")
@requires(Permission.MANDATES_READ)
def read_mandates():
    return service.list_records(Mandate)


@foundation.post("/mandates")
@requires(Permission.MANDATES_CREATE)
def create_mandates():
    return service.change(Mandate, "mandates", "create", None, request.get_json())


@foundation.put("/mandates/<int:id>")
@requires(Permission.MANDATES_UPDATE)
def update_mandates(id):
    return service.change(Mandate, "mandates", "update", id, request.get_json())


@foundation.delete("/mandates/<int:id>")
@requires(Permission.MANDATES_DELETE)
def delete_mandates(id):
    return service.change(Mandate, "mandates", "delete", id, {"version": int(request.args["version"])})


@foundation.get("/transparency")
@requires(Permission.TRANSPARENCY_READ)
def read_transparency():
    return service.list_records(TransparencyReport)


@foundation.post("/transparency")
@requires(Permission.TRANSPARENCY_CREATE)
def create_transparency():
    return service.change(TransparencyReport, "transparency", "create", None, request.get_json())


@foundation.put("/transparency/<int:year>")
@requires(Permission.TRANSPARENCY_UPDATE)
def update_transparency(year):
    return service.change(TransparencyReport, "transparency", "update", year, request.get_json())


@foundation.delete("/transparency/<int:year>")
@requires(Permission.TRANSPARENCY_DELETE)
def delete_transparency(year):
    return service.change(TransparencyReport, "transparency", "delete", year, {"version": int(request.args["version"])})


@foundation.post("/transparency/<int:year>/publish")
@requires(Permission.TRANSPARENCY_PUBLISH)
def publish_transparency(year):
    return service.change(TransparencyReport, "transparency", "publish", year, request.get_json())


@foundation.post("/transparency/<int:year>/unpublish")
@requires(Permission.TRANSPARENCY_PUBLISH)
def unpublish_transparency(year):
    return service.change(TransparencyReport, "transparency", "unpublish", year, request.get_json())


@foundation.get("/public/foundation")
@public
def public_foundation():
    return service.website()


@foundation.get("/donations")
@requires(Permission.DONATIONS_READ)
def read_donations():
    return service.list_records(DonationSettings)


@foundation.put("/donations")
@requires(Permission.DONATIONS_UPDATE)
def update_donations():
    return service.change(DonationSettings, "donations", "update", 1, request.get_json())


@foundation.get("/funding")
@requires(Permission.FUNDING_READ)
def read_funding():
    return service.list_records(FundingSettings)


@foundation.put("/funding")
@requires(Permission.FUNDING_UPDATE)
def update_funding():
    return service.change(FundingSettings, "funding", "update", 1, request.get_json())


@foundation.get("/site-settings")
@requires(Permission.SITE_SETTINGS_READ)
def read_site_settings():
    return service.list_records(SiteSettings)


@foundation.put("/site-settings")
@requires(Permission.SITE_SETTINGS_UPDATE)
def update_site_settings():
    return service.change(SiteSettings, "site_settings", "update", 1, request.get_json())
