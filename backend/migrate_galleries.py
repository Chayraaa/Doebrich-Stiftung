"""Preview gallery conversion or apply it atomically with --apply."""
import argparse

from flask_login import login_user

from app import create_app
from app.extensions import db
from app.models import PublicationTranslation, Role, User
from app.services.publications import details, versions, workflow
from app.services.publications.galleries import group_images


def run(apply):
    """Publish only layout changes on unmodified translations, preserving release dates."""
    actor = db.session.scalars(db.select(User).where(User.roles.any(Role.is_system), User.active)).unique().one()
    if not login_user(actor):
        raise RuntimeError("Missing import account")
    query = db.select(PublicationTranslation).where(PublicationTranslation.published_revision_id.is_not(None))
    candidates = [(t.publication_id, t.language_code, t.published_revision_id)
                  for t in db.session.scalars(query.order_by(PublicationTranslation.publication_id))
                  if group_images(t.published_revision.content) != t.published_revision.content]
    db.session.expire_all()
    count = photos = galleries = 0
    for pid, lang, rid in candidates:
        detail = details.lookup(pid, "update", lock=True)
        pub = detail.publication
        row = versions.find_translation(pub, lang)
        old = row.published_revision
        if (row.published_revision_id != rid or row.content != old.content or row.title != old.title
                or row.slug != old.slug or details.serialize(detail) != old.details or not row.language.active):
            print("Skipped changed translation", pid, lang)
            continue
        details.require(detail.__tablename__, "publish")
        doc = group_images(row.content)
        sizes = [len(n["content"]) for n in doc["content"] if n["type"] == "gallery"]
        print(pid, lang, sizes)
        versions.save(detail, dict(version=row.version, content=doc, autosave=True), row)
        workflow.transition(detail, "publish", row)
        row.published_revision.published_at = old.published_at
        if {m.id for m in old.media} != {m.id for m in row.published_revision.media}:
            raise RuntimeError(f"Media mismatch in {pid}")
        workflow.touch(pub)
        pub.version += 1
        count += 1
        photos += sum(sizes)
        galleries += len(sizes)
    if apply:
        db.session.commit()
    else:
        db.session.rollback()
    print("Applied" if apply else "Preview", count, galleries, photos)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    with create_app().test_request_context():
        run(parser.parse_args().apply)
