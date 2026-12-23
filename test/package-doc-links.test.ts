import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("resolves documentation links from the installed package", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { files: string[] };
  const missing: string[] = [];
  for (const doc of ["README.md", "README_ZHTW.md", "llms.txt", "llms-full.txt"]) {
    const contents = readFileSync(doc, "utf8");
    // The short index uses plain destinations. The READMEs and full index use Markdown links.
    const links = doc === "llms.txt" ? /^- [^\n]+: (\S+)$/gm : /\]\(([^)\s]+)\)/g;
    for (const [, target] of contents.matchAll(links)) {
      if (!target || /^(?:https?:|#)/.test(target)) continue;
      const file = target.split("#")[0]!;
      const included = pkg.files.some((entry) => file === entry || file.startsWith(`${entry}/`));
      if (!existsSync(file) || !included) {
        missing.push(`${doc} -> ${target}`);
      }
    }
  }
  expect(missing).toEqual([]);
});
