import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import ApiError
from app.core.security import client_ip, hash_ip
from app.db.session import get_session
from app.models.admin import Admin, AdminSession, LoginAttempt
from app.routers.admin_deps import (
    ABSOLUTE_TIMEOUT,
    SESSION_COOKIE,
    AdminContext,
    admin_secret,
    current_admin,
    require_csrf,
    require_site,
)
from app.schemas.admin import AdminMe, LoginRequest
from app.services.admin_auth import (
    csrf_token_for,
    decrypt_totp_secret,
    hash_token,
    new_session_token,
    verify_password,
    verify_totp,
)
from app.services.telegram import LeadNotifier

log = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/admin/auth", tags=["admin"], dependencies=[Depends(require_site)])

ATTEMPT_WINDOW = timedelta(minutes=15)
# Failures from one IP against one account. Counting by email alone would let anyone who knows the
# owner's email keep them locked out; argon2 + TOTP make the account itself hard to brute-force.
MAX_ATTEMPTS = 5
# Caps across addresses: one IP trying many accounts, or many IPs trying one account.
MAX_ATTEMPTS_PER_IP = 20
MAX_ATTEMPTS_PER_EMAIL = 50


def _me(admin: Admin, token: str, secret: str) -> AdminMe:
    return AdminMe(
        id=admin.id,
        email=admin.email,
        role=admin.role,
        csrf_token=csrf_token_for(token, secret),
    )


def _set_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(ABSOLUTE_TIMEOUT.total_seconds()),
        httponly=True,
        secure=settings.app_env.lower() != "local",
        samesite="strict",
        path="/",
    )


@router.post("/login", response_model=AdminMe)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AdminMe:
    secret = admin_secret(request)
    settings: Settings = request.app.state.settings
    salt = settings.ip_hash_salt.get_secret_value() if settings.ip_hash_salt else None
    if salt is None:
        raise ApiError(503, "unavailable", "Service unavailable")
    ip_hash = hash_ip(client_ip(request, settings), salt)
    email_hash = hash_ip(payload.email, salt)

    now = datetime.now(UTC)
    # Serialise attempts per account so parallel bursts cannot all pass the count below.
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtext(email_hash))))
    pair_failed, ip_failed, email_failed = (
        await session.execute(
            select(
                func.count().filter(
                    LoginAttempt.email_hash == email_hash, LoginAttempt.ip_hash == ip_hash
                ),
                func.count().filter(LoginAttempt.ip_hash == ip_hash),
                func.count().filter(LoginAttempt.email_hash == email_hash),
            ).where(LoginAttempt.at > now - ATTEMPT_WINDOW)
        )
    ).one()
    if (
        pair_failed >= MAX_ATTEMPTS
        or ip_failed >= MAX_ATTEMPTS_PER_IP
        or email_failed >= MAX_ATTEMPTS_PER_EMAIL
    ):
        raise ApiError(429, "rate_limited", "Too many requests", {"Retry-After": "900"})

    admin = (
        await session.execute(select(Admin).where(Admin.email == payload.email).with_for_update())
    ).scalar_one_or_none()

    step: int | None = None
    if verify_password(admin.password_hash if admin else None, payload.password) and admin:
        totp_secret = decrypt_totp_secret(admin.totp_secret_enc, secret)
        if totp_secret is not None and admin.is_active:
            step = verify_totp(totp_secret, payload.totp, admin.last_totp_step)

    if admin is None or step is None:
        session.add(LoginAttempt(email_hash=email_hash, ip_hash=ip_hash))
        await session.commit()
        if pair_failed + 1 >= MAX_ATTEMPTS:
            log.warning("admin login locked", extra={"event": "admin_login_locked"})
            notifier: LeadNotifier = request.app.state.notifier
            await notifier.alert_admin(
                "Вход в админку заблокирован на 15 минут: 5 неудачных попыток."
            )
        raise ApiError(401, "invalid_credentials", "Invalid credentials")

    token = new_session_token()
    user_agent = request.headers.get("user-agent")
    admin.last_totp_step = step
    admin.last_login_at = now
    session.add(
        AdminSession(
            admin_id=admin.id,
            token_hash=hash_token(token),
            expires_at=now + ABSOLUTE_TIMEOUT,
            ip_hash=ip_hash,
            user_agent=user_agent[:400] if user_agent else None,
        )
    )
    await session.execute(delete(AdminSession).where(AdminSession.expires_at <= now))
    await session.execute(delete(LoginAttempt).where(LoginAttempt.at <= now - ATTEMPT_WINDOW))
    await session.commit()

    _set_cookie(response, token, settings)
    log.info("admin login", extra={"event": "admin_login", "admin_id": str(admin.id)})
    return _me(admin, token, secret)


@router.get("/me", response_model=AdminMe)
async def me(request: Request, context: Annotated[AdminContext, Depends(current_admin)]) -> AdminMe:
    return _me(context.admin, context.token, admin_secret(request))


@router.post("/logout", status_code=204)
async def logout(
    response: Response,
    context: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
    everywhere: bool = False,
) -> None:
    condition = (
        AdminSession.admin_id == context.admin.id
        if everywhere
        else AdminSession.id == context.session_id
    )
    await session.execute(delete(AdminSession).where(condition))
    await session.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
