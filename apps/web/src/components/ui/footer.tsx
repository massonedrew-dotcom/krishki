import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getContacts } from "@/lib/content/source";
import { MAP_URL } from "@/lib/contacts";
import { AUDIENCE_NAV, EXTRA_NAV, NAV, ORDER_HREF } from "@/lib/site";
import { Container } from "./section";
import { Wordmark } from "./wordmark";

/** Footer on the mist surface: company, navigation, contacts, socials, copyright. */
export async function Footer() {
  const t = await getTranslations("common");
  const contacts = await getContacts();
  const socials = [
    { label: t("contacts.whatsapp"), link: contacts.whatsapp },
    { label: t("contacts.telegram"), link: contacts.telegram },
    { label: t("contacts.instagram"), link: contacts.instagram },
    { label: t("contacts.facebook"), link: contacts.facebook },
  ].flatMap(({ label, link }) => (link ? [{ label, href: link.href }] : []));

  const linkCls = "inline-flex min-h-11 items-center text-ink-950 no-underline hover:underline";
  const sections = NAV.map((n) => ({ href: n.href, label: t(`nav.${n.key}`) }));
  const partners = [
    ...AUDIENCE_NAV.map((n) => ({ href: n.href, label: t(`nav.${n.key}`) })),
    { href: ORDER_HREF, label: t("nav.order") },
    ...EXTRA_NAV.map((n) => ({ href: n.href, label: t(`nav.${n.key}`) })),
  ];

  return (
    <footer className="surface-mist border-t border-sky-line">
      <Container className="grid gap-12 py-16 md:grid-cols-12 md:gap-x-8 md:py-24">
        <div className="md:col-span-3">
          <p className="max-w-none">
            <Wordmark className="text-28" />
          </p>
          <p className="mt-4 text-fg-muted">{t("footer.since")}</p>
          <p className="caption mt-6">{t("footer.brands")}</p>
        </div>
        <nav className="md:col-span-2" aria-label={t("footer.navTitle")}>
          <h2 className="caption">{t("footer.navTitle")}</h2>
          <ul className="mt-3 grid gap-0.5">
            {sections.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className={linkCls}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav className="md:col-span-2" aria-label={t("footer.partnersTitle")}>
          <h2 className="caption">{t("footer.partnersTitle")}</h2>
          <ul className="mt-3 grid gap-0.5">
            {partners.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className={linkCls}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="md:col-span-2">
          <h2 className="caption">{t("footer.contactsTitle")}</h2>
          <ul className="tnum mt-3 grid gap-0.5">
            {contacts.phones.map((p) => (
              <li key={p.href}>
                <a href={p.href} className="inline-flex min-h-11 items-center text-ink-950 no-underline hover:underline">
                  {p.display}
                </a>
              </li>
            ))}
            <li>
              <a href={`mailto:${contacts.email}`} className="link inline-flex min-h-11 items-center">
                {contacts.email}
              </a>
            </li>
          </ul>
        </div>
        <div className="md:col-span-3">
          <h2 className="caption">{t("footer.addressTitle")}</h2>
          <address className="mt-3 not-italic">{t("footer.address")}</address>
          <a href={MAP_URL} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
            {t("footer.map")}
          </a>
          {socials.length > 0 ? (
            <>
              <h2 className="caption mt-6">{t("footer.socialsTitle")}</h2>
              <ul className="mt-2 flex flex-wrap gap-x-5">
                {socials.map((s) => (
                  <li key={s.href}>
                    <a href={s.href} className="link inline-flex min-h-11 items-center">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-sky-line pt-6 md:col-span-12">
          <p className="tnum caption max-w-none">{t("footer.copyright")}</p>
          <Link href="/privacy" className="link inline-flex min-h-11 items-center text-14">
            {t("footer.privacy")}
          </Link>
        </div>
      </Container>
    </footer>
  );
}
