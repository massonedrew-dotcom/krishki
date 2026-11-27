import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.models.admin import AuditLog
from app.models.lead import Direction, Lang, Lead, LeadEvent, LeadStatus
from tests.conftest import client_for, headers
from tests.test_admin_api import AppFactory, FakeRevalidator, _create_admin, _login, _writing


async def _lead(
    app: FastAPI, name: str, age_days: int = 0, status: LeadStatus = LeadStatus.new
) -> str:
    sm: async_sessionmaker[Any] = app.state.sessionmaker
    lead_id = uuid.uuid4()
    async with sm() as session:
        session.add(
            Lead(
                id=lead_id,
                created_at=datetime.now(UTC) - timedelta(days=age_days),
                name=name,
                phone="+998901234567",
                country="Kazakhstan",
                direction=Direction.export,
                lang=Lang.ru,
                ip_hash="secret-ip-hash",
                user_agent="secret-browser",
                status=status,
            )
        )
        await session.commit()
    return str(lead_id)


@pytest.fixture
async def app(db_app: AppFactory) -> FastAPI:
    application = db_app()
    application.state.revalidator = FakeRevalidator()
    await _create_admin(application)
    return application


async def test_leads_need_login(app: FastAPI) -> None:
    async with client_for(app) as client:
        assert (await client.get("/v1/admin/leads")).status_code == 401
        assert (await client.get("/v1/admin/leads", headers=headers())).status_code == 401


async def test_leads_are_newest_first_with_counts_and_no_tracking_fields(app: FastAPI) -> None:
    await _lead(app, "Old", age_days=3)
    await _lead(app, "Fresh")
    await _lead(app, "Junk", age_days=1, status=LeadStatus.spam)
    async with client_for(app) as client:
        await _login(client)
        body = (await client.get("/v1/admin/leads", headers=headers())).json()
    assert [item["name"] for item in body["items"]] == ["Fresh", "Junk", "Old"]
    assert body["counts"] == {"new": 2, "spam": 1}
    assert "ip_hash" not in body["items"][0]
    assert "user_agent" not in body["items"][0]


async def test_leads_filter_and_paging(app: FastAPI) -> None:
    await _lead(app, "A", age_days=2)
    await _lead(app, "B", age_days=1)
    await _lead(app, "Junk", status=LeadStatus.spam)
    async with client_for(app) as client:
        await _login(client)
        filtered = await client.get("/v1/admin/leads?status=new", headers=headers())
        assert [item["name"] for item in filtered.json()["items"]] == ["B", "A"]
        assert filtered.json()["counts"] == {"new": 2, "spam": 1}
        second = await client.get("/v1/admin/leads?status=new&limit=1&offset=1", headers=headers())
        assert [item["name"] for item in second.json()["items"]] == ["A"]
        for bad in ("status=nope", "limit=0", "limit=100000", "offset=-1"):
            assert (
                await client.get(f"/v1/admin/leads?{bad}", headers=headers())
            ).status_code == 422


async def test_status_change_is_recorded_twice(app: FastAPI) -> None:
    lead_id = await _lead(app, "Client")
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.put(
            f"/v1/admin/leads/{lead_id}/status",
            json={"status": "in_progress"},
            headers=_writing(csrf),
        )
        assert response.status_code == 200
        assert response.json()["status"] == "in_progress"

        logged = await client.get("/v1/admin/history?entity=lead", headers=headers())
        assert logged.json()[0]["entity_id"] == lead_id
        assert logged.json()[0]["diff"] == {"before": "new", "after": "in_progress"}
        assert "Client" not in logged.text
        content = await client.get("/v1/admin/history?entity=content", headers=headers())
        assert content.json() == []

    sm: async_sessionmaker[Any] = app.state.sessionmaker
    async with sm() as session:
        events = (await session.execute(select(LeadEvent))).scalars().all()
    assert [(event.type, event.payload["after"]) for event in events] == [
        ("status_changed", "in_progress")
    ]


async def test_same_status_writes_nothing(app: FastAPI) -> None:
    lead_id = await _lead(app, "Client")
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.put(
            f"/v1/admin/leads/{lead_id}/status", json={"status": "new"}, headers=_writing(csrf)
        )
        assert response.status_code == 200
    sm: async_sessionmaker[Any] = app.state.sessionmaker
    async with sm() as session:
        assert (await session.execute(select(AuditLog))).first() is None


async def test_status_change_is_guarded(app: FastAPI) -> None:
    lead_id = await _lead(app, "Client")
    path = f"/v1/admin/leads/{lead_id}/status"
    async with client_for(app) as client:
        anonymous = await client.put(path, json={"status": "won"}, headers=headers())
        assert anonymous.status_code == 401
        csrf = await _login(client)
        no_token = await client.put(path, json={"status": "won"}, headers=headers())
        assert no_token.status_code == 403
        bad = await client.put(path, json={"status": "nope"}, headers=_writing(csrf))
        assert bad.status_code == 422
        extra = await client.put(path, json={"status": "won", "name": "x"}, headers=_writing(csrf))
        assert extra.status_code == 422
        missing = await client.put(
            f"/v1/admin/leads/{uuid.uuid4()}/status",
            json={"status": "won"},
            headers=_writing(csrf),
        )
        assert missing.status_code == 404


async def test_lead_history_entry_cannot_be_restored_as_content(app: FastAPI) -> None:
    lead_id = await _lead(app, "Client")
    async with client_for(app) as client:
        csrf = await _login(client)
        await client.put(
            f"/v1/admin/leads/{lead_id}/status", json={"status": "won"}, headers=_writing(csrf)
        )
        entry = (await client.get("/v1/admin/history", headers=headers())).json()[0]
        restored = await client.post(
            f"/v1/admin/history/{entry['id']}/restore", headers=_writing(csrf)
        )
        assert restored.status_code == 404
