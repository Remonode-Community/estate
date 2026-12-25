/**
 * Reports malformed strings in a CSS file: any quote that is opened but
 * never closed before a newline. Prints exact char codes so we can see
 * precisely what the source contains.
 *
 * Run: node scripts/diagnose.mjs [file]
 */
import fs from "node:fs";

const file = process.argv[2] || "app/globals.css";
const css = fs.readFileSync(file, "utf8");

const lineOf = (i) => css.slice(0, i).split("\n").length;

const hits = [];
let i = 0;
while (i < css.length) {
  const ch = css[i];
  if (ch === "'" || ch === '"') {
    const q = ch;
    let j = i + 1;
    let closed = false;
    while (j < css.length) {
      const c = css[j];
      if (c === "\\") {
        j += 2;
        continue;
      }
      if (c === "\n") break;
      if (c === q) {
        closed = true;
        break;
      }
      j++;
    }
    if (!closed) {
      hits.push({ line: lineOf(i), at: i, ctx: css.slice(Math.max(0, i - 45), i + 45) });
      i = Math.max(j, i + 1);
      continue;
    }
    i = j + 1;
    continue;
  }
  i++;
}

console.log(`file: ${file} (${(css.length / 1024).toFixed(1)} KB)`);
console.log(`unterminated strings: ${hits.length}\n`);

for (const h of hits) {
  const codes = [...h.ctx].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) > 126
    ? `<${c.charCodeAt(0).toString(16)}>`
    : c)).join("");
  console.log(`line ${h.line}  @${h.at}`);
  console.log(`  ctx : ${JSON.stringify(h.ctx)}`);
  console.log(`  vis : ${codes}`);
  console.log("");
}

// Show every content: declaration for extra context.
const decls = [...css.matchAll(/content:[^;]{0,60}/g)].map((m) => m[0]);
console.log(`content: declarations (${decls.length}):`);
[...new Set(decls)].forEach((d) => console.log("  " + JSON.stringify(d)));
