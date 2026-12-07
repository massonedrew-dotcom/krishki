import base64
import hashlib
import hmac
import secrets
import time

import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from cryptography.fernet import Fernet, InvalidToken

TOTP_INTERVAL = 30
_hasher = PasswordHasher()
# Verified when the account does not exist, so response time does not reveal valid emails.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def _fernet(secret_key: str) -> Fernet:
    digest = hashlib.sha256(b"totp:" + secret_key.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_totp_secret(secret: str, secret_key: str) -> str:
    return _fernet(secret_key).encrypt(secret.encode()).decode()


def decrypt_totp_secret(encrypted: str, secret_key: str) -> str | None:
    try:
        return _fernet(secret_key).decrypt(encrypted.encode()).decode()
    except InvalidToken:
        return None


def verify_totp(secret: str, code: str, last_step: int, now: float | None = None) -> int | None:
    """Time step of a valid, unused code (one step of clock drift allowed), else None."""
    moment = time.time() if now is None else now
    totp = pyotp.TOTP(secret, interval=TOTP_INTERVAL)
    current = int(moment // TOTP_INTERVAL)
    for step in (current - 1, current, current + 1):
        if step > last_step and hmac.compare_digest(totp.at(step * TOTP_INTERVAL), code):
            return step
    return None


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_token_for(session_token: str, secret_key: str) -> str:
    return hmac.new(
        ("csrf:" + secret_key).encode(), session_token.encode(), hashlib.sha256
    ).hexdigest()
