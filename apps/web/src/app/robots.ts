import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// static: the preview is a static export (GitHub Pages)
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  // NO_INDEX=1: a preview build, closed to every crawler.
  if (process.env.NO_INDEX === "1") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/bg-demo", "/admin"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
