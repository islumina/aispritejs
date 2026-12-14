import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps the example index's shared prerequisites consistent with the runtime imports", () => {
  const intro = readFileSync("examples/README.md", "utf8").split("\n## ")[0]!;
  const usingPixi = readdirSync("examples", { withFileTypes: true }).filter((entry) => {
    if (!entry.isDirectory()) return false;
    const source = readFileSync(`examples/${entry.name}/index.ts`, "utf8");
    return /^import (?!type ).* from "pixi\.js";/m.test(source);
  });
  if (usingPixi.length > 0) expect(intro).not.toMatch(/\bno PixiJS\b/i);
});
