import uuid
from typing import Any

from rest_framework.response import Response
from rest_framework.views import exception_handler


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """Wrap DRF exceptions in a consistent structured error envelope."""
    response = exception_handler(exc, context)
    if response is None:
        return None

    request = context.get("request")
    request_id = getattr(request, "request_id", None) or str(uuid.uuid4())

    if isinstance(response.data, dict) and "detail" in response.data:
        message = str(response.data["detail"])
        details = None
    else:
        message = "Request validation failed."
        details = response.data

    response.data = {
        "error": {
            "code": getattr(exc, "default_code", "API_ERROR").upper(),
            "message": message,
            "details": details,
            "request_id": request_id,
        }
    }
    return response
