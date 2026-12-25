/**
 * Recolours the extracted GoHighLevel assets to a single blue brand palette
 * and adds dark/light mode.
 *
 * The source page already drives almost all of its colour through
 * `--brand-*` custom properties, so the work is:
 *
 *   1. flatten the three decorative gold gradients (the brief calls for a
 *      flat palette) and drop the unused `.spotlight` rule;
 *   2. rewrite every remaining colour *literal* into a semantic token,
 *      deciding the token from the CSS property (text / background /
 *      border / shadow) and from the selector (labels sitting on an
 *      accent-filled button need `--brand-on-primary`, not body text);
 *   3. retune the `--brand-*` definitions themselves to the blue palette;
 *   4. append the token blocks: dark defaults, the light override, and a
 *      "keep it dark" override for the two photo-backed sections, which
 *      stay photographic in both modes so their white copy stays legible.
 *
 * Run on its own:  node scripts/themify.mjs
 * (scripts/extract.mjs calls it at the end, so one run does everything)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const START = "/* theme-tokens:start */";
const END = "/* theme-tokens:end */";

/* ------------------------------------------------------------------ *
 * Palette
 * ------------------------------------------------------------------ */

/** Retuned values for the existing `--brand-*` definitions (dark mode). */
const DARK_TOKENS = {
  "--brand-bg": "#0A0C12",
  "--brand-surface": "#12161F",
  "--brand-surface-1": "#171C27",
  "--brand-surface-2": "#1E2432",
  "--brand-nav-bg": "#0D1017",
  "--brand-primary": "#2563EB",
  "--brand-text-main": "#4C8DFF",
  "--brand-heading": "#4C8DFF",
  "--brand-text-muted": "#98A6BF",
  "--brand-border": "#2C4C99",
  "--brand-divider": "#2563EB",
  "--secondary": "#2563EB",
};

/** Tokens that only exist once, so they are declared in the theme blocks. */
const DARK_SHARED = {
  "--brand-text": "#FFFFFF",
  "--brand-text-rgb": "255,255,255",
  "--brand-on-primary": "#FFFFFF",
  "--brand-primary-rgb": "37,99,235",
};

const LIGHT_TOKENS = {
  "--brand-bg": "#F1F4FA",
  "--brand-surface": "#FFFFFF",
  "--brand-surface-1": "#FFFFFF",
  "--brand-surface-2": "#E7ECF6",
  "--brand-nav-bg": "#FFFFFF",
  "--brand-primary": "#1D4ED8",
  "--brand-text-main": "#1D4ED8",
  "--brand-heading": "#1D4ED8",
  "--brand-text-muted": "#55617A",
  "--brand-border": "#D8E0EF",
  "--brand-divider": "#1D4ED8",
  "--brand-text": "#0B1220",
  "--brand-text-rgb": "11,18,32",
  "--brand-on-primary": "#FFFFFF",
  "--brand-primary-rgb": "29,78,216",
};

/** Backgrounds that are photographs: they keep the dark token set in both
 *  modes so the white copy layered on them never loses contrast. */
const CHROME_SECTIONS = ["section-hero", "section-cta"];

/* ------------------------------------------------------------------ *
 * Small CSS scanner (strings + comments aware)
 * ------------------------------------------------------------------ */

function skipString(css, i) {
  const quote = css[i];
  i++;
  while (i < css.length) {
    if (css[i] === "\\") i += 2;
    else if (css[i] === quote) return i + 1;
    else i++;
  }
  return i;
}

function skipWs(css, i) {
  while (i < css.length && /\s/.test(css[i])) i++;
  return i;
}

