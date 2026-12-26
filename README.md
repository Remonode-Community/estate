# Isaac Real Estate — funnel page (Next.js port)

A pixel-perfect, standalone Next.js port of the GoHighLevel funnel page
<https://link.msgsndr.com/preview/pxBaBSQryRDXKUxUYBUC?notrack=true>.

The original rendered HTML + CSS are reused verbatim; only the
GoHighLevel/Nuxt runtime and its tracking scripts were stripped. The
gold/black palette was then recoloured to a single blue brand palette with
dark **and** light mode (see [Theme](#theme)).

## Run

```bash
npm install
npm run dev      # http://localhost:3000
# or
npm run build && npm start
```

## Layout

| Path | Purpose |
| --- | --- |
| `content/page.html` | The extracted body markup, injected with `dangerouslySetInnerHTML` |
| `app/globals.css` | All 16 original `<style>` blocks, in document cascade order |
| `app/page.tsx` | Renders `content/page.html` |
| `app/PageEffects.tsx` | Client component: scroll-reveal animations, intro overlay, WhatsApp float, mobile nav, shared enquiry handler and the WhatsApp lead-form modal |
| `app/ThemeToggle.tsx` | Client component: dark/light switch (bottom-left) |
| `app/layout.tsx` | Metadata (Open Graph, Twitter, canonical, robots), Google Fonts, theme boot script |
| `app/JsonLd.tsx` | JSON-LD structured data (`RealEstateAgent` / `WebSite` / `WebPage`) |
| `app/sitemap.ts`, `app/robots.ts` | `/sitemap.xml` and `/robots.txt` |
| `lib/site.ts` | Single source of truth for URLs, title, description, address, channels |
| `public/images`, `public/fonts` | Localised assets (3 images, 21 Font Awesome subsets, social card) |
| `og-card.html` | Source of the 1200×630 social card |
| `logo.html` | Source of the 512×512 brand wordmark |
| `scripts/extract.mjs` | Regenerates `content/page.html` + `app/globals.css` from the captured source |
| `scripts/themify.mjs` | Recolours to the blue palette and appends the dark/light token blocks |
| `scripts/services.mjs` | Replaces the three service cards with the five offerings |
| `scripts/audit-theme.mjs` | Post-theme audit — leftovers, token coverage, wiring |
| `scripts/diagnose.mjs` | Reports unterminated CSS strings |

## Theme

Everything is driven by custom properties, so the two modes are two token
blocks rather than two stylesheets:

| Token | Dark | Light |
| --- | --- | --- |
| `--brand-primary` | `#2563EB` | `#1D4ED8` |
| `--brand-text-main` (headings, links, accent) | `#4C8DFF` | `#1D4ED8` |
| `--brand-text` (body copy) | `#FFFFFF` | `#0B1220` |
| `--brand-text-muted` | `#98A6BF` | `#55617A` |
| `--brand-bg` | `#0A0C12` | `#F1F4FA` |
| `--brand-surface` / `-1` / `-2` | `#12161F` / `#171C27` / `#1E2432` | `#FFFFFF` / `#FFFFFF` / `#E7ECF6` |
| `--brand-border` | `#2C4C99` | `#D8E0EF` |

- `<html data-theme>` is set by an inline boot script in `layout.tsx` before
  first paint (stored choice → `isaac-theme`, otherwise `prefers-color-scheme`).
- `#section-hero` and `#section-cta` carry `data-chrome="dark"`: they are
  photographs, so they keep the dark tokens in **both** modes and their white
  copy never loses contrast.
- Every colour literal left in the source was mapped to a role token
  (`text` / `background` / `border` / `shadow`), so a single definition swap
  retints the whole page. Decorative gradients were flattened to solids.

## SEO

Everything a crawler or a social scraper needs comes from the Next.js
metadata API (`app/layout.tsx` + `lib/site.ts`):

- **Head** — title, meta description, `link rel="canonical"`, `og:type`,
  `og:url`, `og:site_name`, `og:locale`, `og:title`, `og:description`,
  `og:image` (1200×630 with `width`/`height`/`alt`), `twitter:card =
  summary_large_image`, `theme-color` for both palettes, favicon and
  apple-touch-icon.
- **Indexing** — `robots` allows indexing and asks Google for
  `max-image-preview: large`, `max-snippet: -1`.
- **Structured data** — `app/JsonLd.tsx` emits `RealEstateAgent`,
  `WebSite` and `WebPage` (name, phone, address, area served, `sameAs`
  channels). Ratings, opening hours and geo are deliberately absent —
  the page never states them.
- **`/sitemap.xml`** and **`/robots.txt`** — `app/sitemap.ts`,
  `app/robots.ts`.

### Production URL

Canonical, `og:url`, `og:image`, the sitemap and the JSON-LD all resolve
against `NEXT_PUBLIC_SITE_URL`:

```bash
# .env.local
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

Without it everything falls back to `http://localhost:3000`.

### Social card

`og-card.html` renders the flat 1200×630 card (Cormorant Garamond + Karla,
same palette as the site). Open it, screenshot the top 1200×630 px and save
it as `public/images/og-cover.jpg`.

## Re-generating from the source

```bash
node scripts/extract.mjs [path/to/source.html]
npm run build
```

`extract.mjs`:

1. pulls every `<style>` block in document order (head first, then body) —
   `<noscript>` blocks are shielded so their fallback CSS stays inert;
2. drops all `<script>` tags (GHL runtime, tracking, `__NUXT_DATA__`);
3. rewrites image URLs to `public/images/*`;
4. repairs the seven malformed `content:'\';` declarations GoHighLevel emitted;
5. downloads only the Font Awesome subsets whose `unicode-range` covers a glyph
   the CSS actually injects via `content:"…"`, and rewrites those `@font-face`
   urls to `/fonts/*`;
6. rebrands the copy — the captured source is the original page, so every
   "Zolux …" mention becomes "Isaac Real Estate" on each run (lowercase URL
   paths are left alone) and the logo references are pointed at
   `public/images/logo.png`;
7. rewrites the service cards (`scripts/services.mjs`) — the three captured
   cards become this business's five services (Rent apartment, Land
   investment, Land Buying, Properties for sale, Developing Estate Land);
   two cards are cloned from the first with fresh ids and their id-keyed
   CSS rules, and the row is set to wrap 3 + 2 (widths trimmed so three
   still fit on one line);
8. localises the details for this deployment — Abuja/Asokoro copy becomes
   Ile-Ife, Osun State, the WhatsApp line becomes +234 915 251 5807, the
   calling line becomes +234 704 839 1455, both Facebook links point at
   the business profile and its label becomes the business name, the
   "Call" button starts dialling, and the "Get
   Directions" link (old Asokoro pin) is dropped; Instagram is removed for
   now (its card and contact-paragraph link), while TikTok is restored with
   its current share link (`https://vm.tiktok.com/ZS9m8mmK8mYt6-aYF5f/`);
9. fixes the hero — the "Isaac Real Estate" eyebrow pill above the headline
   is removed, and the WhatsApp button reads icon + "WhatsApp" with a flex
   rule that keeps the icon on the same line as its label at every width;
10. adds the enquiry form (`section-enquiry`) — Full Name, Phone Number,
    Location and a "What do you want?" dropdown (Rent apartment, Buy
    property, Buy Land, Sell Land, Sell Property, Manage Property, Home
    Building); submitting opens WhatsApp with the details prefilled for
    the business number (`app/PageEffects.tsx` section 5), and the
    business email `Isaacrealestate123@gmail.com` is added to the contact
    intro, the form itself and the JSON-LD;
11. runs `themify.mjs`, which flattens the decorative gradients, rewrites every
    remaining colour literal — including the gold on the inline SVG icons —
    to a `--brand-*` role token, retunes the token
    definitions to the blue palette and appends the dark/light blocks
    (the hero/form CSS from steps 9–10 is appended after it).

Audit the result at any time:

```bash
node scripts/audit-theme.mjs
```

## Behaviour notes

- Elements ship `style="opacity:0"` plus `data-animation-class`; without the
  IntersectionObserver in `PageEffects.tsx` they would never become visible.
- Every WhatsApp button on the page (hero, service cards, contact, CTA and the
  intro link) opens the friendly enquiry modal (`PageEffects.tsx` section 6)
  instead of leaving for WhatsApp immediately. It collects the same four
  fields, validates them inline, preselects the matching service when opened
  from a service card, submits the same prefilled message to the business
  WhatsApp, and keeps an "Open WhatsApp" fallback if the new tab is blocked.
  The sticky bottom-right WhatsApp icon stays a direct chat shortcut. The
  header menu's **Contact** link jumps straight to the enquiry form section
  (`#section-enquiry`).
- The welcome overlay (`#zhIntroRoot`) scroll-locks the page until dismissed.
- The theme switch sits bottom-left (`z-index: 99999`, under the welcome
  overlay) and steps aside while the fullscreen mobile menu is open. The
  WhatsApp float keeps its own brand green.
- All assets are local except the two Google Fonts families, which the original
  also loads from the CDN. No tracking scripts remain; the page is `noindex`.
