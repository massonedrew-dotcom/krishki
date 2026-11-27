import { NextResponse, type NextRequest } from "next/server";

type Context = { params: Promise<{ name: string }> };

const MEDIA_NAME = /^[0-9a-f]{32}-[0-9]{1,5}x[0-9]{1,5}\.webp$/;
const TIMEOUT_MS = 10_000;
const NOT_FOUND = { status: 404 };

/** Uploaded photos. A name is never reused for another picture, so browsers may keep the file for good. */
export async function GET(_: NextRequest, { params }: Context): Promise<NextResponse> {
  const { name } = await params;
  const base = process.env.API_BASE_URL;
  const siteKey = process.env.SITE_KEY;
  if (!base || !siteKey || !MEDIA_NAME.test(name)) return new NextResponse(null, NOT_FOUND);
  try {
    const response = await fetch(`${base}/v1/media/${name}`, {
      headers: { "X-Site-Key": siteKey },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return new NextResponse(null, NOT_FOUND);
    return new NextResponse(response.body, {
      headers: {
        "content-type": "image/webp",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
