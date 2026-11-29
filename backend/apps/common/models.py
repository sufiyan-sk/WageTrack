import uuid

from django.db import models


class UUIDModel(models.Model):
    """Abstract base model providing a UUID primary key."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class TimeStampedModel(models.Model):
    """Abstract base model providing timezone-aware audit timestamps."""

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class TenantModel(UUIDModel, TimeStampedModel):
    """Abstract base model enforcing direct company ownership for tenant-isolated data."""

    company = models.ForeignKey(
        "companies.Company",
        on_delete=models.RESTRICT,
        related_name="%(app_label)s_%(class)s_records",
    )

    class Meta:
        abstract = True
