import io
import os
import uuid
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageCms, ImageOps, UnidentifiedImageError

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_PIXELS = 40_000_000
# next/image makes the sizes visitors get; this is only the master they are cut from.
MAX_SIDE = 2400
WEBP_QUALITY = 85
ACCEPTED_FORMATS = ("JPEG", "PNG", "WEBP")


class ImageRejected(Exception):
    pass


@dataclass(frozen=True)
class ProcessedImage:
    data: bytes
    width: int
    height: int


def _to_srgb(image: Image.Image) -> Image.Image:
    profile = image.info.get("icc_profile")
    if not profile:
        return image
    try:
        source = ImageCms.ImageCmsProfile(io.BytesIO(profile))
        converted = ImageCms.profileToProfile(image, source, ImageCms.createProfile("sRGB"))
    except (ImageCms.PyCMSError, OSError, ValueError):
        return image  # a broken profile should not cost the owner the photo
    return converted if converted is not None else image


def process_image(data: bytes) -> ProcessedImage:
    """Checks the real type and size, then writes a WebP with no metadata. Blocking."""
    try:
        with Image.open(io.BytesIO(data), formats=ACCEPTED_FORMATS) as source:
            # The header is read here and pixels are not decoded yet, so a bomb stops at this check.
            if source.width * source.height > MAX_PIXELS:
                raise ImageRejected
            upright = ImageOps.exif_transpose(source)
            has_alpha = upright.mode in ("RGBA", "LA", "PA") or "transparency" in upright.info
            image = _to_srgb(upright.convert("RGB")) if not has_alpha else upright.convert("RGBA")
            image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
            # A fresh image carries only pixels: no EXIF, GPS or colour profile.
            clean = Image.new(image.mode, image.size)
            clean.paste(image)
            output = io.BytesIO()
            clean.save(output, format="WEBP", quality=WEBP_QUALITY, method=4)
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        OSError,
        ValueError,
        SyntaxError,
    ) as exc:
        raise ImageRejected from exc
    return ProcessedImage(output.getvalue(), clean.width, clean.height)


def store_image(directory: Path, image: ProcessedImage) -> str:
    """Saves under a new unguessable name with the size in it. History may point at any old file."""
    directory.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}-{image.width}x{image.height}.webp"
    temporary = directory / f"{name}.tmp"
    temporary.write_bytes(image.data)
    os.replace(temporary, directory / name)
    return name
