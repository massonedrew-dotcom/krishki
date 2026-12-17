import { describe, expect, it } from "vitest";
import { checkAdminRequest, MAX_ADMIN_BODY_BYTES } from "./admin-proxy-guard";

const base = { method: "POST", path: ["site", "photos"], contentLength: "100", hasSessionCookie: true };

describe("checkAdminRequest", () => {
  it("lets GET through without a body check", () => {
    expect(checkAdminRequest({ ...base, method: "GET", contentLength: null, hasSessionCookie: false })).toBeNull();
  });

  it("lets a sized request with a session through", () => {
    expect(checkAdminRequest(base)).toBeNull();
  });

  it("rejects a write without a session cookie before reading the body", () => {
    expect(checkAdminRequest({ ...base, hasSessionCookie: false })).toEqual({ status: 401, code: "unauthorized" });
  });

  it("allows login without a session cookie", () => {
    expect(checkAdminRequest({ ...base, path: ["auth", "login"], hasSessionCookie: false })).toBeNull();
  });

  it("requires a Content-Length", () => {
    expect(checkAdminRequest({ ...base, contentLength: null })?.status).toBe(411);
    expect(checkAdminRequest({ ...base, contentLength: "abc" })?.status).toBe(411);
  });

  it("rejects bodies over the limit", () => {
    expect(checkAdminRequest({ ...base, contentLength: String(MAX_ADMIN_BODY_BYTES + 1) })?.status).toBe(413);
    expect(checkAdminRequest({ ...base, contentLength: String(MAX_ADMIN_BODY_BYTES) })).toBeNull();
  });
});
