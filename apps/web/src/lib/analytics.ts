/**
 * Conversion events for Google Tag Manager (marketing review, 8 Dec 2026, item 06).
 * GTM forwards them to GA4 and Google Ads; nothing loads while NEXT_PUBLIC_GTM_ID is empty.
 */
export type ContactChannel = "phone" | "whatsapp" | "telegram" | "email";

export type AnalyticsEvent =
  | { event: "contact_click"; channel: ContactChannel }
  | { event: "lead_form_submit"; direction: string; product: string };

type DataLayerWindow = { dataLayer?: Record<string, unknown>[] };

/** GTM container ids look like GTM-XXXXXXX; anything else is ignored, so the env value never reaches a URL unchecked. */
export function gtmId(value: string | undefined): string | null {
  return value && /^GTM-[A-Z0-9]{4,12}$/.test(value) ? value : null;
}

/** Which contact channel a link opens, from its href; null for any other link. */
export function contactChannel(href: string): ContactChannel | null {
  if (href.startsWith("tel:")) return "phone";
  if (href.startsWith("mailto:")) return "email";
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) return "whatsapp";
  if (/^https:\/\/t\.me\//.test(href)) return "telegram";
  return null;
}

export function track(e: AnalyticsEvent, target: DataLayerWindow = globalThis as DataLayerWindow): void {
  target.dataLayer = target.dataLayer ?? [];
  target.dataLayer.push({ ...e });
}
