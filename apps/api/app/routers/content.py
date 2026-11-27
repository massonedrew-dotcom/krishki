from pathlib import Path as FilePath
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.db.session import get_session
from app.models.admin import ContentOverride
from app.models.lead import Lang
from app.routers.admin_deps import require_site
from app.services.site_values import MEDIA_NAME_PATTERN, SITE_LOCALE

router = APIRouter(prefix="/v1", tags=["content"], dependencies=[Depends(require_site)])


async def _published(session: AsyncSession, locale: str) -> dict[str, str]:
    rows = await session.execute(
        select(ContentOverride.key, ContentOverride.published_value).where(
            ContentOverride.locale == locale,
            ContentOverride.published_value.is_not(None),
        )
    )
    return {key: value for key, value in rows.all() if value is not None}


@router.get("/content/{locale}", response_model=dict[str, str])
async def published_content(
    locale: Lang, session: Annotated[AsyncSession, Depends(get_session)]
) -> dict[str, str]:
    """Published strings that differ from the JSON files. Read by the Next.js server."""
    return await _published(session, locale.value)


@router.get("/site", response_model=dict[str, str])
async def published_site(session: Annotated[AsyncSession, Depends(get_session)]) -> dict[str, str]:
    """Published contacts and photos that differ from the defaults. Read by the Next.js server."""
    return await _published(session, SITE_LOCALE)


@router.get("/media/{name}", response_class=FileResponse)
async def media_file(
    name: Annotated[str, Path(pattern=f"^{MEDIA_NAME_PATTERN}$")], request: Request
) -> FileResponse:
    path = FilePath(request.app.state.settings.media_dir) / name
    if not path.is_file():
        raise ApiError(404, "not_found", "Not found")
    return FileResponse(path, media_type="image/webp")
