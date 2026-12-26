import {
  absolute,
  address,
  email,
  logoPath,
  ogImage,
  pageDescription,
  pageTitle,
  callLine,
  siteName,
  siteUrl,
  socials,
} from "../lib/site";

/**
 * Structured data for the page: who the business is, what it does and
 * where. Every value comes from copy that is actually on the page —
 * nothing here is invented (no ratings, no opening hours, no geo we do
 * not have).
 */
const graph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "RealEstateAgent",
      "@id": `${siteUrl}/#organization`,
      name: siteName,
      url: absolute("/"),
      logo: {
        "@type": "ImageObject",
        url: absolute(logoPath),
        width: 512,
        height: 512,
      },
      image: absolute(ogImage.path),
      description: pageDescription,
      telephone: callLine.e164,
      email,
      address: {
        "@type": "PostalAddress",
        addressLocality: address.locality,
        addressRegion: address.region,
        addressCountry: address.country,
      },
      areaServed: { "@type": "City", name: address.locality },
      contactPoint: {
        "@type": "ContactPoint",
        telephone: callLine.e164,
        email,
        contactType: "customer service",
        availableLanguage: ["English"],
        areaServed: { "@type": "Country", name: "Nigeria" },
      },
      sameAs: [socials.instagram, socials.facebook, socials.tiktok],
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: absolute("/"),
      name: siteName,
      inLanguage: "en",
      publisher: { "@id": `${siteUrl}/#organization` },
    },
    {
      "@type": "WebPage",
      "@id": `${siteUrl}/#webpage`,
      url: absolute("/"),
      name: pageTitle,
      description: pageDescription,
      inLanguage: "en",
      isPartOf: { "@id": `${siteUrl}/#website` },
      about: { "@id": `${siteUrl}/#organization` },
      primaryImageOfPage: {
        "@type": "ImageObject",
        url: absolute(ogImage.path),
        width: ogImage.width,
        height: ogImage.height,
      },
    },
  ],
};

export default function JsonLd() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
    />
  );
}
