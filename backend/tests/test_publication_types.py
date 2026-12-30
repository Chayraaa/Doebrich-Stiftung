from datetime import date, datetime, timezone

import pytest
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models import (
    Church, ChurchInformation, Country, Event, FoundationNews, Media, News, Page,
    Publication, Revista, ScholarshipProfile, ScholarshipRecipient, TravelReport, YearlyReport,
)


@pytest.fixture
def author(client):
    with client.application.app_context():
        db.session.execute(db.text("PRAGMA foreign_keys=ON"))
        db.create_all()
        user = client.application.extensions["security"].datastore.create_user(
            email="editor@example.org", first_name="Test", last_name="Editor"
        )
        db.session.commit()
        yield user


def test_publication_types(author):
    country = Country(name="Guatemala", iso_code="GT")
    image = Media(uploader=author, object_key="preview.png", original_filename="preview.png",
                  mime_type="image/png", size=123)
    church = Church(country=country, name="Test", logo=image)
    recipient = ScholarshipRecipient(country=country, first_name="Ana", last_name="Test",
                                     profile_picture=image, scholarship_start=date(2025, 1, 1))
    details = [
        FoundationNews(thumbnail=image), News(countries=[country], thumbnail=image),
        TravelReport(countries=[country], travel_start=date(2026, 1, 1)),
        YearlyReport(year=2025), Event(start_date=datetime.now(timezone.utc), thumbnail=image),
        Revista(issue_number=1, release_year=2026), Page(identifier="imprint"),
        ChurchInformation(church=church), ScholarshipProfile(recipient=recipient),
    ]
    for detail in details:
        detail.publication = Publication(author=author)
    db.session.add_all(details)
    db.session.commit()
    for detail in details:
        assert detail.publication_id == detail.publication.id
        assert getattr(detail.publication, detail.__tablename__) is detail
    assert country.news == [details[1]]
    assert country.travel_reports == [details[2]]
    assert recipient.profile == details[-1]
    db.session.delete(details[1].publication)
    db.session.commit()
    assert not country.news
    assert country.travel_reports == [details[2]]
    assert db.session.scalar(db.select(Media)) is image


@pytest.mark.parametrize("model,values", [
    (Page, {"identifier": "imprint"}),
    (Revista, {"issue_number": 2, "release_year": 2026}),
    (YearlyReport, {"year": 2026}),
])
def test_unique_publication_attributes(author, model, values):
    for _ in range(2):
        db.session.add(model(publication=Publication(author=author), **values))
    with pytest.raises(IntegrityError):
        db.session.flush()


def test_invalid_travel_dates(author):
    db.session.add(TravelReport(publication=Publication(author=author),
                                travel_start=date(2026, 2, 1), travel_end=date(2026, 1, 1)))
    with pytest.raises(IntegrityError):
        db.session.flush()