/** Splits a stylesheet into nodes: rule / at-rule-with-children / at-rule-with-body / raw. */
function parse(css) {
  const nodes = [];
  let i = 0;
  const n = css.length;
  while (i < n) {
    if (css[i] === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      nodes.push({ type: "raw", text: css.slice(i, stop) });
      i = stop;
      continue;
    }
    let j = i;
    while (j < n) {
      const c = css[j];
      if (c === '"' || c === "'") { j = skipString(css, j); continue; }
      if (c === "/" && css[j + 1] === "*") { const e = css.indexOf("*/", j + 2); j = e === -1 ? n : e + 2; continue; }
      if (c === "{" || c === ";" || c === "}") break;
      j++;
    }
    if (j >= n) {
      const rest = css.slice(i).trim();
      if (rest) nodes.push({ type: "raw", text: rest });
      break;
    }
    if (css[j] === "}") {
      nodes.push({ type: "raw", text: css.slice(i, j) });
      i = j + 1;
      continue;
    }
    if (css[j] === ";") {
      nodes.push({ type: "raw", text: css.slice(i, j + 1) });
      i = j + 1;
      continue;
    }
    // prelude { body }
    const prelude = css.slice(i, j);
    let k = j + 1;
    let depth = 1;
    while (k < n && depth > 0) {
      const c = css[k];
      if (c === '"' || c === "'") { k = skipString(css, k); continue; }
      if (c === "/" && css[k + 1] === "*") { const e = css.indexOf("*/", k + 2); k = e === -1 ? n : e + 2; continue; }
      if (c === "{") depth++;
      else if (c === "}") depth--;
      k++;
    }
    const body = css.slice(j + 1, depth === 0 ? k - 1 : k);
    const name = prelude.trim();
    if (name.startsWith("@")) {
      if (/@(?:media|supports|container|layer|keyframes|-webkit-keyframes|document)\b/i.test(name)) {
        nodes.push({ type: "group", prelude, children: parse(body) });
      } else {
        nodes.push({ type: "at", prelude, body });
      }
    } else {
      nodes.push({ type: "rule", selector: prelude, body });
    }
    i = depth === 0 ? k : n;
  }
  return nodes;
}

/** Splits a declaration block into individual `prop:value` entries. */
function splitDecls(body) {
  const out = [];
  let i = 0;
  let start = 0;
  const n = body.length;
  while (i < n) {
    const c = body[i];
    if (c === '"' || c === "'") { i = skipString(body, i); continue; }
    if (c === "/" && body[i + 1] === "*") { const e = body.indexOf("*/", i + 2); i = e === -1 ? n : e + 2; continue; }
    if (c === ";") { out.push(body.slice(start, i + 1)); start = i + 1; }
    i++;
  }
  if (start < n) out.push(body.slice(start));
  return out;
}

/* ------------------------------------------------------------------ *
 * Property roles
 * ------------------------------------------------------------------ */

const TEXT_PROPS = new Set([
  "color", "fill", "stroke", "caret-color", "text-decoration-color",
  "text-emphasis-color", "column-rule-color", "-webkit-text-fill-color",
  "outline-color",
  // GoHighLevel's non-standard typography hooks — they feed the runtime's
  // icon/text colouring, so they behave like `color`.
  "icon-color", "secondary-color", "bold-text-color", "italic-text-color",
  "underline-text-color", "link-text-color", "hover-text-color",
  "cart-icon-color", "cart-icon-active-color", "submenu-color",
  "submenu-hover-text-color",
]);

const BG_PROPS = new Set(["background", "background-color", "background-image"]);

const BORDER_PROPS = new Set([
  "border", "border-color", "border-top", "border-right", "border-bottom",
  "border-left", "border-top-color", "border-right-color",
  "border-bottom-color", "border-left-color", "outline", "outline-color",
]);

const SHADOW_PROPS = new Set(["box-shadow", "text-shadow"]);

/** `#d4af37`, `#D9B98C`, … → the accent-text token, wherever they are text. */
const ACCENT_TEXT_HEX = new Set(["#d9b98c", "#baa654", "#807a4a", "#caa45a"]);

const HEX_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F])/g;
const GOLD_RGBA_RE = /rgba\(\s*212\s*,\s*175\s*,\s*55\s*,\s*([0-9.]+)\s*\)/g;
const WHITE_RE = /#(?:ffffff|fff)(?![0-9a-fA-F])/gi;
const BLACK_RE = /#(?:000000|000)(?![0-9a-fA-F])/gi;
const WHITE_RGB_RE = /rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)/g;
const DARK_BG_HEX = {
  "#0a0a0a": "--brand-bg",
  "#050505": "--brand-bg",
  "#141414": "--brand-surface",
  "#1a1a1a": "--brand-surface-1",
  "#1f1f1f": "--brand-surface-2",
  "#111318": "--brand-nav-bg",
};

