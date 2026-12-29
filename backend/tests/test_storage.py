from pathlib import Path
from unittest.mock import patch

from moto import mock_aws

from app import create_app
from app.services.storage import get_bucket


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
        "S3_BUCKET": "test-bucket",
        "S3_REGION": "us-east-1",
    })
    with app.app_context():
        bucket = get_bucket()
        bucket.create()
        obj = bucket.put_object(Key="example", Body=b"hello")
        assert obj.get()["Body"].read() == b"hello"
        obj.delete()
