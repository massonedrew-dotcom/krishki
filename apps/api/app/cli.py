"""Admin accounts are created only here; there is no public sign-up or email reset.

    uv run python -m app.cli create-admin owner@example.com
    uv run python -m app.cli reset-admin owner@example.com

The password is asked for interactively, or read from the variable named by --password-env.
The sign-in QR link for the authenticator app is printed once and never logged.
"""

import argparse
import asyncio
import getpass
import os
import sys

import pyotp
from sqlalchemy import delete, select

from app.core.config import get_settings
from app.db.session import make_engine, make_sessionmaker
from app.models.admin import Admin, AdminSession
from app.services.admin_auth import encrypt_totp_secret, hash_password

MIN_PASSWORD_LENGTH = 12


def _read_password(env_name: str | None) -> str:
    password = os.environ.get(env_name, "") if env_name else getpass.getpass("Password: ")
    if len(password) < MIN_PASSWORD_LENGTH:
        sys.exit(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    return password


async def _run(command: str, email: str, password: str) -> str:
    settings = get_settings()
    if settings.admin_secret_key is None:
        sys.exit("ADMIN_SECRET_KEY is not set.")
    secret = pyotp.random_base32()
    encrypted = encrypt_totp_secret(secret, settings.admin_secret_key.get_secret_value())
    engine = make_engine(settings.database_url.get_secret_value())
    sessionmaker = make_sessionmaker(engine)
    try:
        async with sessionmaker() as session:
            admin = (
                await session.execute(select(Admin).where(Admin.email == email))
            ).scalar_one_or_none()
            if command == "create-admin":
                if admin is not None:
                    sys.exit("This admin already exists; use reset-admin.")
                session.add(
                    Admin(
                        email=email,
                        password_hash=hash_password(password),
                        totp_secret_enc=encrypted,
                    )
                )
            else:
                if admin is None:
                    sys.exit("No such admin.")
                admin.password_hash = hash_password(password)
                admin.totp_secret_enc = encrypted
                admin.last_totp_step = 0
                await session.execute(delete(AdminSession).where(AdminSession.admin_id == admin.id))
            await session.commit()
    finally:
        await engine.dispose()
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name="ELIT KONSERVA")


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage admin accounts")
    parser.add_argument("command", choices=["create-admin", "reset-admin"])
    parser.add_argument("email")
    parser.add_argument("--password-env", help="read the password from this environment variable")
    args = parser.parse_args()
    password = _read_password(args.password_env)
    uri = asyncio.run(_run(args.command, args.email.strip().lower(), password))
    sys.stdout.write(f"Authenticator link (shown once):\n{uri}\n")


if __name__ == "__main__":
    main()
