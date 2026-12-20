from __future__ import annotations

from uuid import UUID

from django.core.cache import cache


def get_admin_dashboard_cache_version(company_id: UUID) -> int:
    key = f"admin_dash_ver:{company_id}"
    try:
        val = cache.get(key)
        if val is None:
            cache.set(key, 1, timeout=None)
            return 1
        return int(val)
    except Exception:
        return 0


def invalidate_admin_dashboard_cache(company_id: UUID) -> None:
    key = f"admin_dash_ver:{company_id}"
    try:
        current = cache.get(key)
        if current is None:
            cache.set(key, 2, timeout=None)
        else:
            cache.incr(key)
    except Exception:
        try:
            cache.delete(key)
        except Exception:
            pass
