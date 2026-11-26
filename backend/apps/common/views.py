from django.conf import settings
from django.db import DatabaseError, connections
from drf_spectacular.utils import extend_schema
from redis import Redis
from redis.exceptions import RedisError
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthCheckView(APIView):
    """Verify PostgreSQL and Redis connectivity for orchestration and local checks."""

    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(
        summary="Service health check",
        responses={200: dict, 503: dict},
        tags=["System"],
    )
    def get(self, request: Request) -> Response:
        db_ok = self._check_database()
        redis_ok = self._check_redis()
        healthy = db_ok and redis_ok

        payload = {
            "status": "ok" if healthy else "degraded",
            "services": {
                "database": "ok" if db_ok else "error",
                "redis": "ok" if redis_ok else "error",
            },
        }
        http_status = status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE
        return Response(payload, status=http_status)

    @staticmethod
    def _check_database() -> bool:
        try:
            with connections["default"].cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            return True
        except DatabaseError:
            return False

    @staticmethod
    def _check_redis() -> bool:
        try:
            client = Redis.from_url(settings.REDIS_URL, socket_connect_timeout=2, socket_timeout=2)
            return bool(client.ping())
        except RedisError:
            return False
