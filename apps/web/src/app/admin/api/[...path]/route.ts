import { NextResponse, type NextRequest } from "next/server";
import { checkAdminRequest } from "@/lib/admin-proxy-guard";

/** Set by the API on login (apps/api/app/routers/admin_deps.py). */
const SESSION_COOKIE = "admin_session";

type Context = { params: Promise<{ path: string[] }> };

const SAFE_SEGMENT = /^[A-Za-z0-9_.-]+$/;
const TIMEOUT_MS = 60_000;

/** Same-origin bridge to /v1/admin/*: the browser never sees the site key or the API address. */
async function forward(request: NextRequest, { params }: Context): Promise<NextResponse> {
  const base = process.env.API_BASE_URL;
  const siteKey = process.env.SITE_KEY;
  if (!base || !siteKey) return NextResponse.json({ error: { code: "unavailable" } }, { status: 503 });

  const { path } = await params;
  if (path.some((segment) => !SAFE_SEGMENT.test(segment) || segment === "." || segment === "..")) {
    return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  }

  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: { code: "forbidden" } }, { status: 403 });
    }
  }

  const rejected = checkAdminRequest({
    method: request.method,
    path,
    contentLength: request.headers.get("content-length"),
    hasSessionCookie: request.cookies.has(SESSION_COOKIE),
  });
  if (rejected) return NextResponse.json({ error: { code: rejected.code } }, { status: rejected.status });

  const headers = new Headers({ "X-Site-Key": siteKey });
  for (const name of ["cookie", "content-type", "x-csrf-token", "user-agent", "x-forwarded-for"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const response = await fetch(`${base}/v1/admin/${path.join("/")}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      // Bytes, not text: photos are uploaded through here too.
      body: request.method === "GET" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const result = new NextResponse(response.status === 204 ? null : await response.text(), {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "application/json", "cache-control": "no-store" },
    });
    for (const cookie of response.headers.getSetCookie()) result.headers.append("set-cookie", cookie);
    return result;
  } catch {
    return NextResponse.json({ error: { code: "unavailable" } }, { status: 503 });
  }
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
