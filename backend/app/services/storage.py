from flask import current_app, g


class StorageConfigurationError(RuntimeError):
    """The requested storage endpoint or bucket is not configured correctly."""


def get_bucket():
    """Return the media bucket for callers using the original storage API."""
    return get_media_bucket()


def get_media_bucket():
    """Return the backend-managed bucket for files referenced by Media records."""
    return _bucket("S3_MEDIA_BUCKET")


def get_explorer_bucket():
    """Return the separate bucket reserved for the file explorer."""
    return _bucket("S3_EXPLORER_BUCKET")


def get_media_signer():
    """Return a client for signing media links using the browser-facing endpoint."""
    return _bucket("S3_MEDIA_BUCKET", signing=True).meta.client


def _bucket(setting, *, signing=False):
    """Return a bucket in the current app context, rejecting missing or shared names."""
    config = current_app.config
    required = ("S3_ENDPOINT_URL", "S3_ACCESS_KEY", "S3_SECRET_KEY", setting)
    missing = [key for key in required if not config.get(key)]
    if missing:
        raise StorageConfigurationError("Missing storage configuration: " + ", ".join(missing))
    if config["S3_MEDIA_BUCKET"] == config["S3_EXPLORER_BUCKET"]:
        raise StorageConfigurationError("S3_MEDIA_BUCKET and S3_EXPLORER_BUCKET must be different")

    cache_key = "signing_resource" if signing else "storage_resource"
    if cache_key not in g:
        import boto3
        from botocore.config import Config

        endpoint = config.get("S3_PUBLIC_ENDPOINT_URL") if signing else None
        resource = boto3.resource(
            "s3",
            endpoint_url=endpoint or config["S3_ENDPOINT_URL"],
            aws_access_key_id=config["S3_ACCESS_KEY"],
            aws_secret_access_key=config["S3_SECRET_KEY"],
            region_name=config["S3_REGION"],
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        setattr(g, cache_key, resource)
    return getattr(g, cache_key).Bucket(config[setting])
