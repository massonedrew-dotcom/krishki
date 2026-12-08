import { describe, expect, it } from "vitest";
import { contactChannel, gtmId, track } from "./analytics";

describe("gtmId", () => {
  it("accepts a container id and rejects anything else", () => {
    expect(gtmId("GTM-AB12CD3")).toBe("GTM-AB12CD3");
    expect(gtmId("")).toBeNull();
    expect(gtmId(undefined)).toBeNull();
    expect(gtmId("GTM-1\"><script>")).toBeNull();
    expect(gtmId("G-ABC123")).toBeNull();
  });
});

describe("contactChannel", () => {
  it("maps contact links to channels", () => {
    expect(contactChannel("tel:+998990333309")).toBe("phone");
    expect(contactChannel("mailto:info@krishki.uz")).toBe("email");
    expect(contactChannel("https://wa.me/998990333309")).toBe("whatsapp");
    expect(contactChannel("https://t.me/krishki_uz")).toBe("telegram");
  });
  it("ignores other links", () => {
    expect(contactChannel("/ru/order")).toBeNull();
    expect(contactChannel("https://evil.example/t.me/x")).toBeNull();
  });
});

describe("track", () => {
  it("creates the data layer and appends the event", () => {
    const w: { dataLayer?: Record<string, unknown>[] } = {};
    track({ event: "contact_click", channel: "phone" }, w);
    track({ event: "lead_form_submit", direction: "wholesale", product: "sko" }, w);
    expect(w.dataLayer).toEqual([
      { event: "contact_click", channel: "phone" },
      { event: "lead_form_submit", direction: "wholesale", product: "sko" },
    ]);
  });
});
