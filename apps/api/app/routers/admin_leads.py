import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.db.session import get_session
from app.models.admin import AuditLog
from app.models.lead import Lead, LeadEvent, LeadStatus
from app.routers.admin_deps import AdminContext, current_admin, require_csrf, require_site
from app.schemas.admin import LeadPage, LeadRow, LeadStatusChange

router = APIRouter(prefix="/v1/admin", tags=["admin"], dependencies=[Depends(require_site)])

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 200


@router.get("/leads", response_model=LeadPage)
async def list_leads(
    _: Annotated[AdminContext, Depends(current_admin)],
    session: Annotated[AsyncSession, Depends(get_session)],
    status: LeadStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> LeadPage:
    """Newest first. Counts cover all leads, so the filter can show them whatever is selected."""
    statement = select(Lead).order_by(Lead.created_at.desc(), Lead.id)
    if status is not None:
        statement = statement.where(Lead.status == status)
    rows = await session.execute(statement.limit(limit).offset(offset))
    counts = await session.execute(select(Lead.status, func.count()).group_by(Lead.status))
    return LeadPage(
        items=[LeadRow.model_validate(lead) for lead in rows.scalars()],
        counts={lead_status.value: count for lead_status, count in counts.all()},
    )


@router.put("/leads/{lead_id}/status", response_model=LeadRow)
async def change_status(
    lead_id: uuid.UUID,
    payload: LeadStatusChange,
    context: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Lead:
    lead = await session.get(Lead, lead_id, with_for_update=True)
    if lead is None:
        raise ApiError(404, "not_found", "Not found")
    before = lead.status
    if before != payload.status:
        lead.status = payload.status
        change = {"before": before.value, "after": payload.status.value}
        session.add(LeadEvent(lead_id=lead.id, type="status_changed", payload=change))
        session.add(
            AuditLog(
                admin_id=context.admin.id,
                action="status",
                entity="lead",
                entity_id=str(lead.id),
                diff=change,
            )
        )
        await session.commit()
    return lead
