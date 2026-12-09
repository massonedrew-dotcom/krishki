import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui";

const GROUPS = { make: 4, delivery: 3, payment: 3, samples: 1 } as const;
type Group = keyof typeof GROUPS;

/**
 * Terms of cooperation from the factory document of 9 Dec 2026 (docs/client-brief.md), on /products and
 * /distributors (marketing review, item 04). A compact plate with the key points; the full list opens on demand
 * (client, 9 Dec: "not all of it up front"). Native <details>, so it works without JS and with the keyboard.
 */
export async function SupplyTerms() {
  const t = await getTranslations("terms");

  return (
    <section id="terms" aria-labelledby="terms-title" className="surface-sky py-10 md:py-12">
      <Container>
        <details className="terms group rounded-card border border-sky-line bg-paper p-5 shadow-soft md:p-8">
          <summary className="terms__summary grid cursor-pointer list-none gap-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:gap-8">
            <h2 id="terms-title" className="text-28">
              {t("title")}
            </h2>
            <p className="max-w-none text-16 text-ink-700">{t("summary")}</p>
            <span className="arrow-link min-h-11 whitespace-nowrap">
              {t("more")}
              <span aria-hidden="true" className="ml-1 inline-block transition-transform group-open:rotate-180">
                ▾
              </span>
            </span>
          </summary>
          <div className="mt-6 grid gap-x-10 gap-y-6 border-t border-line pt-6 md:grid-cols-2 xl:grid-cols-4">
            {(Object.keys(GROUPS) as Group[]).map((g) => (
              <article key={g} aria-labelledby={`terms-${g}`}>
                <h3 id={`terms-${g}`} className="text-18">
                  {t(`groups.${g}.t`)}
                </h3>
                <ul className="mt-2 grid gap-2">
                  {Array.from({ length: GROUPS[g] }, (_, i) => (
                    <li key={i} className="max-w-none border-b border-line pb-2 text-14 text-ink-700">
                      {t(`groups.${g}.items.${i}`)}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </details>
      </Container>
    </section>
  );
}
