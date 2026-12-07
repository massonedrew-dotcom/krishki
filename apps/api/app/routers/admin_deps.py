import hmac
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Cookie, Depends, Header, Request
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import ApiError
from app.core.security import verify_site_key
from app.db.session import get_session
from app.models.admin import Admin, AdminSession
from app.services.admin_auth import csrf_token_for, hash_token

SESSION_COOKIE = "admin_session"
IDLE_TIMEOUT = timedelta(hours=8)
ABSOLUTE_TIMEOUT = timedelta(days=7)
LAST_SEEN_RESOLUTION = timedelta(minutes=1)


@dataclass(frozen=True)
class AdminContext:
    admin: Admin
    session_id: uuid.UUID
    token: str


def admin_secret(request: Request) -> str:
    settings: Settings = request.app.state.settings
    if settings.admin_secret_key is None:
        raise ApiError(503, "unavailable", "Service unavailable")
    return settings.admin_secret_key.get_secret_value()


async def require_site(
    request: Request, x_site_key: Annotated[str | None, Header()] = None
) -> None:
    """The admin API is reached only through the Next.js proxy, which sends the site key."""
    verify_site_key(request, x_site_key)


async def current_admin(
    request: Request,
    session: Annotated[AsyncSession, Depends(get_session)],
    admin_session: Annotated[str | None, Cookie()] = None,
) -> AdminContext:
    admin_secret(request)
    unauthorized = ApiError(401, "unauthorized", "Unauthorized")
    if not admin_session:
        raise unauthorized
    row = (
        await session.execute(
            select(AdminSession, Admin)
            .join(Admin, Admin.id == AdminSession.admin_id)
            .where(AdminSession.token_hash == hash_token(admin_session))
        )
    ).first()
    if row is None:
        raise unauthorized
    stored, admin = row
    now = datetime.now(UTC)
    if now >= stored.expires_at or now >= stored.last_seen_at + IDLE_TIMEOUT:
        await session.execute(delete(AdminSession).where(AdminSession.id == stored.id))
        await session.commit()
        raise unauthorized
    if not admin.is_active:
        raise unauthorized
    if now - stored.last_seen_at > LAST_SEEN_RESOLUTION:
        stored.last_seen_at = now
        await session.commit()
    return AdminContext(admin=admin, session_id=stored.id, token=admin_session)


async def require_csrf(
    request: Request,
    context: Annotated[AdminContext, Depends(current_admin)],
    x_csrf_token: Annotated[str | None, Header()] = None,
) -> AdminContext:
    expected = csrf_token_for(context.token, admin_secret(request))
    if not hmac.compare_digest((x_csrf_token or "").encode(), expected.encode()):
        raise ApiError(403, "csrf_failed", "Forbidden")
    return context
