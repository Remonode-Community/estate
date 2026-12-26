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
 *    lowercase phrase are touched; lowercase URL paths stay intact.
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
  // TikTok — restored with the current share link (card link first: the
  // query string version contains the bare URL as a prefix).
  ["https://www.tiktok.com/@lovethvlog?_r=1&amp;_t=ZS-9C4EUXBj19w", "https://vm.tiktok.com/ZS9m8mmK8mYt6-aYF5f/"],
  ["https://www.tiktok.com/@lovethvlog", "https://vm.tiktok.com/ZS9m8mmK8mYt6-aYF5f/"],
  // Facebook profile — the new business page replaces both captured links.
  ["https://www.facebook.com/share/1SjaBfoLSf/", "https://www.facebook.com/profile.php?id=61593880444718"],
  ["https://www.facebook.com/lovethclarence", "https://www.facebook.com/profile.php?id=61593880444718"],
  ["loveth Clarence", "ISAAC REAL ESTATE &amp; BUILDING CONSTRUCTION"],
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
console.log(`localise        : ${localiseHits} swap(s) (Ile-Ife, WhatsApp, call, TikTok + Facebook links)`);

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
 * 9e. Enquiry form — a lead form whose submit handler (wired in
 *     app/PageEffects.tsx) opens WhatsApp with the details prefilled
 *     for the business number, plus the business email in the contact
 *     section. The section is inserted before themify so it is
 *     recoloured with everything else.
 * ------------------------------------------------------------------ */
const EMAIL = "Isaacrealestate123@gmail.com";
// Harvested from the page itself so the number and the icon can never
// drift from the rest of the site.
const WA_HREF = (body.match(/https:\/\/wa\.me\/\d+/) || [])[0];
const WA_PATH = (body.match(/class="zwf-link"[\s\S]{0,500}?<path d="([^"]+)"/) || [])[1];
if (!WA_HREF || !WA_PATH) throw new Error("could not harvest the WhatsApp href/icon for the form");

const ENQUIRY_SECTION =
  '<div id="section-enquiry" data-animation-class data-entrance-clip="1" style="" class="fullSection true c-section c-wrapper section-enquiry"><!----><!----><div class="inner"><!---->' +
  '<div class="enq-head"><p class="enq-eyebrow">Enquiry Form</p>' +
  '<h2 class="enq-title">Tell Us What You Need</h2>' +
  '<p class="enq-sub">Fill in your details and send them straight to our WhatsApp — we reply with availability, pricing and the next steps for land in Ile\u2011Ife.</p></div>' +
  '<div class="enq-card"><form id="isaac-enquiry" action="' + WA_HREF + '" method="get"><div class="enq-grid">' +
  '<div class="enq-field"><label class="enq-label" for="enq-name">Full Name</label>' +
  '<input class="enq-input" id="enq-name" name="name" type="text" autocomplete="name" placeholder="Your full name" required></div>' +
  '<div class="enq-field"><label class="enq-label" for="enq-phone">Phone Number</label>' +
  '<input class="enq-input" id="enq-phone" name="phone" type="tel" autocomplete="tel" placeholder="e.g. 0803 123 4567" required></div>' +
  '<div class="enq-field enq-wide"><label class="enq-label" for="enq-location">Location</label>' +
  '<input class="enq-input" id="enq-location" name="location" type="text" autocomplete="address-level2" placeholder="City or area" required></div>' +
  '<div class="enq-field enq-wide"><label class="enq-label" for="enq-want">What do you want?</label>' +
  '<select class="enq-select" id="enq-want" name="want" required>' +
  '<option value="" selected disabled>Select an option</option>' +
  "<option>Rent apartment</option><option>Buy property</option><option>Buy Land</option>" +
  "<option>Sell Land</option><option>Sell Property</option><option>Manage Property</option>" +
  "<option>Home Building</option></select></div>" +
  '<button class="enq-submit" type="submit">' +
  '<svg class="enq-wa" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="' +
  WA_PATH +
  '"/></svg>Send on WhatsApp</button>' +
  '<p class="enq-alt">Prefer email? <a class="mail-link" href="mailto:' + EMAIL + '">' + EMAIL + "</a></p>" +
  "</div></form></div></div></div></div>";

