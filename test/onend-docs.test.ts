import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createSpriteAnimator } from "../src/index.js";

it.each(["README.md", "README_ZHTW.md"])(
  "%s gives the notification count when onEnd returns to initial",
  (doc) => {
    const a = createSpriteAnimator({
      animations: { idle: ["i"], jump: ["j"] },
      inputs: { jump: { type: "trigger" } },
      initial: "idle",
      states: {
        idle: { animation: "idle", loop: true },
        jump: { animation: "jump", onEnd: "idle" },
      },
      transitions: [{ from: "idle", to: "jump", when: [{ input: "jump", op: "Trigger" }] }],
    });
    a.fireTrigger("jump");
    a.update(0);
    const changed = vi.fn();
    a.onStateChange(changed);
    a.onComplete(() => a.reset());
    a.update(100);

    const example = readFileSync(doc, "utf8")
      .split("\n")
      .find(
        (line) => line.includes("reset()") && line.includes("onEnd") && line.includes("onComplete"),
      );
    expect(example).toBeDefined();
    expect(example?.match(/onStateChange\([^)]*\)/g)).toHaveLength(changed.mock.calls.length);
  },
);
