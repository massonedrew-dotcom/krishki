import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pyotp
import pytest
from fastapi import FastAPI
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.models.admin import Admin, AdminSession, AuditLog
from app.routers.admin_deps import SESSION_COOKIE
from app.services.admin_auth import encrypt_totp_secret, hash_password
from tests.conftest import ADMIN_SECRET, SITE_KEY, client_for, headers

AppFactory = Callable[..., FastAPI]
EMAIL = "owner@example.com"
PASSWORD = "correct-horse-battery"
TOTP_SECRET = pyotp.random_base32()


class FakeRevalidator:
    def __init__(self, ok: bool = True) -> None:
        self.calls = 0
        self.ok = ok

    async def revalidate(self) -> bool:
        self.calls += 1
        return self.ok


async def _create_admin(app: FastAPI, *, is_active: bool = True) -> None:
    sm: async_sessionmaker[Any] = app.state.sessionmaker
    async with sm() as session:
        session.add(
            Admin(
                email=EMAIL,
                password_hash=hash_password(PASSWORD),
                totp_secret_enc=encrypt_totp_secret(TOTP_SECRET, ADMIN_SECRET),
                is_active=is_active,
            )
        )
        await session.commit()


def _code(offset: int = 0) -> str:
    return pyotp.TOTP(TOTP_SECRET).at(int(time.time()) + offset * 30)


async def _login(client: httpx.AsyncClient, code: str | None = None) -> str:
    response = await client.post(
        "/v1/admin/auth/login",
        json={"email": EMAIL, "password": PASSWORD, "totp": code or _code()},
        headers=headers(),
    )
    assert response.status_code == 200, response.text
    token: str = response.json()["csrf_token"]
    return token


def _writing(csrf: str) -> dict[str, str]:
    return {**headers(), "X-CSRF-Token": csrf}


@pytest.fixture
async def app(db_app: AppFactory) -> FastAPI:
    application = db_app()
    application.state.revalidator = FakeRevalidator()
    await _create_admin(application)
    return application


async def test_admin_routes_need_site_key(app: FastAPI) -> None:
    async with client_for(app) as client:
        assert (await client.get("/v1/admin/auth/me")).status_code == 401
        assert (await client.get("/v1/content/ru")).status_code == 401


async def test_login_sets_strict_httponly_cookie_and_me_works(app: FastAPI) -> None:
    async with client_for(app) as client:
        response = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": _code()},
            headers=headers(),
        )
        assert response.status_code == 200
        cookie = response.headers["set-cookie"].lower()
        assert "httponly" in cookie
        assert "samesite=strict" in cookie
        assert "password" not in response.text
        me = await client.get("/v1/admin/auth/me", headers=headers())
        assert me.status_code == 200
        assert me.json()["email"] == EMAIL
        assert me.json()["csrf_token"] == response.json()["csrf_token"]


async def test_cookie_is_secure_outside_local(db_app: AppFactory, migrated_url: str) -> None:
    from tests.conftest import make_settings

    application = db_app(settings=make_settings(migrated_url, app_env="staging"))
    await _create_admin(application)
    async with client_for(application) as client:
        response = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": _code()},
            headers=headers(),
        )
    assert "secure" in response.headers["set-cookie"].lower()


@pytest.mark.parametrize(
    "body",
    [
        {"email": EMAIL, "password": "wrong-password-123", "totp": None},
        {"email": "nobody@example.com", "password": PASSWORD, "totp": None},
        {"email": EMAIL, "password": PASSWORD, "totp": "000000"},
    ],
)
async def test_login_failures_share_one_generic_error(app: FastAPI, body: dict[str, Any]) -> None:
    body = {**body, "totp": body["totp"] or _code()}
    async with client_for(app) as client:
        response = await client.post("/v1/admin/auth/login", json=body, headers=headers())
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


async def test_totp_code_cannot_be_reused(app: FastAPI) -> None:
    code = _code()
    async with client_for(app) as client:
        await _login(client, code)
        again = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": code},
            headers=headers(),
        )
    assert again.status_code == 401


async def test_inactive_admin_cannot_log_in(db_app: AppFactory) -> None:
    application = db_app()
    await _create_admin(application, is_active=False)
    async with client_for(application) as client:
        response = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": _code()},
            headers=headers(),
        )
    assert response.status_code == 401