let enquiryLog = [];
{
  const anchor = '<div id="section-cta"';
  const hits = body.split(anchor).length - 1;
  if (hits === 1) {
    body = body.replace(anchor, ENQUIRY_SECTION + anchor);
    enquiryLog.push("form section inserted");
  } else {
    enquiryLog.push(`cta anchor — expected 1 match, found ${hits}`);
  }

  // The contact intro now names the inbox as well.
  const introFrom =
    "<p>Our address, a direct WhatsApp line and the channels where you can follow Isaac Real Estate.</p>";
  const introTo =
    "<p>Our address, a direct WhatsApp line, the business email and the channels where you can follow " +
    "Isaac Real Estate. Write to us at <a class=\"mail-link\" href=\"mailto:" +
    EMAIL +
    "\">" +
    EMAIL +
    "</a>.</p>";
  const introHits = body.split(introFrom).length - 1;
  if (introHits === 1) {
    body = body.replace(introFrom, introTo);
    enquiryLog.push("email added to contact intro");
  } else {
    enquiryLog.push(`contact intro — expected 1 match, found ${introHits}`);
  }

  // The menu's "Contact" link should land on the enquiry form rather than
  // the address cards. Leave the footer's address link untouched.
  const navContactFrom =
    '<a href="#section-location-contact" aria-label="Contact" target class="mega-menu-link">';
  const navContactTo =
    '<a href="#section-enquiry" aria-label="Contact" target class="mega-menu-link">';
  const navContactHits = body.split(navContactFrom).length - 1;
  if (navContactHits === 1) {
    body = body.replace(navContactFrom, navContactTo);
    enquiryLog.push("menu Contact link points at the form");
  } else {
    enquiryLog.push(`menu Contact link — expected 1 match, found ${navContactHits}`);
  }

  // Instagram is removed for now — drop its card from Social Channels and
  // its link from the contact paragraph. TikTok and Facebook remain.
  const removeDivById = (markup, id) => {
    const start = markup.indexOf(`<div id="${id}"`);
    if (start === -1) return null;
    const tagRe = /<div\b|<\/div>/g;
    tagRe.lastIndex = start;
    let depth = 0;
    let match;
    while ((match = tagRe.exec(markup))) {
      if (match[0] === "</div>") {
        depth--;
        if (depth === 0) {
          return markup.slice(0, start) + markup.slice(tagRe.lastIndex);
        }
      } else depth++;
    }
    throw new Error(`unbalanced div: ${id}`);
  };
  let socialRemoved = 0;
  const afterInstagram = removeDivById(body, "column-24177f14");
  if (afterInstagram === null) {
    enquiryLog.push("Instagram card not found");
  } else {
    body = afterInstagram;
    socialRemoved++;
  }
  const instagramLink =
    'Instagram: <a href="https://www.instagram.com/zoluxproperties" target="_blank" rel="noopener">isaac real estate</a> &nbsp;·&nbsp; ';
  const instagramHits = body.split(instagramLink).length - 1;
  if (instagramHits === 1) {
    body = body.replace(instagramLink, "");
    socialRemoved++;
  } else {
    enquiryLog.push(`contact Instagram link — expected 1 match, found ${instagramHits}`);
  }
  enquiryLog.push(
    socialRemoved === 2
      ? "Instagram removed (TikTok + Facebook kept)"
      : `social removal — ${socialRemoved}/2 edits applied`,
  );
}
console.log(`enquiry         : ${enquiryLog.join("; ")}`);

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
  ".hl_page-preview--content #button-4c40f50f_btn .button-icon-start{flex-shrink:0}\n" +
  "\n/* Intro footer label: the captured 0.34 alpha failed WCAG contrast\n" +
  "   (2.18:1 at 9px on the light background) — 0.66 passes in both themes. */\n" +
  ".zhintro__foot{color:rgba(var(--brand-text-rgb),0.66)}\n" +
  "\n/* Enquiry form section (extract.mjs step 9e). Flat, token-driven so it\n" +
  "   flips with dark/light like the rest of the page. */\n" +
  ".section-enquiry{padding:100px 20px;background-color:var(--brand-bg);border-top:1px solid var(--brand-border)}\n" +
  ".enq-head{max-width:720px;margin:0 auto 44px;text-align:center}\n" +
  ".enq-eyebrow{font-family:var(--contentfont);font-size:13px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--brand-text-main);margin:0 0 14px}\n" +
  ".enq-title{font-family:var(--headlinefont);font-size:clamp(34px,5vw,54px);line-height:1.12;font-weight:600;color:var(--brand-heading);margin:0 0 16px}\n" +
  ".enq-sub{font-family:var(--contentfont);font-size:17px;line-height:1.65;color:var(--brand-text-muted);margin:0}\n" +
  ".enq-card{max-width:760px;margin:0 auto;background-color:var(--brand-surface);border:1px solid var(--brand-border);border-radius:6px;padding:36px 34px;box-shadow:0 14px 34px rgba(0,0,0,.25)}\n" +
  ".enq-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}\n" +
  ".enq-field{display:flex;flex-direction:column;gap:8px;min-width:0}\n" +
  ".enq-wide{grid-column:1/-1}\n" +
  ".enq-label{font-family:var(--contentfont);font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--brand-text-muted)}\n" +
  ".enq-input,.enq-select{font-family:var(--contentfont);font-size:16px;color:var(--brand-text);background-color:var(--brand-surface-1);border:1px solid var(--brand-border);border-radius:4px;padding:14px 16px;width:100%;transition:border-color .15s ease,box-shadow .15s ease}\n" +
  ".enq-input::placeholder{color:var(--brand-text-muted);opacity:.75}\n" +
  ".enq-input:focus,.enq-select:focus{outline:none;border-color:var(--brand-primary);box-shadow:0 0 0 3px rgba(37,99,235,.18)}\n" +
  ".enq-select{appearance:none;-webkit-appearance:none;background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8' fill='none'><path d='M1 1.5L6 6.5L11 1.5' stroke='%2398A6BF' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/></svg>\");background-repeat:no-repeat;background-position:right 16px center;padding-right:44px;cursor:pointer}\n" +
  ".enq-submit{grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:10px;font-family:var(--contentfont);font-size:16px;font-weight:700;color:#FFFFFF;background-color:var(--brand-primary);border:none;border-radius:4px;padding:18px 26px;cursor:pointer;transition:filter .15s ease}\n" +
  ".enq-submit:hover{filter:brightness(1.1)}\n" +
  ".enq-wa{flex:0 0 auto}\n" +
  ".enq-alt{grid-column:1/-1;text-align:center;font-family:var(--contentfont);font-size:15px;color:var(--brand-text-muted);margin:2px 0 0}\n" +
  "a.mail-link{color:var(--brand-text-main);font-weight:600;text-decoration:none}\n" +
  "a.mail-link:hover{text-decoration:underline}\n" +
  ".text-output a.mail-link{color:var(--brand-text-main);font-weight:600;text-decoration:none}\n" +
  "@media only screen and (max-width:767px){\n" +
  "  .section-enquiry{padding:60px 20px!important}\n" +
  "  .enq-grid{grid-template-columns:1fr}\n" +
  "  .enq-card{padding:28px 20px}\n" +
  "}\n";

