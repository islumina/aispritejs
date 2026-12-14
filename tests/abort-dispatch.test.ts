import { expect, it, vi } from "vitest";
import { createSpriteAnimator } from "../src/index.js";
import { platformer } from "../test/fixtures/graphs.js";

it("skips an aborted subscription during a transition driven by an earlier abort handler", () => {
  const animator = createSpriteAnimator(platformer());
  const controller = new AbortController();
  const aborted = vi.fn();
  const live = vi.fn();

  controller.signal.addEventListener("abort", () => animator.update(0));
  animator.onStateChange(aborted, { signal: controller.signal });
  animator.onStateChange(live);
  animator.setInput("speed", 1);
  controller.abort();

  expect(live).toHaveBeenCalledExactlyOnceWith("walk", "idle");
  expect(aborted).not.toHaveBeenCalled();
});

it("skips and detaches an aborted subscription when abort event propagation was stopped", () => {
  const animator = createSpriteAnimator(platformer());
  const controller = new AbortController();
  const aborted = vi.fn();
  const detach = vi.spyOn(controller.signal, "removeEventListener");
  controller.signal.addEventListener("abort", (event) => event.stopImmediatePropagation());
  animator.onStateChange(aborted, { signal: controller.signal });
  controller.abort();
  animator.setInput("speed", 1);
  animator.update(0);

  expect(aborted).not.toHaveBeenCalled();
  expect(detach).toHaveBeenCalledWith("abort", expect.any(Function));
});
