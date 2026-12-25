/**
 * scripts/services.mjs
 *
 * The captured page ships three service cards (GoHighLevel's "Investment /
 * Developing / Developed" trio). This swaps in the client's five services:
 * the card markup, classes and CSS of the original cards are reused — only
 * the copy, the numbering and the ids change — and two extra cards are
 * cloned from the first one.
 *
 * Called from extract.mjs after the rebrand and before localisation, so the
 * match strings below are the ones in the original capture.
 */

/** The five cards, in page order. */
const CARDS = [
  {
    n: "01",
    title: "Rent apartment",
    desc: "Homes and apartments to rent in and around Ile-Ife, with clear terms, honest pricing and support from the first viewing to handover.",
  },
  {
    n: "02",
    title: "Land investment",
    desc: "Land held for the years ahead rather than for building right away. A measured way for buyers to take a position in Ile-Ife while they decide how and when to develop.",
  },
  {
    n: "03",
    title: "Land Buying",
    desc: "Guided purchases from first enquiry to allocation — title checks, clear pricing and honest advice at every step of the way.",
  },
  {
    n: "04",
    title: "Properties for sale",
    desc: "Finished homes and developed plots ready to buy, inspected in person and handed over with the paperwork in order.",
  },
  {
    n: "05",
    title: "Developing Estate Land",
    desc: "Land inside estates still being laid out, where the neighbourhood is taking shape rather than finished. A fit for buyers who prefer to plan ahead and build in their own time.",
  },
];

/** Original copy of the three cards, as captured from the source page. */
const ORIGINAL = [
  {
    title: "Investment Land",
    desc: "Land held for the years ahead rather than for building right away. A measured way for buyers to take a position in Abuja while they decide how and when to develop.",
  },
  {
    title: "Developing Estate Lands",
    desc: "Land inside estates still being laid out, where the neighbourhood is taking shape rather than finished. A fit for buyers who prefer to plan ahead and build in their own time.",
  },
  {
    title: "Developed Estate Lands",
    desc: "Plots within estates whose layout is already in place and where neighbours have started to build. Suited to buyers who want to see the setting for themselves before committing.",
  },
];

const ROW_ID = "row-7ba74bd0";
const COL_IDS = ["column-c555a170", "column-29f47c6d", "column-02047185"];

/** Matches one exactly-once replacement; a miss is reported, never guessed. */
function swap(html, from, to, log, label) {
  const hits = html.split(from).length - 1;
  if (hits !== 1) {
    log.push(`${label}: expected 1 match, found ${hits} — skipped`);
    return html;
  }
  return html.replace(from, to);
}

/** Slice the balanced `<div>…</div>` that starts at `start`. */
function sliceDiv(html, start) {
  const re = /<div\b|<\/div>/g;
  re.lastIndex = start;
  let depth = 0;
  let m;
  while ((m = re.exec(html))) {
    if (m[0] === "</div>") {
      depth--;
      if (depth === 0) return { chunk: html.slice(start, re.lastIndex), end: re.lastIndex };
    } else {
      depth++;
    }
  }
  throw new Error(`unbalanced <div> starting at ${start}`);
}

const svgOf = (chunk) => (chunk.match(/<svg[\s\S]*?<\/svg>/) || [])[0] || "";

/**
 * Duplicate every CSS rule whose selector mentions one of `pairs`' source
 * ids, with the id rewritten to its clone. Whole rules are copied rather
 * than selectors edited in place so multi-id selectors (GoHighLevel emits
 * long lists) keep working for both the original and the clone. Descends
 * into at-rule blocks so rules inside `@media` are cloned in place.
 */
function duplicateIdRules(css, pairs, log) {
  const map = new Map(pairs);
  const inserts = [];

  /** Scan [from, to) of a rule list; `blockStart` = start of next selector. */
  const scan = (from, to) => {
    let i = from;
    while (i < to) {
      const c = css[i];
      if (c === "/" && css[i + 1] === "*") {
        const e = css.indexOf("*/", i + 2);
        i = e < 0 ? to : e + 2;
        continue;
      }
      if (c === '"' || c === "'") {
        i = skipString(css, i);
        continue;
      }
      if (c === "{") {
        const selector = css.slice(from, i);
        const close = matchBrace(css, i);
        if (close < 0 || close > to) return;
        if (selector.trimStart().startsWith("@")) {
          scan(i + 1, close); // descend into @media / @supports
        } else {
          const touched = [...map.keys()].some((id) => selector.includes(`#${id}`));
          if (touched) {
            let dup = css.slice(i - selector.length, close + 1);
            for (const [src, dst] of map) dup = dup.split(`#${src}`).join(`#${dst}`);
            if (dup !== css.slice(i - selector.length, close + 1)) {
              inserts.push({ at: close + 1, text: dup });
            }
          }
        }
        i = close + 1;
        from = i;
        continue;
      }
      i++;
    }
  };

  scan(0, css.length);
  for (let k = inserts.length - 1; k >= 0; k--) {
    css = css.slice(0, inserts[k].at) + inserts[k].text + css.slice(inserts[k].at);
  }
  if (inserts.length) log.push(`services: ${inserts.length} CSS rule(s) cloned for new ids`);
  return css;
}