// Step 9f's CSS half: the WhatsApp enquiry modal (PageEffects.tsx section 6)
// reuses .enq-* controls, so only the backdrop/card/feedback layer is new.
css += `
/* WhatsApp enquiry modal (PageEffects.tsx section 6). Reuses the enquiry
   form's field styles, adds a friendly lead-form card and flips with the
   theme tokens. */
.wa-modal{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147480001;display:flex;align-items:center;justify-content:center;padding:24px 16px;box-sizing:border-box;background:rgba(3,7,18,.72);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);overflow-y:auto;overscroll-behavior:contain;animation:wa-modal-fade .2s ease both}
[data-theme="light"] .wa-modal{background:rgba(11,18,32,.5)}
.wa-modal__card{position:relative;width:min(640px,100%);max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow-y:auto;box-sizing:border-box;background:var(--brand-surface);color:var(--brand-text);border:1px solid var(--brand-border);border-radius:14px;padding:34px 34px 28px;box-shadow:0 28px 80px rgba(0,0,0,.55),0 0 0 1px rgba(var(--brand-primary-rgb),.12);font-family:var(--contentfont,Karla,sans-serif);animation:wa-modal-rise .28s cubic-bezier(.22,.61,.36,1) both}
.wa-modal__close{position:absolute;top:14px;right:14px;display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;padding:0;border:1px solid var(--brand-border);border-radius:50%;background:var(--brand-surface-1);color:var(--brand-text-muted);cursor:pointer;transition:background-color .18s ease,color .18s ease,border-color .18s ease}
.wa-modal__close:hover{background:var(--brand-surface-2);color:var(--brand-text);border-color:var(--brand-primary)}
.wa-modal__close:focus-visible,.wa-modal__done:focus-visible,.wa-modal__open:focus-visible{outline:2px solid var(--brand-primary);outline-offset:2px}
.wa-modal__head{display:flex;flex-direction:column;align-items:center;text-align:center;margin:0 auto 24px;max-width:480px}
.wa-modal__badge{display:inline-flex;align-items:center;justify-content:center;width:54px;height:54px;margin-bottom:16px;border-radius:50%;background:#25D366;color:#fff;box-shadow:0 10px 26px rgba(37,211,102,.32)}
.wa-modal__badge svg{display:block;width:30px;height:30px}
.wa-modal__eyebrow{margin:0 0 8px;font-family:var(--contentfont);font-size:12px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--brand-text-main)}
.wa-modal__title{margin:0 0 10px;font-family:var(--headlinefont);font-size:clamp(28px,4.6vw,38px);line-height:1.12;font-weight:600;color:var(--brand-heading)}
.wa-modal__sub{margin:0;font-family:var(--contentfont);font-size:15px;line-height:1.65;color:var(--brand-text-muted)}
.wa-modal__form .enq-grid{gap:16px}
.wa-modal__form .enq-input,.wa-modal__form .enq-select{border-radius:6px}
.wa-modal__form .enq-input[aria-invalid="true"],.wa-modal__form .enq-select[aria-invalid="true"]{border-color:#f87171;box-shadow:0 0 0 3px rgba(248,113,113,.16)}
[data-theme="light"] .wa-modal__form .enq-input[aria-invalid="true"],[data-theme="light"] .wa-modal__form .enq-select[aria-invalid="true"]{border-color:#dc2626;box-shadow:0 0 0 3px rgba(220,38,38,.12)}
.wa-field-error{margin:0;font-family:var(--contentfont);font-size:13px;line-height:1.4;color:#fca5a5}
[data-theme="light"] .wa-field-error{color:#b91c1c}
.wa-modal__submit{margin-top:20px;width:100%;padding:16px 24px;border-radius:6px;box-shadow:0 12px 28px rgba(var(--brand-primary-rgb),.24);transition:filter .15s ease,transform .15s ease,box-shadow .15s ease;text-decoration:none}
.wa-modal__submit:hover{filter:brightness(1.08);transform:translateY(-1px);box-shadow:0 16px 34px rgba(var(--brand-primary-rgb),.3)}
.wa-modal__submit:active{transform:translateY(0)}
.wa-modal__form .enq-alt{margin:14px 0 0;font-size:14px}
.wa-modal__privacy{margin:10px 0 0;text-align:center;font-family:var(--contentfont);font-size:12px;line-height:1.5;color:var(--brand-text-muted);opacity:.8}
.wa-modal__success{display:flex;flex-direction:column;align-items:center;text-align:center;padding-top:4px}
.wa-modal__success-mark{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;margin-bottom:16px;border-radius:50%;background:rgba(37,211,102,.15);border:1px solid rgba(37,211,102,.4);color:#25D366}
.wa-modal__success-title{margin:0 0 8px;font-family:var(--headlinefont);font-size:clamp(26px,4vw,32px);line-height:1.15;font-weight:600;color:var(--brand-heading)}
.wa-modal__success-text{max-width:420px;margin:0 0 4px;font-family:var(--contentfont);font-size:15px;line-height:1.65;color:var(--brand-text-muted)}
.wa-modal__success-text strong{color:var(--brand-text);font-weight:700}
.wa-modal__open{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:22px;font-family:var(--contentfont);font-size:16px;font-weight:700;color:#fff;background-color:var(--brand-primary);border:none;border-radius:6px;padding:16px 24px;width:100%;cursor:pointer;text-decoration:none;box-shadow:0 12px 28px rgba(var(--brand-primary-rgb),.24);transition:filter .15s ease,transform .15s ease,box-shadow .15s ease}
.wa-modal__open:hover{filter:brightness(1.08);transform:translateY(-1px)}
.wa-modal__done{margin-top:10px;width:100%;padding:14px 22px;border:1px solid var(--brand-border);border-radius:6px;background:transparent;color:var(--brand-text);font-family:var(--contentfont);font-size:15px;font-weight:600;cursor:pointer;transition:background-color .18s ease,border-color .18s ease}
.wa-modal__done:hover{background:var(--brand-surface-2);border-color:var(--brand-primary)}
@keyframes wa-modal-fade{from{opacity:0}to{opacity:1}}
@keyframes wa-modal-rise{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
@media only screen and (max-width:767px){
  .wa-modal{padding:12px}
  .wa-modal__card{max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);padding:28px 20px 22px}
  .wa-modal__head{margin-bottom:20px}
  .wa-modal__badge{width:48px;height:48px;margin-bottom:14px}
  .wa-modal__badge svg{width:26px;height:26px}
}
@media (prefers-reduced-motion:reduce){
  .wa-modal,.wa-modal__card{animation:none}
  .wa-modal__submit,.wa-modal__open{transition:none}
}
`;

fs.mkdirSync(path.join(ROOT, "content"), { recursive: true });
fs.mkdirSync(path.join(ROOT, "app"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "content", "page.html"), body, "utf8");
fs.writeFileSync(path.join(ROOT, "app", "globals.css"), css, "utf8");

console.log("\nwrote content/page.html");
console.log("wrote app/globals.css");
