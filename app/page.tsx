import fs from "node:fs";
import path from "node:path";
import PageEffects from "./PageEffects";

/**
 * The captured page markup lives in content/page.html (produced by
 * `npm run extract`). It is read at request time so the file stays the
 * single source of truth for the rendered DOM.
 */
function getPageHtml(): string {
  const file = path.join(process.cwd(), "content", "page.html");
  return fs.readFileSync(file, "utf8");
}

export default function Home() {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: getPageHtml() }} />
      <PageEffects />
    </>
  );
}
