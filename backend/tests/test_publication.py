from pathlib import Path

import pytest
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models import Language, Publication, PublicationRevision, PublicationStatus, PublicationTranslation


def test_language_migration(client):
    app = client.application
    runner = app.test_cli_runner()
    directory = Path(__file__).resolve().parents[1] / "migrations"
    result = runner.invoke(args=["db", "upgrade", "-d", str(directory)])
    assert result.exit_code == 0, result.exception
    with app.app_context():
        languages = db.session.scalars(db.select(Language).order_by(Language.sort_order)).all()
        assert [lang.code for lang in languages] == ["de", "es", "en"]
        assert all(lang.active for lang in languages)
        assert languages[0].is_default
        languages[1].is_default = True
        with pytest.raises(IntegrityError):
            db.session.flush()
        db.session.rollback()
        languages[0].active = False
        with pytest.raises(IntegrityError):
            db.session.flush()
        db.session.rollback()
        constraints = db.inspect(db.engine).get_unique_constraints("publication_translation")
        assert any(c["column_names"] == ["publication_id", "language_code"] for c in constraints)
        keys = db.inspect(db.engine).get_foreign_keys("publication_translation")
        assert any(fk["referred_table"] == "language" for fk in keys)


def test_editorial_core(client):
    with client.application.app_context():
        db.create_all()
        db.session.add_all([Language(code="de", name="Deutsch", native_name="Deutsch", is_default=True),
                            Language(code="es", name="Spanisch", native_name="Español")])
        author = client.application.extensions["security"].datastore.create_user(
            email="editor@example.org", first_name="Test", last_name="Editor"
        )
        document = {"type": "doc", "content": [{"type": "paragraph"}]}

        def translation(language):
            return PublicationTranslation(language_code=language, title="Guatemala",
                                          slug="guatemala", content=document)

        de, es = translation("de"), translation("es")
        publication = Publication(author=author, translations=[de, es])
        de.revisions.append(PublicationRevision(author=author, title=de.title, content=document))
        db.session.add_all([publication, Publication(author=author, translations=[translation("de")])])
        db.session.commit()
        assert publication.status is PublicationStatus.DRAFT
        assert publication.published_at is None
        assert publication.created_at and publication.updated_at
        assert not es.revisions
        assert es.language.native_name == "Español"
        assert de.language.is_default
        de.title = "Neu"
        de.content = {"type": "doc", "content": []}
        db.session.commit()
        assert de.revisions[0].content == document
        assert de.revisions[0].title == "Guatemala"
        assert de.revisions[0].author == author

        publication.translations.append(translation("de"))
        with pytest.raises(IntegrityError):
            db.session.flush()
        db.session.rollback()
