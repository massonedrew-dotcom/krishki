import { cookies } from "next/headers";

export type AdminMe = { id: string; email: string; role: string; csrf_token: string };

/** The signed-in admin according to the API, or null. Every admin page and the preview gate use this. */
export async function getAdmin(): Promise<AdminMe | null> {
  const base = process.env.API_BASE_URL;
  const siteKey = process.env.SITE_KEY;
  const session = (await cookies()).get("admin_session")?.value;
  if (!base || !siteKey || !session) return null;
  try {
    const response = await fetch(`${base}/v1/admin/auth/me`, {
      headers: { "X-Site-Key": siteKey, Cookie: `admin_session=${session}` },
      cache: "no-store",
    });
    return response.ok ? ((await response.json()) as AdminMe) : null;
  } catch {
    return null;
  }
}
