/**
 * Post-theme audit: reports anything the recolour should have caught.
 * Run: node scripts/audit-theme.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = fs.readFileSync(path.join(ROOT, "app", "globals.css"), "utf8");
const html = fs.readFileSync(path.join(ROOT, "content", "page.html"), "utf8");
const layout = fs.readFileSync(path.join(ROOT, "app", "layout.tsx"), "utf8");
const site = fs.readFileSync(path.join(ROOT, "lib", "site.ts"), "utf8");
const pageEffects = fs.readFileSync(path.join(ROOT, "app", "PageEffects.tsx"), "utf8");

const count = (re, text = css) => (text.match(re) || []).length;
const problems = [];
const ok = (label, n, expect = 0) => {
  const bad = n !== expect;
  if (bad) problems.push(label);
  console.log(`${bad ? "FAIL" : "ok  "}  ${label.padEnd(42)} ${n}${expect ? ` (expected ${expect})` : ""}`);
};
const need = (label, cond) => {
  if (!cond) problems.push(label);
  console.log(`${cond ? "ok  " : "FAIL"}  ${label.padEnd(42)} ${cond ? "present" : "MISSING"}`);
};

console.log("--- leftovers the palette should have replaced ---");
ok("gold hex #d4af37 (css)", count(/d4af37/gi));
ok("gold rgba(212,175,55,…) (css)", count(/212\s*,\s*175\s*,\s*55/gi));
// markup: SVG presentation attributes and inline accent colours
ok("gold in markup (svg + inline styles)", count(/d4af37|212\s*,\s*175\s*,\s*55|554d26|d8b98c|d9b98c|baa654/gi, html));
ok("decorative gradients", count(/gradient\(/gi));
ok("unused .spotlight rule", count(/\.spotlight\s*\{/gi));

console.log("\n--- theme wiring ---");
ok("theme token block present", count(/theme-tokens:start/gi), 1);
ok("light-mode override", count(/\[data-theme="light"\] \{/g), 1);
ok("photo sections pinned dark", count(/\[data-theme="light"\] \[data-chrome="dark"\] \{/g), 1);
ok("sections tagged in markup", count(/data-chrome="dark"/g, html), 2);
ok("no stray gold in definitions", count(/--brand-[a-z0-9-]*\s*:\s*#(?:d4af37|baa654|807a4a|554d26)/gi));

console.log("\n--- integrity ---");
ok("stray paren after a token", count(/(?<=[^,(])var\(--brand-[a-z0-9-]+\)\)/gi));
ok("line/surface token painted as text", count(/(?<!background-)(?<!border-)(?<!text-decoration-)color:\s*var\(--brand-(?:bg|surface[0-9-]*|border|divider|nav-bg)/gi));
need("theme toggle styles", count(/\.theme-toggle\s*\{/g) > 0);
need("boot script sets data-theme in layout", /setAttribute\("data-theme"/.test(layout));
need("layout renders the toggle", /<ThemeToggle\s*\/>/.test(layout));

// Cloned service cards must not reuse the ids they were copied from.
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
ok("duplicate ids in markup", dupes.length);
if (dupes.length) console.log(`     ${dupes.join(", ")}`);

console.log("\n--- services (scripts/services.mjs) ---");
for (const t of [
  "Rent apartment",
  "Land investment",
  "Land Buying",
  "Properties for sale",
  "Developing Estate Land",
]) {
  need(`card title: ${t}`, html.includes(`<h3>${t}</h3>`));
}
need("wrap rule for the card row", count(/row-7ba74bd0>\.inner\{flex-wrap:wrap/gi) > 0);
need(
  "card width trimmed to fit 3 per line",
  count(/width:calc\(33\.33333333333333% - 20px\)/gi) > 0,
);
need("second line keeps card width", count(/flex-grow:0!important;margin-bottom:20px/gi) > 0);

console.log("\n--- hero (extract.mjs step 9d) ---");
need("eyebrow pill removed", !html.includes('id="paragraph-89aaebb2"'));
need("whatsapp label is icon + WhatsApp", html.includes('<span class="main-heading-button">WhatsApp</span>'));
need("icon pinned beside the label", count(/#button-4c40f50f_btn \.main-heading-group\{display:flex/gi) > 0);

console.log("\n--- enquiry form (extract.mjs step 9e) ---");
need("form present", html.includes('id="isaac-enquiry"'));
need("submit falls back to the business wa.me", html.includes('action="https://wa.me/2349152515807"'));
ok("dropdown has exactly 7 service options", count(/<option>[^<]+<\/option>/g, html), 7);
need("all four fields captured", count(/name="(name|phone|location|want)"/g, html) === 4 && html.includes('for="enq-want"'));
need("business email shown twice (contact + form)", count(/mailto:Isaacrealestate123@gmail\.com/g, html) >= 2);
need("form styles appended", count(/\.enq-submit\{/g) > 0);
need("whatsapp message wired in PageEffects", /New enquiry from the Isaac Real Estate website/.test(pageEffects));
need("whatsapp buttons open the enquiry modal", /closest<HTMLAnchorElement>\('a\[href\*="wa\.me"\]'\)/.test(pageEffects) && /openModal\(link\)/.test(pageEffects));
need("sticky whatsapp float stays a direct link", /closest\("#zwfRoot"\)/.test(pageEffects));
need("modal ship same four fields", ["wa-enq-name", "wa-enq-phone", "wa-enq-location", "wa-enq-want"].every((id) => pageEffects.includes(`id="${id}"`)));
need("whatsapp modal styles appended", count(/\.wa-modal\{/g) > 0);
need("menu Contact link points to the form", html.includes('href="#section-enquiry" aria-label="Contact"'));
const FACEBOOK_PROFILE = "https://www.facebook.com/profile.php?id=61593880444718";
need("facebook profile link in page markup", count(new RegExp(FACEBOOK_PROFILE.replace(/[.?]/g, "\\$&"), "g"), html) === 2 && !/lovethclarence|1SjaBfoLSf/.test(html));
need("facebook profile link in lib/site.ts", site.includes(`facebook: "${FACEBOOK_PROFILE}"`));
need("facebook label is the business name", !/loveth Clarence/.test(html) && count(/ISAAC REAL ESTATE &amp; BUILDING CONSTRUCTION/g, html) === 3);
const TIKTOK_LINK = "https://vm.tiktok.com/ZS9m8mmK8mYt6-aYF5f/";
need("instagram removed from markup", !/instagram|zoluxpropert|zolux_propert/i.test(html));
need("instagram removed from site config", !/instagram|zoluxpropert/i.test(site));
need("tiktok restored with new link in markup", count(new RegExp(TIKTOK_LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), html) === 2 && !/tiktok\.com\/@lovethvlog/i.test(html));
need("tiktok new link in lib/site.ts", site.includes(`tiktok: "${TIKTOK_LINK}"`));
need("modal sits above intro + float", /z-index:2147480001/.test(css));
need("intro footer contrast fixed (0.66 alpha, appended last)", (() => {
  const fix = css.lastIndexOf(".zhintro__foot{color:rgba(var(--brand-text-rgb),0.66)}");
  return fix > 0 && fix > css.indexOf(".zhintro__foot{position");
})());

console.log("\n--- retuned definitions ---");
for (const name of [
  "brand-bg", "brand-surface", "brand-surface-1", "brand-surface-2",
  "brand-primary", "brand-text-main", "brand-heading", "brand-text-muted",
  "brand-border", "brand-divider",
]) {
  const defs = [...css.matchAll(new RegExp(`--${name}\\s*:\\s*([^;}\n]+)`, "g"))].map((m) => m[1].trim());
  const uniq = [...new Set(defs)];
  const stale = uniq.some((v) => /^#(?:1a1a1a|1f1f1f|0a0a0a|141414|111318|554d26|807a4a|baa654|d4af37)$/i.test(v));
  if (stale) problems.push(`stale --${name}`);
  console.log(`${stale ? "FAIL" : "ok  "}  --${name.padEnd(28)} ${uniq.join(" | ")}`);
}

console.log("\n--- token coverage ---");
for (const t of ["--brand-text", "--brand-on-primary", "--brand-primary-rgb", "--brand-text-rgb"]) {
  const n = count(new RegExp(`${t}\\s*:`, "g"));
  const bad = n < 3;
  if (bad) problems.push(t);
  console.log(`${bad ? "FAIL" : "ok  "}  ${t.padEnd(28)} declared ${n}× (dark / light / photo)`);
}

console.log(problems.length ? `\n${problems.length} PROBLEM(S): ${problems.join(", ")}` : "\nall checks passed");
process.exit(problems.length ? 1 : 0);
