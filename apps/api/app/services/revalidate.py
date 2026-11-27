import logging

import httpx

from app.core.config import Settings

log = logging.getLogger(__name__)

TIMEOUT_SECONDS = 10.0


class SiteRevalidator:
    """Asks the Next.js site to drop cached pages. A failure never undoes a publish."""

    def __init__(self, settings: Settings) -> None:
        self._url = settings.revalidate_url
        self._secret = settings.revalidate_secret

    async def revalidate(self) -> bool:
        if self._url is None or self._secret is None:
            return False
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
                response = await client.post(
                    self._url,
                    headers={"x-revalidate-secret": self._secret.get_secret_value()},
                )
            response.raise_for_status()
        except httpx.HTTPError as exc:
            log.warning(
                "site revalidation failed",
                extra={"event": "revalidate_failed", "exc_type": type(exc).__name__},
            )
            return False
        return True