/** Is this declaration painting text that sits on an accent-filled button? */
function isFilledButton(selector, body, prop) {
  if (!TEXT_PROPS.has(prop)) return false;
  if (/\.zhintro__cta/i.test(selector)) return true;
  const hasFill =
    /background(?:-color)?:\s*var\(--brand-primary\)/i.test(body) ||
    /background(?:-color)?:\s*#(?:2563eb|1d4ed8)/i.test(body);
  const transparent =
    /background(?:-color)?:\s*var\(--transparent\)/i.test(body) ||
    /background(?:-color)?:\s*transparent/i.test(body);
  const buttonish = /cbutton-|\.button-[A-Za-z0-9]|heading-button|button-icon/i.test(selector);
  if (hasFill) return true;
  return buttonish && !transparent;
}

function transformDecl(decl, ctx) {
  const m = decl.match(/^\s*([a-zA-Z-][a-zA-Z0-9-]*)\s*:/);
  if (!m) return decl;
  const prop = m[1].toLowerCase();
  const head = decl.slice(0, m[0].length);
  let value = decl.slice(m[0].length);

  const setText = (token) => `var(${token})`;
  const filled = isFilledButton(ctx.selector, ctx.body, prop);
  const role = TEXT_PROPS.has(prop)
    ? "text"
    : BG_PROPS.has(prop)
      ? "bg"
      : BORDER_PROPS.has(prop)
        ? "border"
        : SHADOW_PROPS.has(prop)
          ? "shadow"
          : "other";

  /* 1. existing custom-property definitions → new palette */
  if (prop.startsWith("--")) {
    const key = prop.trim();
    if (!DARK_TOKENS[key]) return decl;
    // Swap the definition's colour literal, keeping any trailing `!important`.
    const next = value.replace(/#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)/, DARK_TOKENS[key]);
    return `${head}${next}`;
  }

  /* 2. gold — the colour being replaced */
  value = value.replace(GOLD_RGBA_RE, (_m, a) => `rgba(var(--brand-primary-rgb), ${a})`);
  if (role === "text") {
    value = value.replace(/#d4af37/gi, () => (filled ? setText("--brand-on-primary") : setText("--brand-text-main")));
    value = value.replace(HEX_RE, (hex) =>
      ACCENT_TEXT_HEX.has(hex.toLowerCase()) ? (filled ? setText("--brand-on-primary") : setText("--brand-text-main")) : hex,
    );
  } else if (role === "bg" || role === "border") {
    value = value.replace(/#d4af37/gi, () => "var(--brand-primary)");
    const dark = value.match(HEX_RE);
    if (dark) {
      for (const hex of dark) {
        const token = DARK_BG_HEX[hex.toLowerCase()];
        if (token && role === "bg") value = value.replace(new RegExp(hex.replace("#", "#"), "i"), `var(${token})`);
      }
    }
  } else if (role === "shadow") {
    value = value.replace(/#d4af37/gi, () => "var(--brand-primary)");
  }

  /* 3. white text → body text (or on-accent, when it sits on the fill) */
  if (role === "text") {
    const whiteToken = filled ? "--brand-on-primary" : "--brand-text";
    value = value.replace(WHITE_RGB_RE, (_m, a) => `rgba(var(--brand-text-rgb), ${a})`);
    value = value.replace(WHITE_RE, () => setText(whiteToken));
    value = value.replace(/var\(\s*--white\s*\)/g, () => setText(whiteToken));

    /* 4. black text: only meaningful on an accent fill */
    if (filled) {
      value = value.replace(BLACK_RE, () => setText("--brand-on-primary"));
      value = value.replace(/var\(\s*--black\s*\)/g, () => setText("--brand-on-primary"));
    }

    /* 5. accent via var(--brand-primary) */
    const primaryToken = filled ? "--brand-on-primary" : "--brand-text-main";
    value = value.replace(/var\(\s*--brand-primary\s*\)/g, () => setText(primaryToken));

    // A hairline/divider colour painted as text (GoHighLevel links inside
    // paragraphs) → the text-accent token, which has proper contrast.
    value = value.replace(/var\(\s*--brand-divider\s*\)/g, () => setText("--brand-text-main"));
  }

  /* 6. dark page/surface literals outside of var() definitions */
  if (role === "bg") {
    for (const [hex, token] of Object.entries(DARK_BG_HEX)) {
      if (value.toLowerCase().includes(hex)) {
        value = value.replace(new RegExp(hex.replace(/#/g, "\\#"), "gi"), `var(${token})`);
      }
    }
  }

  /* 7. near-black text on the intro CTA (accent fill) */
  if (role === "text" && /\.zhintro__cta/i.test(ctx.selector)) {
    value = value.replace(/#0a0a0a/gi, () => setText("--brand-on-primary"));
  }

  if (value === decl.slice(m[0].length)) return decl;
  return `${head}${value}`;
}

function transformRule(selector, body) {
  const decls = splitDecls(body);
  const ctx = { selector, body };
  return decls.map((d) => transformDecl(d, ctx)).join("");
}

function walk(nodes) {
  return nodes
    .map((node) => {
      if (node.type === "rule") return `${node.selector}{${transformRule(node.selector, node.body)}}`;
      if (node.type === "at") return `${node.prelude}{${transformRule(node.prelude, node.body)}}`;
      if (node.type === "group") return `${node.prelude}{${walk(node.children)}}`;
      return node.text;
    })
    .join("");
}

/* ------------------------------------------------------------------ *
 * Gradient flattening + dead-rule removal
 * ------------------------------------------------------------------ */

/** Replaces every `name( … )` call (paren-balanced) via `fn(callText)`. */
function replaceCalls(css, name, fn) {
  const needle = `${name}(`;
  let i = 0;
  const out = [];
  for (;;) {
    const at = css.indexOf(needle, i);
    if (at === -1) { out.push(css.slice(i)); break; }
    let depth = 0;
    let j = at + name.length;
    for (; j < css.length; j++) {
      if (css[j] === "(") depth++;
      else if (css[j] === ")" && --depth === 0) { j++; break; }
    }
    out.push(css.slice(i, at), fn(css.slice(at, j)));
    i = j;
  }
  return out.join("");
}

const IS_GOLD = (call) => /212\s*,\s*175\s*,\s*55|d4af37/i.test(call);

function flatten(css) {
  let before = css;
  // The gold hairline divider → a solid rule.
  css = replaceCalls(css, "linear-gradient", (call) => (IS_GOLD(call) ? "var(--brand-divider)" : call));
  // The decorative gold glow behind the welcome screen → nothing.
  css = replaceCalls(css, "radial-gradient", (call) => (IS_GOLD(call) ? "none" : call));
  // `.spotlight` is a blurred green/blue wash the page never renders.
  css = css.replace(/\.spotlight\s*\{[^}]*\}/g, "");
  return { css, changed: css !== before };
}

/* ------------------------------------------------------------------ *
 * Markup
 * ------------------------------------------------------------------ */

/**
 * Colours the CSS pass cannot reach: presentation attributes on the inline
 * SVG icons (and the one gold accent span) still carry the old palette.
 * [regex source, replacement] — matched case-insensitively.
 */
const MARKUP_COLORS = [
  ["#d4af37", "#2563EB"],
  ["rgba\\(\\s*212\\s*,\\s*175\\s*,\\s*55\\s*,\\s*0\\.12\\s*\\)", "rgba(37,99,235,0.12)"],
  ["rgba\\(\\s*212\\s*,\\s*175\\s*,\\s*55\\s*,\\s*0\\.05\\s*\\)", "rgba(37,99,235,0.05)"],
  ["rgba\\(\\s*212\\s*,\\s*175\\s*,\\s*55\\s*,\\s*0\\.18\\s*\\)", "rgba(37,99,235,0.18)"],
  ["#554d26", "#2C4C99"],
];

function transformMarkup(html) {
  let out = html;
  let n = 0;

  // Inline SVG icons still carry the original gold palette — the CSS pass
  // cannot see presentation attributes, so they are rewritten here.
  for (const [from, to] of MARKUP_COLORS) {
    const re = new RegExp(from, "gi");
    out = out.replace(re, () => (n++, to));
  }

  // Accent-coloured copy inside the markup itself — including the italic
  // "Land" in the hero, which still carried the old tan.
  out = out.replace(/color:\s*#(?:d9b98c|baa654|d8b98c)/gi, () => {
    n++;
    return "color:var(--brand-text-main)";
  });

  // Inline styles that point at a fill/divider colour read as text here.
  out = out.replace(/color:\s*var\(\s*--brand-(?:primary|divider)\s*\)/gi, () => {
    n++;
    return "color:var(--brand-text-main)";
  });

  // Photo-backed sections keep the dark token set in light mode.
  for (const id of CHROME_SECTIONS) {
    const needle = `id="${id}"`;
    if (out.includes(needle) && !out.includes(`${needle} data-chrome="dark"`)) {
      out = out.replace(needle, `${needle} data-chrome="dark"`);
      n++;
    }
  }
  return { html: out, changed: n > 0, count: n };
}

/* ------------------------------------------------------------------ *
 * Theme blocks
 * ------------------------------------------------------------------ */

function decls(obj) {
  return Object.entries(obj)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");
}

function themeBlock() {
  const darkAll = { ...DARK_TOKENS, ...DARK_SHARED };
  return `${START}
/* ------------------------------------------------------------------ *
 * Brand tokens. Generated by scripts/themify.mjs — edit the palette in
 * that file, not here.
 *
 *   :root                          dark (default)
 *   [data-theme="light"]           light
 *   [data-theme="light"] [data-chrome="dark"]
 *                                  the photo-backed sections, which stay
 *                                  dark in both modes so their white copy
 *                                  keeps its contrast.
 * ------------------------------------------------------------------ */
:root {
  color-scheme: dark;
${decls(DARK_SHARED)}
}

[data-theme="light"] {
  color-scheme: light;
${decls(LIGHT_TOKENS)}
}

[data-theme="light"] [data-chrome="dark"] {
  color-scheme: dark;
${decls(darkAll)}
}

/* Flat palette: the welcome logo is a dark tile, so it must not be
   screen-blended once the background around it turns light. */
[data-theme="light"] .zhintro__logo {
  mix-blend-mode: normal;
}

/* ------------------------------------------------------------------ *
 * Theme switch (app chrome — not part of the original page).
 * The icon is chosen by [data-theme] alone so the inline boot script in
 * layout.tsx can render the right glyph with no flash.
 * ------------------------------------------------------------------ */
.theme-toggle {
  position: fixed;
  left: 16px;
  bottom: 16px;
  z-index: 99999;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  padding: 0;
  border: 1px solid var(--brand-border);
  border-radius: 8px;
  background: var(--brand-surface-1);
  color: var(--brand-text);
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease,
    color 0.18s ease;
}
.theme-toggle:hover {
  background: var(--brand-surface-2);
  border-color: var(--brand-primary);
  color: var(--brand-text-main);
}
.theme-toggle:focus-visible {
  outline: 2px solid var(--brand-primary);
  outline-offset: 2px;
}
.theme-toggle svg {
  display: block;
  width: 18px;
  height: 18px;
}
.theme-toggle__moon {
  display: none;
}
[data-theme="light"] .theme-toggle__sun {
  display: none;
}
[data-theme="light"] .theme-toggle__moon {
  display: block;
}
/* The fullscreen mobile menu owns the screen while it is open. */
body:has(.nav-menu-desktop:not(.hide-popup)) .theme-toggle {
  display: none;
}
@media (max-width: 640px) {
  .theme-toggle {
    left: 12px;
    bottom: 12px;
    width: 38px;
    height: 38px;
  }
}
${END}`;
}

/* ------------------------------------------------------------------ *
 * Entry point
 * ------------------------------------------------------------------ */

export function themify(css, html) {
  const log = [];
  if (css.includes(START)) {
    log.push("already themified — skipped");
    return { css, html, log, changed: false };
  }

  const flat = flatten(css);
  log.push(flat.changed ? "gradients flattened / dead rules removed" : "no gradients to flatten");

  const themed = walk(parse(flat.css));
  log.push(`css rewritten (${((css.length - themed.length) / 1024).toFixed(1)} KB delta)`);

  const markup = transformMarkup(html);
  log.push(markup.changed ? `markup: ${markup.count} change(s)` : "markup unchanged");

  const out = `${themed}\n${themeBlock()}\n`;
  return { css: out, html: markup.html, log, changed: true };
}

/* CLI ---------------------------------------------------------------- */
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const cssPath = path.join(ROOT, "app", "globals.css");
  const htmlPath = path.join(ROOT, "content", "page.html");
  const result = themify(fs.readFileSync(cssPath, "utf8"), fs.readFileSync(htmlPath, "utf8"));
  if (!result.changed) {
    console.log(result.log.join("\n"));
    process.exit(0);
  }
  fs.writeFileSync(cssPath, result.css, "utf8");
  fs.writeFileSync(htmlPath, result.html, "utf8");
  console.log(result.log.join("\n"));
  console.log(`css size       : ${(result.css.length / 1024).toFixed(1)} KB`);
  console.log("wrote app/globals.css + content/page.html");
}
