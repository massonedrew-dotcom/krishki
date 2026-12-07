import asyncio
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi import Path as PathParam
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.db.session import get_session
from app.models.admin import ContentOverride
from app.routers.admin_content import save_override
from app.routers.admin_deps import AdminContext, require_csrf, require_site
from app.schemas.admin import ContentDraft, ContentRow, MediaUploaded
from app.services.media import MAX_UPLOAD_BYTES, ImageRejected, process_image, store_image
from app.services.site_values import (
    SITE_KEY_PATTERN,
    SITE_LOCALE,
    InvalidSiteValue,
    is_media_name,
    normalize_contact,
)

router = APIRouter(prefix="/v1/admin", tags=["admin"], dependencies=[Depends(require_site)])

SiteKey = Annotated[str, PathParam(pattern=SITE_KEY_PATTERN)]


def _checked_value(media_dir: Path, key: str, value: str) -> str:
    if key.startswith("photo."):
        if not is_media_name(value) or not (media_dir / value).is_file():
            raise InvalidSiteValue
        return value
    return normalize_contact(key, value)


@router.put("/site/{key}", response_model=ContentRow)
async def save_site_value(
    key: SiteKey,
    payload: ContentDraft,
    request: Request,
    context: Annotated[AdminContext, Depends(require_csrf)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ContentOverride:
    """A draft contact or photo, shared by all languages. value=None restores the default."""
    value = payload.value
    if value is not None:
        try:
            value = _checked_value(Path(request.app.state.settings.media_dir), key, value)
        except InvalidSiteValue as exc:
            raise ApiError(422, "invalid_value", "Invalid value") from exc
    return await save_override(session, SITE_LOCALE, key, value, context.admin.id)


@router.post("/media", response_model=MediaUploaded, status_code=201)
async def upload_media(
    request: Request,
    _: Annotated[AdminContext, Depends(require_csrf)],
) -> MediaUploaded:
    """Body is the raw image file. Nothing goes live until it is saved to a photo and published."""
    received = bytearray()
    async for chunk in request.stream():
        received += chunk
        if len(received) > MAX_UPLOAD_BYTES:
            raise ApiError(413, "too_large", "File is too large")
    try:
        image = await asyncio.to_thread(process_image, bytes(received))
    except ImageRejected as exc:
        raise ApiError(415, "unsupported_image", "Not a supported image") from exc
    directory = Path(request.app.state.settings.media_dir)
    name = await asyncio.to_thread(store_image, directory, image)
    return MediaUploaded(name=name, width=image.width, height=image.height)