/** Index just past the string literal that starts at `i`. */
function skipString(s, i) {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s[j] === q) return j + 1;
  }
  return s.length;
}

/** Index of the `}` matching the `{` at `i` (comments and strings skipped). */
function matchBrace(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "/" && s[j + 1] === "*") {
      const e = s.indexOf("*/", j + 2);
      if (e < 0) return -1;
      j = e + 1;
      continue;
    }
    if (c === '"' || c === "'") { j = skipString(s, j) - 1; continue; }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

export function applyServices(body, css) {
  const log = [];

  const rowIdx = body.indexOf(`<div id="${ROW_ID}"`);
  if (rowIdx < 0) {
    log.push(`row ${ROW_ID} not found — services untouched`);
    return { body, css, log };
  }

  // --- 1. the three original cards ------------------------------------
  const cols = COL_IDS.map((id) => {
    const at = body.indexOf(`<div id="${id}"`);
    if (at < 0) throw new Error(`column ${id} not found`);
    return sliceDiv(body, at);
  });

  // --- 2. retitle / rewrite cards 1-3 and the section intro ------------
  ORIGINAL.forEach((card, i) => {
    const next = CARDS[i];
    body = swap(body, `<h3>${card.title}</h3>`, `<h3>${next.title}</h3>`, log, `card ${next.n} title`);
    body = swap(body, `<p>${card.desc}</p>`, `<p>${next.desc}</p>`, log, `card ${next.n} description`);
    body = swap(body, `<h2>0${i + 1}</h2>`, `<h2>${next.n}</h2>`, log, `card ${next.n} number`);
  });
  body = swap(
    body,
    "Three clear paths to land in Abuja, each handled with the same grounded, personal guidance from first enquiry onward.",
    "Five services in Ile-Ife, each handled with the same grounded, personal guidance from first enquiry onward.",
    log,
    "section intro",
  );

  // --- 3. clone card 1 twice for cards 4 and 5 -------------------------
  const srcIds = [...cols[0].chunk.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  // `id="foo_btn"` is rewritten together with its base id `foo`.
  const baseIds = srcIds.filter((id) => !(id.endsWith("_btn") && srcIds.includes(id.slice(0, -4))));

  const makeClone = (n, iconChunk) => {
    let out = cols[0].chunk;
    const pairs = [];
    for (const id of baseIds) {
      const dst = `${id}-s${n}`;
      pairs.push([id, dst]);
      out = out.split(`id="${id}"`).join(`id="${dst}"`);
      if (srcIds.includes(`${id}_btn`)) {
        out = out.split(`id="${id}_btn"`).join(`id="${dst}_btn"`);
      }
    }
    // distinct icon per card (card 1's icon would otherwise appear 3×)
    const own = svgOf(out);
    if (iconChunk && own) out = out.replace(own, svgOf(iconChunk));
    // copy: number, title, description (the clone is sliced from the
    // *original* card, so it still carries the captured copy)
    out = out.replace("<h2>01</h2>", `<h2>${CARDS[n - 1].n}</h2>`);
    out = out.replace(`<h3>${ORIGINAL[0].title}</h3>`, `<h3>${CARDS[n - 1].title}</h3>`);
    out = out.replace(`<p>${ORIGINAL[0].desc}</p>`, `<p>${CARDS[n - 1].desc}</p>`);
    return { html: out, pairs };
  };

  const clone4 = makeClone(4, cols[1].chunk);
  const clone5 = makeClone(5, cols[2].chunk);

  // --- 4. splice the clones into the row's inner container --------------
  const innerIdx = body.indexOf('<div class="inner"', rowIdx);
  if (innerIdx < 0) throw new Error("row inner container not found");
  const inner = sliceDiv(body, innerIdx);
  const insertAt = inner.end - "</div>".length;
  body = body.slice(0, insertAt) + clone4.html + clone5.html + body.slice(insertAt);
  log.push("services: 2 cards cloned (04, 05)");

  // --- 5. CSS: clone the id-keyed rules, then let the row wrap ----------
  css = duplicateIdRules(css, [...clone4.pairs, ...clone5.pairs], log);
  css +=
    "\n/* Five cards: three per line, the last two centred (scripts/services.mjs).\n" +
    "   The captured row is nowrap — once it wraps, flexbox decides line\n" +
    "   breaks from the hypothetical size (width + margins), so the width is\n" +
    "   trimmed by the 20px of side margins to keep three cards on a line.\n" +
    "   flex-grow is off so the two cards on the second line keep the same\n" +
    "   width as the three above them. Desktop only: below 768px the GHL\n" +
    "   rules stack the columns full-width. */\n" +
    `.hl_page-preview--content .${ROW_ID}>.inner{flex-wrap:wrap;justify-content:center}\n` +
    "@media (min-width:768px){\n" +
    COL_IDS.map((id) => `  .hl_page-preview--content .${id}`).join(",\n") +
    "{width:calc(33.33333333333333% - 20px);flex-grow:0!important;margin-bottom:20px}\n}\n";
  log.push("row set to wrap 3 + 2 (widths trimmed to fit)");

  return { body, css, log };
}
