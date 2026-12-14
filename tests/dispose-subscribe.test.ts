import { getEventListeners } from "node:events";
import { expect, it, vi } from "vitest";
import { createSpriteAnimator } from "../src/index.js";
import { platformer } from "../test/fixtures/graphs.js";

it("leaves no abort hook when reading subscription options disposes the animator", () => {
  const animator = createSpriteAnimator(platformer());
  const { signal } = new AbortController();
  animator.onComplete(vi.fn(), {
    get signal() {
      animator.dispose();
      return signal;
    },
  });

  expect(animator.disposed).toBe(true);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});

it("detaches an abort hook when its registration disposes the animator", () => {
  const animator = createSpriteAnimator(platformer());
  const { signal } = new AbortController();
  const add = signal.addEventListener.bind(signal);
  vi.spyOn(signal, "addEventListener").mockImplementation((...args) => {
    add(...args);
    animator.dispose();
  });

  animator.onStateChange(vi.fn(), { signal });
  expect(animator.disposed).toBe(true);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});
