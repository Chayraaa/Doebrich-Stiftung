import os
from datetime import timedelta

from dotenv import load_dotenv
from sqlalchemy import URL

load_dotenv()


class Config:
    INITIAL_PASSWORD_TTL_HOURS = int(os.getenv("INITIAL_PASSWORD_TTL_HOURS", "48"))
    if INITIAL_PASSWORD_TTL_HOURS < 1:
        raise ValueError("INITIAL_PASSWORD_TTL_HOURS must be a positive integer")

    SECRET_KEY = os.getenv("SECRET_KEY")
    SECURITY_PASSWORD_SALT = os.getenv("SECURITY_PASSWORD_SALT")
    SECURITY_PASSWORD_HASH = "argon2"
    SECURITY_REGISTERABLE = False
    SECURITY_RECOVERABLE = False
    SECURITY_CLI_USERS_NAME = None
    SECURITY_CLI_ROLES_NAME = None
    SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "true").lower() != "false"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_IDLE_TIMEOUT_MINUTES = int(os.getenv("SESSION_IDLE_TIMEOUT_MINUTES", "30"))
    SESSION_ACTIVITY_UPDATE_SECONDS = int(os.getenv("SESSION_ACTIVITY_UPDATE_SECONDS", "60"))
    PERMANENT_SESSION_LIFETIME = timedelta(hours=int(os.getenv("SESSION_ABSOLUTE_TIMEOUT_HOURS", "12")))

    S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL")
    S3_PUBLIC_ENDPOINT_URL = os.getenv("S3_PUBLIC_ENDPOINT_URL")
    S3_PRESIGNED_URL_TTL_SECONDS = int(os.getenv("S3_PRESIGNED_URL_TTL_SECONDS", "900"))
    MEDIA_MAX_UPLOAD_MB = int(os.getenv("MEDIA_MAX_UPLOAD_MB", "20"))
    EXPLORER_MAX_UPLOAD_MB = int(os.getenv("EXPLORER_MAX_UPLOAD_MB", "20"))
    EXPLORER_EXTENSIONS = os.getenv("EXPLORER_EXTENSIONS", "jpg,jpeg,png,webp,pdf,mp4,txt,csv,docx,xlsx,pptx,zip")
    S3_ACCESS_KEY = os.getenv("S3_ACCESS_KEY")
    S3_SECRET_KEY = os.getenv("S3_SECRET_KEY")
    S3_MEDIA_BUCKET = os.getenv("S3_MEDIA_BUCKET") or os.getenv("S3_BUCKET")
    S3_EXPLORER_BUCKET = os.getenv("S3_EXPLORER_BUCKET")
    S3_REGION = os.getenv("S3_REGION", "us-east-1")

    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL") or URL.create(
        "postgresql+psycopg",
        username=os.getenv("POSTGRES_USER", "stiftung"),
        password=os.getenv("POSTGRES_PASSWORD"),
        host=os.getenv("POSTGRES_HOST", "localhost"),
        port=int(os.getenv("POSTGRES_HOST_PORT", "5432")),
        database=os.getenv("POSTGRES_DB", "stiftung"),
    )
