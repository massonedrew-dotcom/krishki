import asyncio
import io
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from PIL import Image

from app.services.media import MAX_UPLOAD_BYTES
from tests.conftest import client_for, headers, make_settings
from tests.test_admin_api import AppFactory, FakeRevalidator, _create_admin, _login, _writing


def _picture(fmt: str = "JPEG", size: tuple[int, int] = (64, 48), **options: Any) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", size, (200, 30, 30)).save(output, format=fmt, **options)
    return output.getvalue()


@pytest.fixture
async def app(db_app: AppFactory, migrated_url: str, tmp_path: Path) -> FastAPI:
    application = db_app(settings=make_settings(migrated_url, media_dir=str(tmp_path)))
    application.state.revalidator = FakeRevalidator()
    await _create_admin(application)
    return application


async def _upload(client: httpx.AsyncClient, csrf: str, body: bytes) -> httpx.Response:
    return await client.post("/v1/admin/media", content=body, headers=_writing(csrf))


@pytest.mark.parametrize(
    ("key", "value", "stored"),
    [
        ("contact.phone2", " +998 91 152-42-03 ", "+998 91 152-42-03"),
        ("contact.email", "sales@example.uz", "sales@example.uz"),
        ("contact.telegram", "@krishki_uz", "https://t.me/krishki_uz"),
        ("contact.telegram", "https://t.me/krishki_uz/", "https://t.me/krishki_uz"),
        ("contact.whatsapp", "+998 97 590-88-22", "https://wa.me/998975908822"),
        ("contact.instagram", "krishki.uz", "https://www.instagram.com/krishki.uz/"),
        (
            "contact.facebook",
            "https://m.facebook.com/krishkiuz",
            "https://www.facebook.com/krishkiuz/",
        ),
        ("contact.facebook", "", ""),
    ],
)
async def test_contact_is_stored_in_canonical_form(
    app: FastAPI, key: str, value: str, stored: str
) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.put(
            f"/v1/admin/site/{key}", json={"value": value}, headers=_writing(csrf)
        )
        assert response.status_code == 200, response.text
        assert response.json()["draft_value"] == stored
        assert response.json()["locale"] == "xx"


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("contact.phone1", ""),
        ("contact.email", ""),
        ("contact.email", "not-an-email"),
        ("contact.phone2", "call me"),
        ("contact.telegram", "javascript:alert(1)"),
        ("contact.telegram", "https://evil.example/krishki_uz"),
        ("contact.instagram", "https://evil.example/a"),
        ("contact.facebook", "https://facebook.com/a/../../evil"),
        ("contact.whatsapp", "data:text/html,x"),
        ("photo.photos__rings", "missing-file.webp"),
        ("photo.photos__rings", "../../etc/passwd"),
        ("photo.photos__rings", f"{'a' * 32}-10x10.webp"),
    ],
)
async def test_bad_site_value_is_refused(app: FastAPI, key: str, value: str) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.put(
            f"/v1/admin/site/{key}", json={"value": value}, headers=_writing(csrf)
        )
        assert response.status_code == 422


