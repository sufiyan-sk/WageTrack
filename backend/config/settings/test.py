"""Test settings for WageTrack."""

import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-minimum-32-bytes-long")
os.environ.setdefault("JWT_SIGNING_KEY", "test-only-jwt-signing-key-minimum-32-bytes-long")

from .base import *  # noqa: E402, F403

DEBUG = False
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True

# Use in-memory cache during isolated unit tests unless overridden
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
    }
}
