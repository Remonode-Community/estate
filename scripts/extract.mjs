/**
 * Extracts the rendered markup + styles from the captured GoHighLevel page
 * source into clean, static assets that the Next.js app consumes, then
 * localises every asset (images + the Font Awesome subsets that back the
 * icon glyphs the page actually uses).
 *
 * Run: node scripts/extract.mjs [path-to-source.html]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOURCE = process.argv[2] || "C:/Users/ADMIN/AppData/Local/Temp/opencode/zolux-source.html";

const PUBLIC = path.join(ROOT, "public");
const IMAGES = path.join(PUBLIC, "images");
const FONTS = path.join(PUBLIC, "fonts");

const html = fs.readFileSync(SOURCE, "utf8");

/* ------------------------------------------------------------------ *
 * 1. Every <style> block, in document order.
 * ------------------------------------------------------------------ */
const styleBlocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);

/* ------------------------------------------------------------------ *
 * 2. Body contents.
 * ------------------------------------------------------------------ */
const bodyStart = html.indexOf("<body");
const bodyClose = html.indexOf(">", bodyStart);
const bodyEnd = html.lastIndexOf("</body>");
if (bodyStart === -1 || bodyEnd === -1) throw new Error("Could not locate <body>");

let body = html.slice(bodyClose + 1, bodyEnd);

/* ------------------------------------------------------------------ *
 * 3. Drop every <script> (GHL/Nuxt runtime, tracking, __NUXT_DATA__).
 *    The two IIFEs are re-implemented in app/PageEffects.tsx.
 * ------------------------------------------------------------------ */
const scriptBytes = [...body.matchAll(/<script[\s\S]*?<\/script>/g)].reduce((n, m) => n + m[0].length, 0);
body = body.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<script[^>]*>/g, "");
console.log(`scripts removed  : ${(scriptBytes / 1024).toFixed(1)} KB`);

/* ------------------------------------------------------------------ *
 * 4. Image URL rewriting — shared by markup and CSS.
 * ------------------------------------------------------------------ */
const LOCAL_MAP = [
  ["1227781.jpg", "/images/1227781.jpg"],
  ["7606e6c6-e4ef-4886-b344-8d6f91a5c061.png", "/images/estate-hero.png"],
  ["b7ecfdee-3d56-44ee-aa5b-dfd9f4e6f2d2.png", "/images/cta-bg.png"],
];
const toLocal = (url) => LOCAL_MAP.find(([needle]) => url.includes(needle))?.[1] ?? null;

