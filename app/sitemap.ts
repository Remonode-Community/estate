import type { MetadataRoute } from "next";
import { siteUrl } from "../lib/site";

/**
 * The site is a single landing page, so the sitemap holds one entry.
 * Absolute URLs come from lib/site.ts (NEXT_PUBLIC_SITE_URL).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 1,
    },
  ];
}