async def test_login_locks_after_five_failures_and_alerts(app: FastAPI) -> None:
    body = {"email": EMAIL, "password": "wrong-password-123", "totp": "000000"}
    async with client_for(app) as client:
        for _ in range(5):
            response = await client.post("/v1/admin/auth/login", json=body, headers=headers())
            assert response.status_code == 401
        locked = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": _code()},
            headers=headers(),
        )
        # Another IP is not locked out: a stranger cannot lock the owner out of the account.
        other_ip = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": _code()},
            headers=headers(ip="203.0.113.99"),
        )
    assert locked.status_code == 429
    assert other_ip.status_code == 200
    sender = app.state.notifier._sender
    assert any("заблокирован" in sent["text"] for sent in sender.sent)


async def test_login_caps_failures_per_ip_across_accounts(app: FastAPI) -> None:
    async with client_for(app) as client:
        for n in range(20):
            body = {
                "email": f"guess{n}@example.com",
                "password": "wrong-password-123",
                "totp": "000000",
            }
            response = await client.post("/v1/admin/auth/login", json=body, headers=headers())
            assert response.status_code == 401
        blocked = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": _code()},
            headers=headers(),
        )
    assert blocked.status_code == 429


async def test_session_idle_and_absolute_expiry(app: FastAPI) -> None:
    sm: async_sessionmaker[Any] = app.state.sessionmaker
    for values in (
        {"last_seen_at": datetime.now(UTC) - timedelta(hours=9)},
        {"expires_at": datetime.now(UTC) - timedelta(seconds=1)},
    ):
        async with client_for(app) as client:
            await _login(client, _code(offset=1 if "expires_at" in values else 0))
            async with sm() as session:
                await session.execute(update(AdminSession).values(**values))
                await session.commit()
            assert (await client.get("/v1/admin/auth/me", headers=headers())).status_code == 401


async def test_unknown_session_token_rejected(app: FastAPI) -> None:
    async with client_for(app) as client:
        client.cookies.set(SESSION_COOKIE, uuid.uuid4().hex)
        assert (await client.get("/v1/admin/content", headers=headers())).status_code == 401


async def test_every_write_needs_csrf_token(app: FastAPI) -> None:
    async with client_for(app) as client:
        await _login(client)
        calls = [
            ("PUT", "/v1/admin/content/ru/about.hero.title", {"value": "x"}),
            ("POST", "/v1/admin/content/publish", None),
            ("POST", "/v1/admin/content/discard", None),
            ("POST", "/v1/admin/history/1/restore", None),
            ("POST", "/v1/admin/auth/logout", None),
        ]
        for method, url, body in calls:
            response = await client.request(method, url, json=body, headers=headers())
            assert response.status_code == 403, url


async def test_logged_out_writes_are_rejected(app: FastAPI) -> None:
    async with client_for(app) as client:
        response = await client.put(
            "/v1/admin/content/ru/about.hero.title",
            json={"value": "x"},
            headers=_writing("anything"),
        )
    assert response.status_code == 401


