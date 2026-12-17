/** Largest body the admin proxy forwards: the API caps photo uploads at 15 MB, plus multipart overhead. */
export const MAX_ADMIN_BODY_BYTES = 16 * 1024 * 1024;

/** The only admin call that runs before a session exists. */
const PUBLIC_PATHS = new Set(["auth/login"]);

export type GuardInput = {
  method: string;
  path: readonly string[];
  contentLength: string | null;
  hasSessionCookie: boolean;
};

export type GuardResult = { status: 401 | 411 | 413; code: string } | null;

/**
 * Checks that run before the proxy reads a request body, so an anonymous client cannot make the
 * server buffer large bodies. The API still does the real session and CSRF checks.
 */
export function checkAdminRequest({ method, path, contentLength, hasSessionCookie }: GuardInput): GuardResult {
  if (method === "GET") return null;
  if (!hasSessionCookie && !PUBLIC_PATHS.has(path.join("/"))) return { status: 401, code: "unauthorized" };
  if (contentLength === null) return { status: 411, code: "length_required" };
  const length = Number(contentLength);
  if (!Number.isInteger(length) || length < 0) return { status: 411, code: "length_required" };
  if (length > MAX_ADMIN_BODY_BYTES) return { status: 413, code: "too_large" };
  return null;
}
