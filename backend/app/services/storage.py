from flask import current_app, g


def get_bucket():
    """Return the configured S3 bucket for the current Flask application context.

    Raise RuntimeError if the S3 configuration is incomplete.
    """
    if "storage_bucket" not in g:
        config = current_app.config
        required = ("S3_ENDPOINT_URL", "S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_BUCKET")
        missing = [key for key in required if not config.get(key)]
        if missing:
            raise RuntimeError("Missing storage configuration: " + ", ".join(missing))

        import boto3
        from botocore.config import Config

        resource = boto3.resource(
            "s3",
            endpoint_url=config["S3_ENDPOINT_URL"],
            aws_access_key_id=config["S3_ACCESS_KEY"],
            aws_secret_access_key=config["S3_SECRET_KEY"],
            region_name=config["S3_REGION"],
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        g.storage_bucket = resource.Bucket(config["S3_BUCKET"])
    return g.storage_bucket
