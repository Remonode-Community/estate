/**
 * Single source of truth for the site's identity and absolute URLs.
 * Used by layout metadata, the JSON-LD block, sitemap.ts and robots.ts.
 *
 * Set NEXT_PUBLIC_SITE_URL in production — canonical, Open Graph, the
 * sitemap and structured data all resolve against it.
 */
export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/+$/, "");

export const siteName = "Isaac Real Estate";

export const pageTitle =
  "Buy Estate Land in Ile-Ife – Isaac Real Estate Investment Deals";

export const pageDescription =
  "Buy secure estate plots or invest in Ile-Ife with Isaac Real Estate. Proven experts in developed & developing lands. Connect instantly on WhatsApp—limited sites!";

/** Brand wordmark (logo.html → public/images/logo.png). */
export const logoPath = "/images/logo.png";

/** The 1200×630 social card (og-card.html → public/images/og-cover.jpg). */
export const ogImage = {
  path: "/images/og-cover.jpg",
  width: 1200,
  height: 630,
  alt: "Isaac Real Estate — Land You Can Trust in Ile-Ife",
};

/** Two lines, exactly as the page presents them. */
export const whatsapp = {
  display: "+234 915 251 5807",
  e164: "+2349152515807",
};

export const callLine = {
  display: "+234 704 839 1455",
  e164: "+2347048391455",
};

/** Business inbox, shown in the contact intro and the enquiry form. */
export const email = "Isaacrealestate123@gmail.com";

export const address = {
  locality: "Ile-Ife",
  region: "Osun State",
  country: "NG",
};

/** Channels exactly as they appear on the page. */
export const socials = {
  whatsapp: `https://wa.me/${whatsapp.e164.slice(1)}`,
  instagram: "https://www.instagram.com/zoluxproperties",
  facebook: "https://www.facebook.com/lovethclarence",
  tiktok: "https://www.tiktok.com/@lovethvlog",
};

/** Resolves a site-relative path against the production origin. */
export const absolute = (path: string) => new URL(path, siteUrl).toString();
