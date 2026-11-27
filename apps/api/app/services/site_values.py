import re
from collections.abc import Callable

# content_overrides row scope for values shared by all languages (contacts, photos).
SITE_LOCALE = "xx"

MEDIA_NAME_PATTERN = r"[0-9a-f]{32}-[0-9]{1,5}x[0-9]{1,5}\.webp"
SITE_KEY_PATTERN = (
    r"^(contact\.(phone[123]|email|telegram|whatsapp|instagram|facebook)"
    r"|photo\.[A-Za-z0-9_-]{1,150})$"
)

_PHONE = re.compile(r"^\+?[0-9][0-9 ()-]{5,22}[0-9]$")
_EMAIL = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$")
_TELEGRAM = re.compile(r"^(?:https?://)?(?:t\.me/|telegram\.me/)?@?([A-Za-z0-9_]{5,32})/?$")
_WHATSAPP = re.compile(r"^(?:https?://)?(?:wa\.me/)?\+?([0-9 ()-]{7,24})/?$")
_INSTAGRAM = re.compile(r"^(?:https?://)?(?:www\.)?(?:instagram\.com/)?@?([A-Za-z0-9._]{1,30})/?$")
_FACEBOOK = re.compile(r"^(?:https?://)?(?:www\.|m\.)?(?:facebook\.com/)?([A-Za-z0-9.-]{1,80})/?$")
_MEDIA_NAME = re.compile(rf"^{MEDIA_NAME_PATTERN}$")


class InvalidSiteValue(ValueError):
    pass


def _matched(pattern: re.Pattern[str], value: str) -> str:
    match = pattern.match(value)
    if match is None:
        raise InvalidSiteValue
    return match.group(1)


def _phone(value: str) -> str:
    if _PHONE.match(value) is None:
        raise InvalidSiteValue
    return value


def _email(value: str) -> str:
    if len(value) > 254 or _EMAIL.match(value) is None:
        raise InvalidSiteValue
    return value


def _telegram(value: str) -> str:
    return f"https://t.me/{_matched(_TELEGRAM, value)}"


def _whatsapp(value: str) -> str:
    digits = re.sub(r"\D", "", _matched(_WHATSAPP, value))
    if not 7 <= len(digits) <= 15:
        raise InvalidSiteValue
    return f"https://wa.me/{digits}"


def _instagram(value: str) -> str:
    return f"https://www.instagram.com/{_matched(_INSTAGRAM, value)}/"


def _facebook(value: str) -> str:
    return f"https://www.facebook.com/{_matched(_FACEBOOK, value)}/"


_CONTACTS: dict[str, Callable[[str], str]] = {
    "contact.phone1": _phone,
    "contact.phone2": _phone,
    "contact.phone3": _phone,
    "contact.email": _email,
    "contact.telegram": _telegram,
    "contact.whatsapp": _whatsapp,
    "contact.instagram": _instagram,
    "contact.facebook": _facebook,
}
# The site needs one way to reach the company. Any other contact can be hidden by leaving it empty.
_REQUIRED = {"contact.phone1", "contact.email"}


def is_media_name(value: str) -> bool:
    return _MEDIA_NAME.match(value) is not None


def normalize_contact(key: str, value: str) -> str:
    """Returns the stored form. Links become canonical URLs, so no other scheme reaches an href."""
    value = value.strip()
    if value == "":
        if key in _REQUIRED:
            raise InvalidSiteValue
        return value
    return _CONTACTS[key](value)