const PROXY_RE =
  /https:\/\/images\.leadconnectorhq\.com\/image\/f_webp\/q_\d+\/r_\d+\/u_(https:\/\/storage\.googleapis\.com\/[^\s"',)\\]+)/g;
const BARE_RE = /https:\/\/storage\.googleapis\.com\/[^\s"',)\\)]+/g;

const rewriteImages = (text) =>
  text
    .replace(PROXY_RE, (_m, original) => toLocal(original) ?? original)
    .replace(BARE_RE, (url) => toLocal(url) ?? url)
    .replace(/https:\/\/stcdn\.leadconnectorhq\.com\/funnel\/icon\/favicon\.ico/g, "/favicon.ico");

body = rewriteImages(body);

/* ------------------------------------------------------------------ *
 * 5. Collect body-embedded <style> blocks so the cascade order matches
 *    the original document (head styles first, then body styles).
 *
 *    <noscript> blocks are shielded first: their <style> is a no-JS
 *    fallback and must stay inside the <noscript>, otherwise hoisting it
 *    would apply it unconditionally (the intro overlay's
 *    `display:none !important` would then hide the welcome dialog for
 *    everyone).
 * ------------------------------------------------------------------ */
const NOSCRIPT_RE = /<noscript[\s\S]*?<\/noscript>/g;
const shielded = [];
body = body.replace(NOSCRIPT_RE, (m) => {
  shielded.push(m);
  return `<!--NOSCRIPT_SHIELD_${shielded.length - 1}-->`;
});

const bodyStyles = [...body.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
body = body.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");

body = body.replace(/<!--NOSCRIPT_SHIELD_(\d+)-->/g, (_m, i) => shielded[Number(i)]);

const headStyles = [...html.slice(0, bodyClose).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(
  (m) => m[1],
);

let css = [...headStyles, ...bodyStyles].join("\n\n").replace(/\r\n/g, "\n").trim() + "\n";
css = rewriteImages(css);

/* ------------------------------------------------------------------ *
 * 5b. Repair malformed declarations.
 *
 * The generator emitted `content:'\';` seven times: the backslash
 * escapes the closing quote, so the string never terminates before the
 * newline. Browsers recover by discarding the whole declaration, which
 * leaves the ::before box ungenerated (`content` falls back to `normal`
 * → `none`). We rewrite it to the explicit equivalent so the CSS parses
 * while rendering identically.
 * ------------------------------------------------------------------ */
const BROKEN_CONTENT = /content:'\\';/g;
const repaired = (css.match(BROKEN_CONTENT) || []).length;
css = css.replace(BROKEN_CONTENT, "content:none;");

/* ------------------------------------------------------------------ *
 * 6. Localise the Font Awesome subsets backing glyphs the CSS injects
 *    via content:"…". We only download the exact subset files whose
 *    unicode-range covers a glyph that is actually referenced.
 * ------------------------------------------------------------------ */
const FACE_RE = /@font-face\{[^}]*\}/g;

/** codepoints referenced through content:"…" pseudo elements */
const glyphs = new Set();
for (const m of css.matchAll(/content:\s*"([^"]*)"/g)) {
  for (const ch of m[1]) {
    const code = ch.codePointAt(0);
    // Private Use Area — where Font Awesome keeps its icons.
    if ((code >= 0xe000 && code <= 0xf8ff) || (code >= 0xf000 && code <= 0xffff)) glyphs.add(code);
  }
}

const inRange = (range, code) =>
  range.split(",").some((part) => {
    const token = part.trim().replace(/^u\+/i, "");
    const [lo, hi] = token.split("-");
    const start = parseInt(lo, 16);
    const end = hi === undefined ? start : parseInt(hi, 16);
    return Number.isFinite(start) && code >= start && (Number.isFinite(end) ? code <= end : true);
  });

const faces = [...css.matchAll(FACE_RE)].map((m) => m[0]);
const wanted = new Map(); // url -> { file, faces: [] }

for (const face of faces) {
  const url = face.match(/src:url\(([^)]+)\)/)?.[1];
  if (!url) continue;
  const range = face.match(/unicode-range:([^;}]+)/)?.[1];
  if (!range) continue;
  if (![...glyphs].some((g) => inRange(range, g))) continue;
  if (wanted.has(url)) continue;
  const file = decodeURIComponent(url.split("/").pop());
  wanted.set(url, { file, faces: [] });
  const family = face.match(/font-family:([^;]+)/)?.[1]?.trim() ?? "font";
  const weight = face.match(/font-weight:(\d+)/)?.[1] ?? "400";
  console.log(`  glyph subset  : ${family} ${weight} -> ${file}`);
}

/* ------------------------------------------------------------------ *
 * 7. Download the selected assets.
 * ------------------------------------------------------------------ */
fs.mkdirSync(IMAGES, { recursive: true });
fs.mkdirSync(FONTS, { recursive: true });

for (const [url, meta] of wanted) {
  const dest = path.join(FONTS, meta.file);
  if (!fs.existsSync(dest) || fs.statSync(dest).size === 0) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`font fetch failed ${res.status}: ${url}`);
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  }
  // Always rewrite, even when served from cache, so re-runs stay offline.
  css = css.split(url).join(`/fonts/${meta.file}`);
}

// Any @font-face we did not localise keeps its CDN url — intentional, it
// is only reachable for glyphs this page never renders.

/* ------------------------------------------------------------------ *
 * 8. Report leftovers.
 * ------------------------------------------------------------------ */
