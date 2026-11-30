/** Verified company contact data (krishki-domain). Facts, not copy; labels live in messages. */
export const PHONES = [
  { display: "+998 99 033-33-09", href: "tel:+998990333309" },
  { display: "+998 91 152-42-03", href: "tel:+998911524203" },
  // office line (client, 30 Nov 2026)
  { display: "+998 97 590-88-22", href: "tel:+998975908822" },
] as const;

export const PRIMARY_PHONE = PHONES[0];
export const OFFICE_PHONE = PHONES[2];
export const EMAIL = "info@krishki.uz";
export const TELEGRAM = { handle: "@krishki_uz", href: "https://t.me/krishki_uz" } as const;
export const WHATSAPP = { href: "https://wa.me/998990333309" } as const;
export const INSTAGRAM = { handle: "@krishki.uz", href: "https://www.instagram.com/krishki.uz/" } as const;
export const FACEBOOK = { handle: "krishkiuz", href: "https://www.facebook.com/krishkiuz/" } as const;
