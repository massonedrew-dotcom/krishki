import { describe, expect, it } from "vitest";
import { buildContacts, CONTACT_DEFAULTS } from "./contacts";

describe("buildContacts", () => {
  it("uses the defaults when nothing changed", () => {
    const contacts = buildContacts();
    expect(contacts.phones).toHaveLength(3);
    expect(contacts.officePhone).toEqual({ display: "+998 97 590-88-22", href: "tel:+998975908822" });
    expect(contacts.primaryPhone).toEqual({ display: "+998 99 033-33-09", href: "tel:+998990333309" });
    expect(contacts.email).toBe(CONTACT_DEFAULTS["contact.email"]);
    expect(contacts.telegram).toEqual({ handle: "@krishki_uz", href: "https://t.me/krishki_uz" });
    expect(contacts.instagram?.handle).toBe("@krishki.uz");
    expect(contacts.facebook?.handle).toBe("krishkiuz");
  });

  it("applies a changed phone everywhere it is derived", () => {
    const contacts = buildContacts({ "contact.phone1": "+998 90 123-45-67" });
    expect(contacts.primaryPhone).toEqual({ display: "+998 90 123-45-67", href: "tel:+998901234567" });
    expect(contacts.phones[0]).toEqual(contacts.primaryPhone);
  });

  it("hides a contact with an empty value", () => {
    const contacts = buildContacts({
      "contact.phone2": "",
      "contact.facebook": "",
      "contact.telegram": "",
      "contact.whatsapp": "",
    });
    expect(contacts.phones).toHaveLength(2);
    expect(contacts.facebook).toBeNull();
    expect(contacts.telegram).toBeNull();
    expect(contacts.whatsapp).toBeNull();
  });

  it("falls back to the default for a malformed value", () => {
    const contacts = buildContacts({
      "contact.telegram": "javascript:alert(1)",
      "contact.instagram": "https://evil.example/a/",
      "contact.whatsapp": "data:text/html,x",
      "contact.phone1": "javascript:alert(1)",
      "contact.email": "a@b",
    });
    expect(contacts.telegram?.href).toBe(CONTACT_DEFAULTS["contact.telegram"]);
    expect(contacts.instagram?.href).toBe(CONTACT_DEFAULTS["contact.instagram"]);
    expect(contacts.whatsapp?.href).toBe(CONTACT_DEFAULTS["contact.whatsapp"]);
    expect(contacts.primaryPhone.display).toBe(CONTACT_DEFAULTS["contact.phone1"]);
    expect(contacts.email).toBe(CONTACT_DEFAULTS["contact.email"]);
  });

  it("always keeps one phone and the email to reach the company", () => {
    const contacts = buildContacts({
      "contact.phone1": "",
      "contact.phone2": "",
      "contact.phone3": "",
      "contact.email": "",
    });
    expect(contacts.primaryPhone.display).toBe(CONTACT_DEFAULTS["contact.phone1"]);
    expect(contacts.email).toBe(CONTACT_DEFAULTS["contact.email"]);
  });
});