const remaining = [...new Set([...body.matchAll(/https?:\/\/[^\s"',)\\]+/g)].map((m) => m[0]))];
const ALLOW =
  /^https:\/\/(wa\.me|www\.facebook\.com|www\.instagram\.com|www\.tiktok\.com|maps\.app\.goo\.gl|fonts\.googleapis\.com|fonts\.gstatic\.com|stcdn\.leadconnectorhq\.com\/_preview|stcdn\.leadconnectorhq\.com\/intl-tel-input)|^http:\/\/www\.w3\.org/;
const suspicious = remaining.filter((u) => !ALLOW.test(u));

console.log(`style blocks     : ${styleBlocks.length} (head ${headStyles.length}, body ${bodyStyles.length})`);
console.log(`glyphs detected  : ${[...glyphs].map((g) => "U+" + g.toString(16).toUpperCase()).join(", ") || "none"}`);
console.log(`font subsets     : ${wanted.size}`);
console.log(`css size         : ${(css.length / 1024).toFixed(1)} KB`);
console.log(`html size        : ${(body.length / 1024).toFixed(1)} KB`);
console.log(`markup links     : ${remaining.length} total, ${suspicious.length} unverified`);
if (suspicious.length) console.log("  ->", suspicious.join("\n  -> "));

const cssLeftovers = [...new Set([...css.matchAll(/https?:\/\/[^\s"',)\\)]+/g)].map((m) => m[0]))].filter(
  (u) => !ALLOW.test(u),
);
console.log(`css links        : ${cssLeftovers.length} unverified`);
if (cssLeftovers.length) console.log("  ->", cssLeftovers.slice(0, 10).join("\n  -> "));

/* ------------------------------------------------------------------ *
 * 9. Rebrand — the captured source is the original page, so the swap is
 *    applied on every run. Only capitalised forms and the spaced
 *    lowercase phrase are touched: the Instagram handles
 *    (`zoluxproperties`, `zolux_properties`) are URLs and must survive.
 * ------------------------------------------------------------------ */
const BRAND_FROM = [
  ["Zolux International gold wordmark on black", "Isaac Real Estate wordmark on navy"],
  ["Zolux Properties", "Isaac Real Estate"],
  ["Zolux International", "Isaac Real Estate"],
  ["ZOLUX PROPERTIES", "ISAAC REAL ESTATE"],
  ["Zolux", "Isaac"],
  ["ZOLUX", "ISAAC"],
  ["zolux properties", "isaac real estate"],
];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
let brandHits = 0;
for (const [from, to] of BRAND_FROM) {
  const re = new RegExp(escapeRe(from), "g");
  body = body.replace(re, () => (brandHits++, to));
  css = css.replace(re, () => (brandHits++, to));
}
// The logo tile is regenerated (logo.html → public/images/logo.png).
const logoHits = body.split("/images/1227781.jpg").length - 1;
body = body.split("/images/1227781.jpg").join("/images/logo.png");
css = css.split("/images/1227781.jpg").join("/images/logo.png");
console.log(`rebrand         : ${brandHits} text, ${logoHits} logo refs`);

/* ------------------------------------------------------------------ *
 * 9b. Services — the three captured cards become the five offerings
 *     this business actually sells (scripts/services.mjs). Runs before
 *     localisation so its match strings are the original ones.
 * ------------------------------------------------------------------ */
const { applyServices } = await import("./services.mjs");
const serviced = applyServices(body, css);
serviced.log.forEach((line) => console.log(`services         : ${line}`));
body = serviced.body;
css = serviced.css;

/* ------------------------------------------------------------------ *
 * 9c. Localise — this deployment's location and contact details.
 *     Order matters: the compound address phrases go first, then the
 *     street name, then the bare city, so nothing is replaced twice.
 *     Only the WhatsApp card shows the WhatsApp line; every other
 *     display of the old number is the calling line.
 * ------------------------------------------------------------------ */
const LOCALISE = [
  // Ile-Ife, Osun State — the client's own location.
  ["Nigerian Army Guards Polo Club, Asokoro, Abuja", "Ile-Ife, Osun State"],
  ["Nigerian Army Guards Polo Club", "Ile-Ife, Osun State"],
  ["Asokoro, Abuja", "Ile-Ife, Osun State"],
  ["Asokoro", "Ile-Ife"],
  ["Abuja", "Ile-Ife"],
  // WhatsApp line (the "Message Us Directly" card heading).
  ["<h4>+234 905 312 5316</h4>", "<h4>+234 915 251 5807</h4>"],
  // Calling line — aria-label, "Call …" button text and the footer link.
  ["+234 905 312 5316", "+234 704 839 1455"],
  ["tel:+2349053125316", "tel:+2347048391455"],
  ["wa.me/2349053125316", "wa.me/2349152515807"],
  // The "Call …" button shipped with a dead `href="#"` — make it dial.
  [
    'href="#" target="" data-animation-class="" class="cbutton-_EvrlvfFFZ',
    'href="tel:+2347048391455" target="" data-animation-class="" class="cbutton-_EvrlvfFFZ',
  ],
  // "Get Directions" pointed at the old Asokoro pin — link dropped.
  [
    ' href="https://maps.app.goo.gl/SMn4oWSm3zSg5U8dA?g_st=ac" target=""',
    ' aria-disabled="true"',
  ],
  // Last: "Ile-Ife" carries a non-breaking hyphen (U+2011) so a heading
  // or a paragraph can never break the word across two lines.
  ["Ile-Ife", "Ile\u2011Ife"],
];
let localiseHits = 0;
for (const [from, to] of LOCALISE) {
  const re = new RegExp(escapeRe(from), "g");
  body = body.replace(re, () => (localiseHits++, to));
  css = css.replace(re, () => (localiseHits++, to));
}
console.log(`localise        : ${localiseHits} swap(s) (Ile-Ife, WhatsApp + call lines)`);

/* ------------------------------------------------------------------ *
 * 9d. Hero — drop the eyebrow pill above the headline and keep the
 *     WhatsApp icon glued to its label. In the capture the label was
 *     long enough that the icon wrapped onto its own line; the short
 *     label plus the flex rule appended in step 10 keeps them together
 *     at every width.
 * ------------------------------------------------------------------ */
let heroFixes = 0;

// The pill is a self-contained <div id="paragraph-89aaebb2"> wrapper —
// slice the balanced element out so the column keeps its other children.
const pillAt = body.indexOf('<div id="paragraph-89aaebb2"');
if (pillAt === -1) {
  console.log("hero            : eyebrow pill not found");
} else {
  const tagRe = /<div\b|<\/div>/g;
  tagRe.lastIndex = pillAt;
  let depth = 0;
  let pillEnd = -1;
  let m;
  while ((m = tagRe.exec(body))) {
    if (m[0] === "</div>") {
      if (--depth === 0) { pillEnd = tagRe.lastIndex; break; }
    } else depth++;
  }
  if (pillEnd === -1) throw new Error("eyebrow pill div is unbalanced");
  body = body.slice(0, pillAt) + body.slice(pillEnd);
  heroFixes++;
}

// Hero WhatsApp button: icon + "WhatsApp" (the accessible name stays
// "Chat us on WhatsApp" via the aria-label).
{
  const from = '<span class="main-heading-button">Chat us on WhatsApp</span>';
  const hits = body.split(from).length - 1;
  if (hits === 1) {
    body = body.replace(from, '<span class="main-heading-button">WhatsApp</span>');
    heroFixes++;
  } else {
    console.log(`hero            : whatsapp label — expected 1 match, found ${hits}`);
  }
}
console.log(`hero            : ${heroFixes} fix(es) (pill removed, whatsapp label shortened)`);

/* ------------------------------------------------------------------ *
 * 10. Write output.
 * ------------------------------------------------------------------ */
// Recolour to the blue palette and add dark/light mode (see themify.mjs).
const { themify } = await import("./themify.mjs");
const themed = themify(css, body);
themed.log.forEach((line) => console.log(`themify         : ${line}`));
css = themed.css;
body = themed.html;

// Step 9d's CSS half: the capture lays the button label out as a block,
// so the icon could wrap above the text. A flex row pins it beside the
// label at every width (kept out of themify — it carries no colour).
css +=
  "\n/* Hero WhatsApp button: icon and label always on one line (extract.mjs step 9d). */\n" +
  ".hl_page-preview--content #button-4c40f50f_btn .main-heading-group{display:flex;align-items:center;flex-wrap:nowrap}\n" +
  ".hl_page-preview--content #button-4c40f50f_btn .button-icon-start{flex-shrink:0}\n";

fs.mkdirSync(path.join(ROOT, "content"), { recursive: true });
fs.mkdirSync(path.join(ROOT, "app"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "content", "page.html"), body, "utf8");
fs.writeFileSync(path.join(ROOT, "app", "globals.css"), css, "utf8");

console.log("\nwrote content/page.html");
console.log("wrote app/globals.css");
