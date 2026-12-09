from collections.abc import Iterator

import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def clear_cache_between_tests() -> Iterator[None]:
    """Reset throttle/cache buckets around each test across all apps."""
    cache.clear()
    yield
    cache.clear()
