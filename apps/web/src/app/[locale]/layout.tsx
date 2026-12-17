import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { Footer, Header } from "@/components/ui";
import { Analytics } from "@/components/analytics";
import { MotionRoot } from "@/components/motion/motion-root";
import { PhotoProvider } from "@/components/ui/site-image";
import { routing } from "@/i18n/routing";
import { getPhotos, loadContent } from "@/lib/content/source";
import { fontVariables } from "@/lib/fonts";
import { SITE_URL } from "@/lib/seo";
import "../globals.css";

// Kept out of the public bundle: loaded only when the layout renders it for an admin.
const PreviewBridge = dynamic(() => import("@/components/preview/preview-bridge").then((m) => m.PreviewBridge));

// Pages built while the API is down, or edited without a revalidate call, catch up on this timer.
export const revalidate = 60;

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  // NO_INDEX=1 keeps a preview build (GitHub Pages) out of search engines.
  const robots = process.env.NO_INDEX === "1" ? { index: false, follow: false } : undefined;
  return { metadataBase: new URL(SITE_URL), title: t("title"), description: t("description"), robots };
}

/** Sets html.m (motion on) before first paint unless the user asked for reduced motion. */
const MOTION_FLAG = `if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("m")`;

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  const t = await getTranslations("common");
  const { previewKeys } = await loadContent(locale);
  const isPreview = previewKeys !== null;
  const photos = await getPhotos();

  return (
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <head>
        {/* The admin preview runs without motion, so every block is visible and clickable. */}
        {isPreview ? null : <script dangerouslySetInnerHTML={{ __html: MOTION_FLAG }} />}
      </head>
      <body>
        <a href="#main" className="skip-link">
          {t("skip")}
        </a>
        <div className="page-progress" aria-hidden="true">
          <span />
        </div>
        {/* Client components get only the namespaces they use, not the whole catalogue. */}
        <NextIntlClientProvider messages={{ form: messages.form }}>
          <PhotoProvider photos={photos} isPreview={isPreview}>
            <Header />
            <main id="main">{children}</main>
            <Footer />
          </PhotoProvider>
          {isPreview ? <PreviewBridge keys={previewKeys} /> : <MotionRoot />}
          {isPreview ? null : <Analytics />}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