async def test_unknown_site_key_is_refused(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await client.put(
            "/v1/admin/site/contact.fax", json={"value": "1"}, headers=_writing(csrf)
        )
        assert response.status_code == 422


async def test_site_value_needs_login_and_csrf(app: FastAPI) -> None:
    async with client_for(app) as client:
        anonymous = await client.put(
            "/v1/admin/site/contact.email", json={"value": "a@b.uz"}, headers=headers()
        )
        assert anonymous.status_code == 401
        await _login(client)
        no_token = await client.put(
            "/v1/admin/site/contact.email", json={"value": "a@b.uz"}, headers=headers()
        )
        assert no_token.status_code == 403


async def test_contact_goes_live_only_after_publish_and_can_be_rolled_back(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        await client.put(
            "/v1/admin/site/contact.phone1",
            json={"value": "+998 90 000-00-00"},
            headers=_writing(csrf),
        )
        assert (await client.get("/v1/site", headers=headers())).json() == {}

        published = await client.post("/v1/admin/content/publish", headers=_writing(csrf))
        assert published.json()["published"] == 1
        assert (await client.get("/v1/site", headers=headers())).json() == {
            "contact.phone1": "+998 90 000-00-00"
        }

        entry = (await client.get("/v1/admin/history", headers=headers())).json()[0]
        assert entry["entity_id"] == "xx:contact.phone1"
        restored = await client.post(
            f"/v1/admin/history/{entry['id']}/restore", headers=_writing(csrf)
        )
        assert restored.json()["draft_value"] is None
        await client.post("/v1/admin/content/publish", headers=_writing(csrf))
        assert (await client.get("/v1/site", headers=headers())).json() == {}


async def test_site_values_stay_out_of_language_content(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        await client.put(
            "/v1/admin/site/contact.email", json={"value": "a@b.uz"}, headers=_writing(csrf)
        )
        await client.post("/v1/admin/content/publish", headers=_writing(csrf))
        assert (await client.get("/v1/content/ru", headers=headers())).json() == {}
        assert (await client.get("/v1/content/xx", headers=headers())).status_code == 422


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
async def test_upload_makes_a_webp_named_with_its_size(app: FastAPI, fmt: str) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await _upload(client, csrf, _picture(fmt))
        assert response.status_code == 201, response.text
        body = response.json()
        assert (body["width"], body["height"]) == (64, 48)
        assert body["name"].endswith("-64x48.webp")

        served = await client.get(f"/v1/media/{body['name']}", headers=headers())
        assert served.status_code == 200
        assert served.headers["content-type"] == "image/webp"
        assert Image.open(io.BytesIO(served.content)).format == "WEBP"


async def test_upload_removes_metadata_and_applies_orientation(app: FastAPI) -> None:
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90 degrees
    exif[0x010F] = "Secret camera"
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await _upload(client, csrf, _picture("JPEG", (64, 48), exif=exif))
        body = response.json()
        assert (body["width"], body["height"]) == (48, 64)
        served = await client.get(f"/v1/media/{body['name']}", headers=headers())
        stored = Image.open(io.BytesIO(served.content))
        assert not stored.getexif()
        assert "icc_profile" not in stored.info
        assert b"Secret camera" not in served.content


async def test_upload_shrinks_huge_pictures_to_the_master_size(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await _upload(client, csrf, _picture("PNG", (3000, 1500)))
        assert (response.json()["width"], response.json()["height"]) == (2400, 1200)


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"not an image at all",
        b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
        b"GIF89a" + b"\x00" * 64,
    ],
)
async def test_upload_refuses_what_is_not_a_picture(app: FastAPI, body: bytes) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        assert (await _upload(client, csrf, body)).status_code == 415


async def test_upload_refuses_pixel_bomb(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        bomb = _picture("PNG", (7000, 6000))
        assert (await _upload(client, csrf, bomb)).status_code == 415


async def test_upload_refuses_oversized_file(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        response = await _upload(client, csrf, b"x" * (MAX_UPLOAD_BYTES + 1))
        assert response.status_code == 413


async def test_upload_needs_login_and_csrf(app: FastAPI, tmp_path: Path) -> None:
    async with client_for(app) as client:
        assert (
            await client.post("/v1/admin/media", content=_picture(), headers=headers())
        ).status_code == 401
        await _login(client)
        assert (
            await client.post("/v1/admin/media", content=_picture(), headers=headers())
        ).status_code == 403
    assert await asyncio.to_thread(lambda: list(tmp_path.iterdir())) == []


async def test_uploaded_photo_can_be_published(app: FastAPI) -> None:
    async with client_for(app) as client:
        csrf = await _login(client)
        name = (await _upload(client, csrf, _picture())).json()["name"]
        saved = await client.put(
            "/v1/admin/site/photo.photos__rings", json={"value": name}, headers=_writing(csrf)
        )
        assert saved.status_code == 200
        await client.post("/v1/admin/content/publish", headers=_writing(csrf))
        assert (await client.get("/v1/site", headers=headers())).json() == {
            "photo.photos__rings": name
        }


async def test_media_needs_site_key_and_refuses_bad_names(app: FastAPI) -> None:
    async with client_for(app) as client:
        assert (await client.get(f"/v1/media/{'a' * 32}-1x1.webp")).status_code == 401
        missing = await client.get(f"/v1/media/{'a' * 32}-1x1.webp", headers=headers())
        assert missing.status_code == 404
        for name in ("secret.txt", "..%2F..%2Fetc%2Fpasswd", f"{'a' * 32}-1x1.png"):
            response = await client.get(f"/v1/media/{name}", headers=headers())
            assert response.status_code in (404, 422)
