import re
import uuid
from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.models.lead import Direction, Lang, LeadStatus, Product

MessageKey = Annotated[
    str, StringConstraints(pattern=r"^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$", max_length=200)
]
MAX_VALUE_LENGTH = 10_000


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    password: Annotated[str, StringConstraints(max_length=200)]
    totp: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


class AdminMe(BaseModel):
    id: uuid.UUID
    email: str
    role: str
    csrf_token: str


class ContentRow(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    # ru, uz, en, or xx for values shared by all languages (contacts, photos).
    locale: str
    key: str
    draft_value: str | None
    published_value: str | None
    dirty: bool
    updated_at: datetime


class ContentDraft(BaseModel):
    """A new draft. value=None resets the string to the default from the JSON file."""

    model_config = ConfigDict(extra="forbid")

    value: str | None = Field(max_length=MAX_VALUE_LENGTH)

    @field_validator("value")
    @classmethod
    def _no_invisible_markers(cls, value: str | None) -> str | None:
        # U+200B, U+200C and U+2060 carry preview markers; a marker in saved text would break them.
        if value is not None and re.search("[​‌⁠]", value):
            raise ValueError("invisible characters are not allowed")
        return value


class MediaUploaded(BaseModel):
    name: str
    width: int
    height: int


class PublishResult(BaseModel):
    published: int
    revalidated: bool


class DiscardResult(BaseModel):
    discarded: int


class LeadRow(BaseModel):
    """What the owner needs to answer a lead. The IP hash and browser string stay out of it."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    created_at: datetime
    name: str
    company: str | None
    phone: str
    email: str | None
    country: str
    direction: Direction
    product: Product
    volume_range: str | None
    message: str | None
    lang: Lang
    source_page: str | None
    utm_source: str | None
    utm_campaign: str | None
    status: LeadStatus


class LeadPage(BaseModel):
    items: list[LeadRow]
    counts: dict[str, int]


class LeadStatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: LeadStatus


class HistoryEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    action: str
    entity: str
    entity_id: str
    diff: dict[str, Any]
    at: datetime
