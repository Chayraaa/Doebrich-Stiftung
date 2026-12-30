from pathlib import Path
from unittest.mock import patch

from moto import mock_aws
import pytest

from app import create_app
from app.services.storage import get_bucket, get_explorer_bucket, get_media_bucket


def test_migrations_without_storage():
    with patch("botocore.session.Session.create_client", side_effect=AssertionError):
        app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "S3_ENDPOINT_URL": None})
        runner = app.test_cli_runner()
        for command in ("upgrade", "downgrade"):
            directory = Path(__file__).resolve().parents[1] / "migrations"
            result = runner.invoke(args=["db", command, "-d", str(directory)])
            assert result.exit_code == 0, result.exception


@mock_aws
def test_storage_roundtrip():
    app = create_app({
        "SQLALCHEMY_DATABASE_URI": "sqlite://",
        "S3_ENDPOINT_URL": "https://s3.amazonaws.com",
        "S3_ACCESS_KEY": "testing",
        "S3_SECRET_KEY": "testing",
        "S3_MEDIA_BUCKET": "test-media",
        "S3_EXPLORER_BUCKET": "test-explorer",
        "S3_REGION": "us-east-1",
    })
    with app.app_context():
        media = get_media_bucket()
        explorer = get_explorer_bucket()
        assert get_bucket().name == media.name == "test-media"
        assert explorer.name == "test-explorer"
        for bucket in (media, explorer):
            bucket.create()
            bucket.put_object(Key="example", Body=bucket.name.encode())
        for bucket in (media, explorer):
            assert bucket.Object("example").get()["Body"].read() == bucket.name.encode()
        app.config["S3_EXPLORER_BUCKET"] = media.name
        with pytest.raises(RuntimeError, match="must be different"):
            get_explorer_bucket()
        app.config["S3_EXPLORER_BUCKET"] = None
        assert get_media_bucket().name == media.name
        with pytest.raises(RuntimeError, match="S3_EXPLORER_BUCKET"):
            get_explorer_bucket()
