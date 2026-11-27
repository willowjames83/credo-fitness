import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/blog";

/**
 * The product under /app is not blocked here on purpose: it is served with
 * `X-Robots-Tag: noindex` (next.config.ts), which crawlers can only see if they may fetch it.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
