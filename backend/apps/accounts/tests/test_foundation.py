import uuid
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

User = get_user_model()


@pytest.mark.django_db
def test_create_user_with_email_uses_uuid() -> None:
    user = User.objects.create_user(
        email="Admin@Example.com",
        password="StrongPassword123!",
        full_name="Test Admin",
    )
    assert isinstance(user.id, uuid.UUID)
    assert user.email == "admin@example.com"
    assert user.preferred_language == "en"
    assert user.check_password("StrongPassword123!")


@pytest.mark.django_db
def test_create_user_requires_email_or_phone() -> None:
    with pytest.raises(ValueError):
        User.objects.create_user(full_name="Missing Contact")


def test_health_endpoint_ok_when_dependencies_healthy() -> None:
    client = APIClient()
    with (
        patch("apps.common.views.HealthCheckView._check_database", return_value=True),
        patch("apps.common.views.HealthCheckView._check_redis", return_value=True),
    ):
        response = client.get(reverse("health-check"))

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "services": {"database": "ok", "redis": "ok"},
    }


def test_health_endpoint_503_when_redis_down() -> None:
    client = APIClient()
    with (
        patch("apps.common.views.HealthCheckView._check_database", return_value=True),
        patch("apps.common.views.HealthCheckView._check_redis", return_value=False),
    ):
        response = client.get(reverse("health-check"))

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["services"]["redis"] == "error"
