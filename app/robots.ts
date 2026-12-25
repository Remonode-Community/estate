import type { MetadataRoute } from "next";
import { siteUrl } from "../lib/site";

/** Open to crawlers — the page is meant to be indexed. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
