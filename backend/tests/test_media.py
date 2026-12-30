import pytest
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models import Media


def test_media_metadata(client):
    with client.application.app_context():
        db.create_all()
        uploader = client.application.extensions["security"].datastore.create_user(
            email="editor@example.org", first_name="Test", last_name="Editor"
        )
        values = dict(uploader=uploader, object_key="reports/annual.pdf",
                      original_filename="Jahresbericht.pdf", mime_type="application/pdf",
                      size=2**32)
        document = Media(**values)
        db.session.add(document)
        db.session.commit()
        assert document.uploaded_by == uploader.id
        assert document.created_at and document.size == 2**32
        assert document.width is None and document.height is None

        for invalid in ({}, {"object_key": "a", "size": -1},
                        {"object_key": "b", "width": 0}, {"object_key": "c", "height": -1}):
            db.session.add(Media(**(values | invalid)))
            with pytest.raises(IntegrityError):
                db.session.flush()
            db.session.rollback()
