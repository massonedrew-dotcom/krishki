import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { loadContent } from "@/lib/content/source";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const { messages } = await loadContent(locale);
  return { locale, messages };
});
