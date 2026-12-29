from flask import Blueprint
from ..security import public

main = Blueprint("main", __name__)


@main.get("/health")
@public
def health():
    return {"status": "ok"}
