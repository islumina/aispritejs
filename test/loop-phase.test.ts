import { expect, it } from "vitest";
import { createSpriteAnimator } from "../src/index.js";

it("preserves the current frame and its offset across a huge whole-cycle step", () => {
  const animator = createSpriteAnimator({
    animations: { walk: ["left", "right"] },
    inputs: {},
    states: { walk: { animation: "walk", loop: true } },
    transitions: [],
    defaultFrameDuration: 100,
  });

  animator.update(125);
  animator.update(1e20); // An exact multiple of the 200 ms loop.
  expect(animator.activeFrameKey).toBe("right");
  animator.update(74);
  expect(animator.activeFrameKey).toBe("right");
  animator.update(1);
  expect(animator.activeFrameKey).toBe("left");
});
