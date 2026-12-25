import type { Metadata, Viewport } from "next";
import "./globals.css";
import ThemeToggle from "./ThemeToggle";

/**
 * Runs before first paint: picks the stored theme, otherwise the visitor's
 * OS preference, and writes it to `<html data-theme>`. Without it the page
 * would render the dark palette and then flip.
 */
const themeInit = `(function(){var d=document.documentElement,t;try{t=localStorage.getItem("zolux-theme")}catch(e){}if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}d.setAttribute("data-theme",t)})();`;

/**
 * Used to resolve the relative `/images/…` open-graph URLs. Override with
 * NEXT_PUBLIC_SITE_URL once the site has a real domain.
 */
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Buy Estate Land in Abuja – Zolux Properties Investment Deals",
  description:
    "Buy secure estate plots or invest in Abuja with Zolux Properties. Proven experts in developed & developing lands. Connect instantly on WhatsApp—limited sites!",
  keywords: [
    "buy land Abuja",
    "estate land for sale Abuja",
    "Abuja investment plots",
    "developed estate land Abuja",
    "Zolux Properties",
    "Abuja real estate",
  ],
  authors: [{ name: "Zolux Properties" }],
  icons: { icon: "/favicon.ico" },
  openGraph: {
    title: "Buy Estate Land in Abuja – Zolux Properties Investment Deals",
    description:
      "Buy secure estate plots or invest in Abuja with Zolux Properties. Proven experts in developed & developing lands. Connect instantly on WhatsApp—limited sites!",
    images: ["/images/1227781.jpg"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Buy Estate Land in Abuja – Zolux Properties Investment Deals",
    description:
      "Buy secure estate plots or invest in Abuja with Zolux Properties. Proven experts in developed & developing lands. Connect instantly on WhatsApp—limited sites!",
    images: ["/images/1227781.jpg"],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // `data-theme` is applied by the inline script below before paint, so
    // React must not flag the attribute as a hydration mismatch.
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css?family=Cormorant%20Garamond:100,100i,200,200i,300,300i,400,400i,500,500i,600,600i,700,700i,800,800i,900,900i%7CKarla:100,100i,200,200i,300,300i,400,400i,500,500i,600,600i,700,700i,800,800i,900,900i&display=swap"
        />
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        {children}
        <ThemeToggle />
      </body>
    </html>
  );
}
