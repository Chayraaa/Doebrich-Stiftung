from datetime import datetime, timezone

from flask_security import current_user
from werkzeug.exceptions import Conflict

from ...extensions import db
from ...models import Language, Publication, PublicationRevision as Revision, PublicationTranslation as Translation
from ...models.PublicationRevision import revision_media
from .versions import snapshot


def transition(detail, action, translation=None):
    """Publish or withdraw one language, or archive or restore the entire publication."""
    pub = detail.publication
    if action == "restore":
        if pub.status != "archived":
            raise Conflict("Not archived")
        pub.status = "draft"
        return
    if pub.status == "archived":
        raise Conflict("Restore the publication before editing")
    if action == "archive":
        for row in pub.translations:
            if row.published_revision_id:
                row.published_revision = None
                row.version += 1
        pub.status = "archived"
        pub.published_at = None
        return
    if action == "publish":
        if not translation.language.active:
            raise Conflict("Inactive language")
        revision = snapshot(detail, translation, publish=True)
        translation.published_revision = revision
        pub.status = "published"
        pub.published_at = pub.published_at or revision.published_at
    else:
        if not translation.published_revision_id:
            raise Conflict("Language is not published")
        translation.published_revision = None
        if not any(t is not translation and t.published_revision_id for t in pub.translations):
            pub.status = "draft"
            pub.published_at = None
    translation.version += 1


def live_query():
    """Select only active language releases belonging to their own translation."""
    now = datetime.now(timezone.utc)
    return (db.select(Revision, Translation.language_code, Translation.publication_id)
            .select_from(Revision)
            .join(Translation, Translation.published_revision_id == Revision.id)
            .join(Publication, Publication.id == Translation.publication_id)
            .join(Language, Language.code == Translation.language_code)
            .where(Revision.translation_id == Translation.id, Language.active.is_(True),
                   Publication.status == "published", Publication.published_at <= now,
                   Revision.published_at <= now))


def public_media(media_id):
    """Check whether a live website setting or published revision references a file."""
    from ...models.Foundation import WebsiteMedia
    if db.session.scalar(db.select(WebsiteMedia.media_id).where(WebsiteMedia.media_id == media_id).limit(1)):
        return True
    query = live_query().join(revision_media, revision_media.c.revision_id == Revision.id)
    return db.session.scalar(db.select(query.where(revision_media.c.media_id == media_id).exists()))


def touch(publication):
    """Update the editorial modification time without changing the release date."""
    publication.editor_id = current_user.id
    publication.updated_at = datetime.now(timezone.utc)
