"""Server-to-server auth for the AI service.

The AI service sits behind an internet-facing ALB, which means the routing to
its container is not, by itself, a security boundary — anyone who guesses the
ECS hostname can reach it. This middleware requires an `Authorization: Bearer
<AI_SERVICE_TOKEN>` header on every non-health route so only our backend can
call `/chat`, `/index`, `/crawl`, etc.

When `AI_SERVICE_TOKEN` is unset the middleware no-ops — useful for local dev
where the backend and AI service run on the same machine.
"""

import hmac
import logging

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.config import AI_SERVICE_TOKEN

log = logging.getLogger(__name__)

# Routes that must remain reachable without a token so ALB health checks and
# uptime monitors work. Keep this list minimal.
PUBLIC_PATHS = {"/", "/health"}


class BearerAuthMiddleware(BaseHTTPMiddleware):
    def __init__(self, app):
        super().__init__(app)
        self.token = AI_SERVICE_TOKEN
        if not self.token:
            log.warning(
                "AI_SERVICE_TOKEN not set — service is unauthenticated. "
                "Do not run this way in production."
            )

    async def dispatch(self, request: Request, call_next):
        if not self.token or request.url.path in PUBLIC_PATHS:
            return await call_next(request)

        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            return JSONResponse({"detail": "Unauthorized"}, status_code=401)

        provided = header[7:].strip()
        # constant-time compare — don't leak token length via early return
        if not hmac.compare_digest(provided, self.token):
            return JSONResponse({"detail": "Unauthorized"}, status_code=401)

        return await call_next(request)
