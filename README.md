# Zolux Properties — funnel page (Next.js port)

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
| `app/PageEffects.tsx` | Client component: scroll-reveal animations, intro overlay, WhatsApp float, mobile nav |
| `app/ThemeToggle.tsx` | Client component: dark/light switch (bottom-left) |
| `app/layout.tsx` | Metadata, Google Fonts (Cormorant Garamond, Karla), the no-FOUC theme boot script |
| `public/images`, `public/fonts` | Localised assets (3 images, 21 Font Awesome subsets) |
| `scripts/extract.mjs` | Regenerates `content/page.html` + `app/globals.css` from the captured source |
| `scripts/themify.mjs` | Recolours to the blue palette and appends the dark/light token blocks |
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
  first paint (stored choice → `zolux-theme`, otherwise `prefers-color-scheme`).
- `#section-hero` and `#section-cta` carry `data-chrome="dark"`: they are
  photographs, so they keep the dark tokens in **both** modes and their white
  copy never loses contrast.
- Every colour literal left in the source was mapped to a role token
  (`text` / `background` / `border` / `shadow`), so a single definition swap
  retints the whole page. Decorative gradients were flattened to solids.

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
6. runs `themify.mjs`, which flattens the decorative gradients, rewrites every
   remaining colour literal to a `--brand-*` role token, retunes the token
   definitions to the blue palette and appends the dark/light blocks.

Audit the result at any time:

```bash
node scripts/audit-theme.mjs
```

## Behaviour notes

- Elements ship `style="opacity:0"` plus `data-animation-class`; without the
  IntersectionObserver in `PageEffects.tsx` they would never become visible.
- The welcome overlay (`#zhIntroRoot`) scroll-locks the page until dismissed.
- The theme switch sits bottom-left (`z-index: 99999`, under the welcome
  overlay) and steps aside while the fullscreen mobile menu is open. The
  WhatsApp float keeps its own brand green.
- All assets are local except the two Google Fonts families, which the original
  also loads from the CDN. No tracking scripts remain; the page is `noindex`.
