import { cache } from "react";
import { cookies, draftMode, headers } from "next/headers";
import { buildContacts, type Contacts } from "@/lib/contacts";
import { applyOverrides, markMessages, type MessageTree } from "./overlay";
import { photoOverrides, type PhotoOverride } from "./photos";

export const CONTENT_TAG = "content";
const ADMIN_COOKIE = "admin_session";
// content_overrides scope of values shared by all languages (apps/api/app/services/site_values.py).
const SITE_SCOPE = "xx";
const REVALIDATE_SECONDS = 60;
const TIMEOUT_MS = 1500;

type DraftRow = { locale: string; key: string; draft_value: string | null };
export type Content = { messages: MessageTree; previewKeys: string[] | null };

function apiConfig(): { base: string; siteKey: string } | null {
  const base = process.env.API_BASE_URL;
  const siteKey = process.env.SITE_KEY;
  return base && siteKey ? { base, siteKey } : null;
}

/** Published overrides. Any failure means "no overrides", so the site always renders from the JSON files. */
async function fetchPublished(locale: string): Promise<Record<string, string>> {
  const api = apiConfig();
  if (!api) return {};
  try {
    const response = await fetch(`${api.base}/v1/content/${locale}`, {
      headers: { "X-Site-Key": api.siteKey },
      next: { revalidate: REVALIDATE_SECONDS, tags: [CONTENT_TAG] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Published contacts and photos. Same fallback: no values means the site's defaults. */
async function fetchPublishedSite(): Promise<Record<string, string>> {
  const api = apiConfig();
  if (!api) return {};
  try {
    const response = await fetch(`${api.base}/v1/site`, {
      headers: { "X-Site-Key": api.siteKey },
      next: { revalidate: REVALIDATE_SECONDS, tags: [CONTENT_TAG] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** All current drafts, or null unless the visitor has a valid admin session. */
const fetchDraftRows = cache(async (): Promise<DraftRow[] | null> => {
  const api = apiConfig();
  const session = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!api || !session) return null;
  // Only inside the editor's frame: the same admin opening the site in a normal tab gets the normal site.
  if ((await headers()).get("sec-fetch-dest") !== "iframe") return null;
  try {
    const response = await fetch(`${api.base}/v1/admin/content`, {
      headers: { "X-Site-Key": api.siteKey, Cookie: `${ADMIN_COOKIE}=${session}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as DraftRow[]) : null;
  } catch {
    return null;
  }
});

function draftsOf(rows: DraftRow[], locale: string): Record<string, string> {
  const drafts = rows.flatMap((row): [string, string][] =>
    row.locale === locale && row.draft_value !== null ? [[row.key, row.draft_value]] : [],
  );
  return Object.fromEntries(drafts);
}

/** Messages for this request: JSON + published changes, or JSON + drafts + markers in the admin preview. */
export const loadContent = cache(async (locale: string): Promise<Content> => {
  const base = (await import(`../../../messages/${locale}.json`)).default as MessageTree;
  if (process.env.GITHUB_PAGES === "1") return { messages: base, previewKeys: null };
  const { isEnabled } = await draftMode();
  const rows = isEnabled ? await fetchDraftRows() : null;
  if (rows) {
    const { messages, keys } = markMessages(applyOverrides(base, draftsOf(rows, locale)));
    return { messages, previewKeys: keys };
  }
  return { messages: applyOverrides(base, await fetchPublished(locale)), previewKeys: null };
});

/** Contacts and photos for this request: published values, or drafts in the admin preview. */
const loadSiteValues = cache(async (): Promise<Record<string, string>> => {
  if (process.env.GITHUB_PAGES === "1") return {};
  const { isEnabled } = await draftMode();
  const rows = isEnabled ? await fetchDraftRows() : null;
  return rows ? draftsOf(rows, SITE_SCOPE) : await fetchPublishedSite();
});

export const getContacts = cache(async (): Promise<Contacts> => buildContacts(await loadSiteValues()));

export const getPhotos = cache(async (): Promise<Record<string, PhotoOverride>> => photoOverrides(await loadSiteValues()));
