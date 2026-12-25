import type { Metadata, Viewport } from "next";
import "./globals.css";
import ThemeToggle from "./ThemeToggle";
import JsonLd from "./JsonLd";
import {
  ogImage,
  pageDescription,
  pageTitle,
  siteName,
  siteUrl,
} from "../lib/site";

/**
 * Runs before first paint: picks the stored theme, otherwise the visitor's
 * OS preference, and writes it to `<html data-theme>`. Without it the page
 * would render the dark palette and then flip.
 */
const themeInit = `(function(){var d=document.documentElement,t;try{t=localStorage.getItem("isaac-theme")}catch(e){}if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}d.setAttribute("data-theme",t)})();`;

export const metadata: Metadata = {
  // Resolves every relative URL below (canonical, og:image, twitter:image).
  metadataBase: new URL(siteUrl),
  title: pageTitle,
  description: pageDescription,
  keywords: [
    "buy land Ile-Ife",
    "estate land for sale Ile-Ife",
    "Ile-Ife investment plots",
    "developed estate land Ile-Ife",
    "Isaac Real Estate",
    "Osun State real estate",
  ],
  authors: [{ name: siteName }],
  creator: siteName,
  publisher: siteName,
  category: "real estate",
  alternates: { canonical: "/" },
  icons: {
    icon: "/favicon.ico",
    apple: "/images/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName,
    locale: "en_NG",
    title: pageTitle,
    description: pageDescription,
    images: [
      {
        url: ogImage.path,
        width: ogImage.width,
        height: ogImage.height,
        alt: ogImage.alt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle,
    description: pageDescription,
    images: [ogImage.path],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Matches the two theme palettes so the browser chrome blends in.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F1F4FA" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0C12" },
  ],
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
        <JsonLd />
        {children}
        <ThemeToggle />
      </body>
    </html>
  );
}
