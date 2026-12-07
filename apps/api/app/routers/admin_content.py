import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.db.session import get_session
from app.models.admin import AuditLog, ContentOverride
from app.models.lead import Lang
from app.routers.admin_deps import AdminContext, current_admin, require_csrf, require_site
from app.schemas.admin import (
    ContentDraft,
    ContentRow,
    DiscardResult,
    HistoryEntry,
    MessageKey,
    PublishResult,
)
from app.services.revalidate import SiteRevalidator

router = APIRouter(prefix="/v1/admin", tags=["admin"], dependencies=[Depends(require_site)])

HISTORY_LIMIT = 100


async def save_override(
    session: AsyncSession, locale: str, key: str, value: str | None, admin_id: uuid.UUID
) -> ContentOverride:
    statement = (
        insert(ContentOverride)
        .values(
            locale=locale,
            key=key,
            draft_value=value,
            dirty=True,
            updated_by=admin_id,
            updated_at=datetime.now(UTC),
        )
        .on_conflict_do_update(
            index_elements=["locale", "key"],
            set_={
                "draft_value": value,
                "dirty": True,
                "updated_by": admin_id,
                "updated_at": datetime.now(UTC),
            },
        )
        .returning(ContentOverride)
    )
    row = (await session.execute(statement)).scalar_one()
    await session.commit()
    return row


@router.get("/content", response_model=list[ContentRow])
async def list_content(
    _: Annotated[AdminContext, Depends(current_admin)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[ContentOverride]:
    rows = await session.execute(
        select(ContentOverride).order_by(ContentOverride.locale, ContentOverride.key)
    )
    return list(rows.scalars())


@router.put("/content/{locale}/{key}", response_model=ContentRow)
async def save_draft(
    locale: Lang,
    key: MessageKey,
    payload: ContentDraft,
    context: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ContentOverride:
    return await save_override(session, locale.value, key, payload.value, context.admin.id)


@router.post("/content/publish", response_model=PublishResult)
async def publish(
    request: Request,
    context: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> PublishResult:
    rows = (
        await session.execute(
            select(ContentOverride).where(ContentOverride.dirty).with_for_update()
        )
    ).scalars()
    published = 0
    for row in rows:
        session.add(
            AuditLog(
                admin_id=context.admin.id,
                action="publish",
                entity="content",
                entity_id=f"{row.locale}:{row.key}",
                diff={"before": row.published_value, "after": row.draft_value},
            )
        )
        published += 1
        if row.draft_value is None:
            await session.delete(row)
        else:
            row.published_value = row.draft_value
            row.dirty = False
            row.updated_by = context.admin.id
            row.updated_at = datetime.now(UTC)
    await session.commit()

    revalidator: SiteRevalidator = request.app.state.revalidator
    revalidated = await revalidator.revalidate() if published else True
    return PublishResult(published=published, revalidated=revalidated)


@router.post("/content/discard", response_model=DiscardResult)
async def discard(
    _: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> DiscardResult:
    rows = (
        await session.execute(
            select(ContentOverride).where(ContentOverride.dirty).with_for_update()
        )
    ).scalars()
    discarded = 0
    for row in rows:
        discarded += 1
        if row.published_value is None:
            await session.delete(row)
        else:
            row.draft_value = row.published_value
            row.dirty = False
    await session.commit()
    return DiscardResult(discarded=discarded)


@router.get("/history", response_model=list[HistoryEntry])
async def history(
    _: Annotated[AdminContext, Depends(current_admin)],
    session: Annotated[AsyncSession, Depends(get_session)],
    entity: Annotated[str | None, Query(max_length=50)] = None,
) -> list[AuditLog]:
    statement = select(AuditLog).order_by(AuditLog.id.desc()).limit(HISTORY_LIMIT)
    if entity is not None:
        statement = statement.where(AuditLog.entity == entity)
    rows = await session.execute(statement)
    return list(rows.scalars())


@router.post("/history/{entry_id}/restore", response_model=ContentRow)
async def restore(
    entry_id: int,
    context: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ContentOverride:
    """Puts the value from before that publish back as a draft; it goes live on the next publish."""
    entry = await session.get(AuditLog, entry_id)
    if entry is None or entry.entity != "content":
        raise ApiError(404, "not_found", "Not found")
    locale, key = entry.entity_id.split(":", 1)
    before = entry.diff.get("before")
    value = before if isinstance(before, str) else None
    return await save_override(session, locale, key, value, context.admin.id)
