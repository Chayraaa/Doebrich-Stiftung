from flask import current_app, g


def get_bucket():
    """Return the media bucket for callers using the original storage API."""
    return get_media_bucket()


def get_media_bucket():
    """Return the backend-managed bucket for files referenced by Media records."""
    return _bucket("S3_MEDIA_BUCKET")


def get_explorer_bucket():
    """Return the separate bucket reserved for the file explorer."""
    return _bucket("S3_EXPLORER_BUCKET")


def _bucket(setting):
    """Return a bucket in the current app context, rejecting missing or shared names."""
    config = current_app.config
    required = ("S3_ENDPOINT_URL", "S3_ACCESS_KEY", "S3_SECRET_KEY", setting)
    missing = [key for key in required if not config.get(key)]
    if missing:
        raise RuntimeError("Missing storage configuration: " + ", ".join(missing))
    if config["S3_MEDIA_BUCKET"] == config["S3_EXPLORER_BUCKET"]:
        raise RuntimeError("S3_MEDIA_BUCKET and S3_EXPLORER_BUCKET must be different")

    if "storage_resource" not in g:
        import boto3
        from botocore.config import Config

        g.storage_resource = boto3.resource(
            "s3",
            endpoint_url=config["S3_ENDPOINT_URL"],
            aws_access_key_id=config["S3_ACCESS_KEY"],
            aws_secret_access_key=config["S3_SECRET_KEY"],
            region_name=config["S3_REGION"],
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
    return g.storage_resource.Bucket(config[setting])