async def test_logout_ends_session(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        cookie = client.cookies.get(SESSION_COOKIE)
        assert cookie
        assert (
            await client.post("/v1/admin/auth/logout", headers=_writing(csrf))
        ).status_code == 204
        client.cookies.set(SESSION_COOKIE, cookie)
        assert (await client.get("/v1/admin/auth/me", headers=headers())).status_code == 401


async def test_draft_is_private_until_published_then_audited(app: FastAPI) -> None:
    key = "about.hero.title"
    async with client_for(app) as client:
        csrf = await _login(client)
        saved = await client.put(
            f"/v1/admin/content/ru/{key}", json={"value": "Новый"}, headers=_writing(csrf)
        )
        assert saved.status_code == 200
        assert saved.json()["dirty"] is True
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {}

        published = await client.post("/v1/admin/content/publish", headers=_writing(csrf))
        assert published.json() == {"published": 1, "revalidated": True}
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {key: "Новый"}
        assert (await client.get("/v1/content/uz", headers=headers())).json() == {}
    assert app.state.revalidator.calls == 1

    sm: async_sessionmaker[Any] = app.state.sessionmaker
    async with sm() as session:
        entry = (await session.execute(select(AuditLog))).scalar_one()
    assert entry.entity_id == f"ru:{key}"
    assert entry.diff == {"before": None, "after": "Новый"}


async def test_publish_survives_revalidation_failure(app: FastAPI) -> None:
    app.state.revalidator = FakeRevalidator(ok=False)
    async with client_for(app) as client:
        csrf = await _login(client)
        await client.put("/v1/admin/content/ru/a.b", json={"value": "x"}, headers=_writing(csrf))
        result = await client.post("/v1/admin/content/publish", headers=_writing(csrf))
        assert result.json() == {"published": 1, "revalidated": False}
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {"a.b": "x"}


async def test_publish_with_nothing_changed_does_not_revalidate(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        result = await client.post("/v1/admin/content/publish", headers=_writing(csrf))
    assert result.json() == {"published": 0, "revalidated": True}
    assert app.state.revalidator.calls == 0


async def test_discard_restores_published_and_removes_new(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        write = _writing(csrf)
        await client.put("/v1/admin/content/ru/a.b", json={"value": "live"}, headers=write)
        await client.post("/v1/admin/content/publish", headers=write)
        await client.put("/v1/admin/content/ru/a.b", json={"value": "draft"}, headers=write)
        await client.put("/v1/admin/content/ru/c.d", json={"value": "new"}, headers=write)
        result = await client.post("/v1/admin/content/discard", headers=write)
        assert result.json() == {"discarded": 2}
        rows = (await client.get("/v1/admin/content", headers=headers())).json()
    assert [(r["key"], r["draft_value"], r["dirty"]) for r in rows] == [("a.b", "live", False)]


async def test_reset_to_default_removes_override_on_publish(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        write = _writing(csrf)
        await client.put("/v1/admin/content/ru/a.b", json={"value": "live"}, headers=write)
        await client.post("/v1/admin/content/publish", headers=write)
        await client.put("/v1/admin/content/ru/a.b", json={"value": None}, headers=write)
        await client.post("/v1/admin/content/publish", headers=write)
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {}
        assert (await client.get("/v1/admin/content", headers=headers())).json() == []


async def test_restore_makes_old_value_a_draft(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        write = _writing(csrf)
        await client.put("/v1/admin/content/ru/a.b", json={"value": "one"}, headers=write)
        await client.post("/v1/admin/content/publish", headers=write)
        await client.put("/v1/admin/content/ru/a.b", json={"value": "two"}, headers=write)
        await client.post("/v1/admin/content/publish", headers=write)
        latest = (await client.get("/v1/admin/history", headers=headers())).json()[0]
        assert latest["diff"] == {"before": "one", "after": "two"}

        restored = await client.post(f"/v1/admin/history/{latest['id']}/restore", headers=write)
        assert restored.json()["draft_value"] == "one"
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {"a.b": "two"}
        await client.post("/v1/admin/content/publish", headers=write)
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {"a.b": "one"}


async def test_restore_unknown_entry_is_404(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.post("/v1/admin/history/999999/restore", headers=_writing(csrf))
    assert response.status_code == 404


@pytest.mark.parametrize(
    ("url", "value"),
    [
        ("/v1/admin/content/de/a.b", "x"),
        ("/v1/admin/content/ru/a..b", "x"),
        ("/v1/admin/content/ru/a.b", "x" * 10_001),
        ("/v1/admin/content/ru/a.b", "hidden​marker"),
    ],
    ids=["bad-locale", "bad-key", "too-long", "invisible-chars"],
)
async def test_bad_draft_input_rejected(app: FastAPI, url: str, value: str) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.put(url, json={"value": value}, headers=_writing(csrf))
    assert response.status_code == 422
    assert value not in response.text


async def test_admin_api_unavailable_without_secret(db_app: AppFactory, migrated_url: str) -> None:
    from tests.conftest import make_settings

    application = db_app(settings=make_settings(migrated_url, admin_secret_key=""))
    async with client_for(application) as client:
        response = await client.post(
            "/v1/admin/auth/login",
            json={"email": EMAIL, "password": PASSWORD, "totp": "123456"},
            headers={"X-Site-Key": SITE_KEY},
        )
    assert response.status_code == 503
