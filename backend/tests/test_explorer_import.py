from flask import g
import pytest
from werkzeug.exceptions import BadRequest, Conflict, UnsupportedMediaType

from app.extensions import db
from app.models import ExplorerAccess, ExplorerNode, ExplorerVersion, User
from app.cli.explorer_import import AccessChanged, import_entry, known_files, review_entry, review_index
from .test_auth import admin
from .test_media_api import api
from .test_explorer import drive


def test_internal_import_is_private_and_repeatable(drive):
    with drive.application.test_request_context("/"):
        g._login_user = db.session.get(User, 1)
        assert import_entry(["Team"], None) == "folders"
        assert import_entry(["Team", "test.txt"], b"test") == "files"
        assert known_files() == {("Team", "test.txt")}
        assert import_entry(["Team", "test.txt"], b"test") == "existing"
        assert ExplorerVersion.query.count() == 1
        root = ExplorerNode.query.filter_by(name="Intern").one()
        assert not root.inherit and root.parent_id == "root"
        with pytest.raises(Conflict):
            import_entry(["Team", "test.txt"], b"diff")
        with pytest.raises(BadRequest):
            import_entry(["..", "bad.txt"], b"bad")
        with pytest.raises(UnsupportedMediaType):
            import_entry(["file.exe"], b"test")
        db.session.add(ExplorerAccess(node_id=root.id, user_id=1, permissions=["read"]))
        db.session.commit()
        with pytest.raises(Conflict):
            import_entry(["secret.txt"], b"private")
        approved = (root.id, root.revision)
        assert import_entry(["Team", "new.txt"], b"new", approved) == "files"
        root.revision += 1
        db.session.commit()
        with pytest.raises(AccessChanged):
            import_entry(["Team", "later.txt"], b"later", approved)


def test_review_only_classifies_entries(drive):
    with drive.application.test_request_context("/"):
        g._login_user = db.session.get(User, 1)
        import_entry(["Team", "test.txt"], b"test")
        index = review_index()
        assert review_entry(index, {"parts": ["Team"], "folder": True}) == "existing"
        assert review_entry(index, {"parts": ["Team"]}) == "type_conflict"
        assert review_entry(index, {"parts": ["Team", "TEST.txt"]}) == "case_conflict"
        assert review_entry(index, {"parts": ["a.pdf"], "data": ""}) == "empty"
        assert review_entry(index, {"parts": ["a.pdf"], "data": "YWJj"}) == "pdf_header"
        assert review_entry(index, {"parts": ["a.txt"], "data": "YWJj"}) == "available"
        assert ExplorerVersion.query.count() == 1


def test_repair_revalidates_and_compares(drive):
    import base64
    import io
    from pypdf import PdfWriter
    from app.cli.explorer_import import repair_entry

    with drive.application.test_request_context("/"):
        g._login_user = db.session.get(User, 1)
        import_entry(["test.txt"], b"abc")
        root = ExplorerNode.query.filter_by(name="Intern").one()
        approved = (root.id, root.revision)
        index = review_index()
        assert repair_entry(index, {"parts": ["TEST.txt"], "data": "YWJj"}, approved) == "duplicate"
        out = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        writer.write(out)
        entry = {"parts": ["a.pdf"], "data": base64.b64encode(b" " + out.getvalue()).decode()}
        assert repair_entry(index, entry, approved) == "repaired"
        assert ExplorerVersion.query.count() == 2
