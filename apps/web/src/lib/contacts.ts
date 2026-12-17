/**
 * Verified company contact data (krishki-domain): the defaults the site uses unless the owner changed them in the
 * admin. Facts, not copy; labels live in messages.
 */
export const CONTACT_DEFAULTS = {
  "contact.phone1": "+998 99 033-33-09",
  "contact.phone2": "+998 91 152-42-03",
  // office line (client, 30 Nov 2026)
  "contact.phone3": "+998 97 590-88-22",
  "contact.email": "info@krishki.uz",
  "contact.telegram": "https://t.me/krishki_uz",
  "contact.whatsapp": "https://wa.me/998990333309",
  "contact.instagram": "https://www.instagram.com/krishki.uz/",
  "contact.facebook": "https://www.facebook.com/krishkiuz/",
} as const;

/**
 * The factory's organisation card on Yandex Maps (found 17 Dec 2026; the card lists the company phone
 * +998 91 152-42-03). Not editable in the admin yet.
 */
export const MAP_URL = "https://yandex.uz/maps/org/159182468371/";

export type ContactField = keyof typeof CONTACT_DEFAULTS;
export const CONTACT_FIELDS = Object.keys(CONTACT_DEFAULTS) as ContactField[];

type Phone = { display: string; href: string };
type Social = { handle: string; href: string };

export type Contacts = {
  phones: Phone[];
  primaryPhone: Phone;
  /** Office line (phone3), shown next to the primary phone in the lead block. */
  officePhone: Phone | null;
  email: string;
  telegram: Social | null;
  whatsapp: { href: string } | null;
  instagram: Social | null;
  facebook: Social | null;
};

const PHONE = /^\+?[0-9][0-9 ()-]{5,22}[0-9]$/;
const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const TELEGRAM = /^https:\/\/t\.me\/([A-Za-z0-9_]{5,32})$/;
const WHATSAPP = /^https:\/\/wa\.me\/[0-9]{7,15}$/;
const INSTAGRAM = /^https:\/\/www\.instagram\.com\/([A-Za-z0-9._]{1,30})\/$/;
const FACEBOOK = /^https:\/\/www\.facebook\.com\/([A-Za-z0-9.-]{1,80})\/$/;

function phone(display: string): Phone {
  return { display, href: `tel:+${display.replace(/\D/g, "")}` };
}

/** A malformed value falls back to the default, so nothing but these exact link shapes can reach an href. */
function field(values: Readonly<Record<string, string>>, name: ContactField, pattern: RegExp): string {
  const value = values[name];
  return value !== undefined && (value === "" || pattern.test(value)) ? value : CONTACT_DEFAULTS[name];
}

function social(url: string, pattern: RegExp, prefix: string): Social | null {
  const name = pattern.exec(url)?.[1];
  return name ? { handle: `${prefix}${name}`, href: url } : null;
}

/** Contacts for rendering: changed values over the defaults. An empty value hides that contact. */
export function buildContacts(values: Readonly<Record<string, string>> = {}): Contacts {
  const phones = (["contact.phone1", "contact.phone2", "contact.phone3"] as const)
    .map((name) => field(values, name, PHONE))
    .filter((display) => display !== "")
    .map(phone);
  const office = field(values, "contact.phone3", PHONE);
  const whatsapp = field(values, "contact.whatsapp", WHATSAPP);
  return {
    phones,
    primaryPhone: phones[0] ?? phone(CONTACT_DEFAULTS["contact.phone1"]),
    officePhone: office ? phone(office) : null,
    email: field(values, "contact.email", EMAIL) || CONTACT_DEFAULTS["contact.email"],
    telegram: social(field(values, "contact.telegram", TELEGRAM), TELEGRAM, "@"),
    whatsapp: whatsapp ? { href: whatsapp } : null,
    instagram: social(field(values, "contact.instagram", INSTAGRAM), INSTAGRAM, "@"),
    facebook: social(field(values, "contact.facebook", FACEBOOK), FACEBOOK, ""),
  };
}
