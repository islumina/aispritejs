import { describe, expect, it, vi } from "vitest";
import {
  createSpriteAnimator,
  type SpriteAnimator,
  SpriteAnimatorDisposedError,
  type SpriteGraph,
} from "../src/index.js";
import { platformer } from "./fixtures/graphs.js";

// Toggle idle⇄walk to emit a state change on demand.
function toWalk(a: SpriteAnimator): void {
  a.setInput("speed", 1);
  a.update(0);
}
function toIdle(a: SpriteAnimator): void {
  a.setInput("speed", 0);
  a.update(0);
}

// a → b on `go`, then b → c unconditionally: one update(0) after `go` yields
// a→b, and an update(0) from a listener yields b→c once the outer call's
// listeners have all run (run-to-completion mailbox).
function abc(): SpriteGraph {
  return {
    animations: { a: ["a0"], b: ["b0"], c: ["c0"] },
    inputs: { go: { type: "boolean", default: false } },
    states: {
      a: { animation: "a", loop: true },
      b: { animation: "b", loop: true },
      c: { animation: "c", loop: true },
    },
    transitions: [
      { from: "a", to: "b", when: [{ input: "go", op: "Equals", value: true }] },
      { from: "b", to: "c" },
    ],
    initial: "a",
  };
}

describe("onStateChange", () => {
  it("notifies every listener with (to, from)", () => {
    const a = createSpriteAnimator(platformer());
    const one = vi.fn();
    const two = vi.fn();
    a.onStateChange(one);
    a.onStateChange(two);
    toWalk(a);
    expect(one).toHaveBeenCalledWith("walk", "idle");
    expect(two).toHaveBeenCalledWith("walk", "idle");
  });

  it("stops notifying after unsubscribe", () => {
    const a = createSpriteAnimator(platformer());
    const fn = vi.fn();
    const unsub = a.onStateChange(fn);
    unsub();
    toWalk(a);
    expect(fn).not.toHaveBeenCalled();
  });

  it("honours { once } — fires a single time across many changes", () => {
    const a = createSpriteAnimator(platformer());
    const fn = vi.fn();
    a.onStateChange(fn, { once: true });
    toWalk(a);
    toIdle(a);
    toWalk(a);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("removes the listener when its { signal } aborts", () => {
    const a = createSpriteAnimator(platformer());
    const fn = vi.fn();
    const ctrl = new AbortController();
    a.onStateChange(fn, { signal: ctrl.signal });
    toWalk(a);
    expect(fn).toHaveBeenCalledTimes(1);
    ctrl.abort();
    toIdle(a);
    toWalk(a);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("never attaches a listener for an already-aborted signal", () => {
    const a = createSpriteAnimator(platformer());
    const fn = vi.fn();
    const unsub = a.onStateChange(fn, { signal: AbortSignal.abort() });
    toWalk(a);
    expect(fn).not.toHaveBeenCalled();
    expect(unsub).toBeTypeOf("function");
    unsub();
  });

  it("cleans up the abort listener for a { once, signal } handler", () => {
    const a = createSpriteAnimator(platformer());
    const fn = vi.fn();
    const ctrl = new AbortController();
    a.onStateChange(fn, { once: true, signal: ctrl.signal });
    toWalk(a); // fires once, cleanup detaches the abort listener
    expect(fn).toHaveBeenCalledTimes(1);
    expect(() => ctrl.abort()).not.toThrow(); // detached cleanly
    toIdle(a);
    toWalk(a);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not leak the listener when signal.addEventListener throws TypeError", () => {
    const a = createSpriteAnimator({
      animations: { a: ["a0"], b: ["b0"] },
      inputs: { go: { type: "boolean", default: false } },
      states: {
        a: { animation: "a", loop: false, onEnd: "b" },
        b: { animation: "b", loop: true },
      },
      transitions: [{ from: "b", to: "a", when: [{ input: "go", op: "Equals", value: true }] }],
      initial: "a",
    });
    const onChange = vi.fn();
    const onDone = vi.fn();
    expect(() => a.onStateChange(onChange, { signal: {} as AbortSignal })).toThrow(TypeError);
    expect(() => a.onComplete(onDone, { signal: {} as AbortSignal })).toThrow(TypeError);
    expect(() => a.onComplete(onDone, { signal: false as unknown as AbortSignal })).toThrow(
      TypeError,
    );
    a.update(100); // completes "a" and transitions to "b"
    expect(onDone).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("onComplete", () => {
  it("supports { once } and unsubscribe", () => {
    const a = createSpriteAnimator({
      animations: { attack: ["a0"] },
      frames: { a0: { duration: 100 } },
      inputs: { go: { type: "trigger" } },
      states: { attack: { animation: "attack", loop: false }, idle: { animation: "attack" } },
      transitions: [{ from: "attack", to: "idle", when: [{ input: "go", op: "Trigger" }] }],
      initial: "attack",
    });
    const fn = vi.fn();
    const unsub = a.onComplete(fn, { once: true });
    a.update(100); // completes
    expect(fn).toHaveBeenCalledExactlyOnceWith("attack");
    unsub(); // no throw after a once-handler already cleaned up
  });

  // Each onComplete subscription is independent even when the same handler
  // function is subscribed more than once (mirrors onStateChange).
  function selfLoop(): SpriteGraph {
    return {
      animations: { a: ["a0"] },
      inputs: {},
      states: { a: { animation: "a", onEnd: "a" } },
      transitions: [],
    };
  }

  it("a stale unsubscribe does not cancel a later subscription of the same handler", () => {
    const a = createSpriteAnimator(selfLoop());
    const h = vi.fn();
    const off1 = a.onComplete(h);
    off1();
    a.onComplete(h);
    off1(); // idempotent: must be a no-op now
    a.update(100);
    expect(h).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("the same handler subscribed twice is called twice", () => {
    const a = createSpriteAnimator(selfLoop());
    const h = vi.fn();
    a.onComplete(h);
    a.onComplete(h);
    a.update(100);
    expect(h).toHaveBeenCalledTimes(2);
  });

  it("aborting one subscription's signal leaves another subscription of the same handler", () => {
    const a = createSpriteAnimator(selfLoop());
    const h = vi.fn();
    const s1 = new AbortController();
    a.onComplete(h, { signal: s1.signal });
    a.onComplete(h);
    s1.abort();
    a.update(100);
    expect(h).toHaveBeenCalledTimes(1);
  });

  it("dispose() detaches every abort hook when the same handler is subscribed twice", () => {
    const a = createSpriteAnimator(selfLoop());
    const h = vi.fn();
    const s1 = new AbortController();
    const s2 = new AbortController();
    const spy1 = vi.spyOn(s1.signal, "removeEventListener");
    const spy2 = vi.spyOn(s2.signal, "removeEventListener");
    a.onComplete(h, { signal: s1.signal });
    a.onComplete(h, { signal: s2.signal });
    a.dispose();
    expect(spy1).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(spy2).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});

describe("emitter edge cases", () => {
  it("does not invoke listeners registered before dispose, and blocks further driving", () => {
    const a = createSpriteAnimator(platformer());
    const spy = vi.fn();
    a.onStateChange(spy);
    a.dispose();
    expect(spy).not.toHaveBeenCalled(); // dispose clears listeners; nothing fires
    expect(() => a.update(0)).toThrow(); // a disposed machine cannot be driven
  });

  it("a handler that unsubscribes itself mid-emit does not disturb the others", () => {
    const a = createSpriteAnimator(platformer());
    const calls: string[] = [];
    let unsubA: () => void = () => {};
    const A = vi.fn(() => {
      calls.push("A");
      unsubA(); // remove self during this emit
    });
    const B = vi.fn(() => {
      calls.push("B");
    });
    unsubA = a.onStateChange(A);
    a.onStateChange(B);

    toWalk(a); // first emit: the snapshot lets both fire once, in order
    expect(calls).toEqual(["A", "B"]);

    toIdle(a); // second emit: A removed itself → only B fires
    expect(A).toHaveBeenCalledTimes(1);
    expect(B).toHaveBeenCalledTimes(2);
  });

  // SPR-R-01: dispose() must detach abort hooks from caller AbortSignals so
  // long-lived signals do not accumulate dead handlers after the machine dies.
  it("dispose() detaches abort hooks from caller AbortSignals (SPR-R-01)", () => {
    const a = createSpriteAnimator(platformer());
    const ctrl = new AbortController();

    // Spy on the signal's removeEventListener so we can assert it is called.
    const removeSpy = vi.spyOn(ctrl.signal, "removeEventListener");

    const fn = vi.fn();
    a.onStateChange(fn, { signal: ctrl.signal });

    // Baseline: no detach yet.
    expect(removeSpy).not.toHaveBeenCalled();

    // dispose() must flush all abort hooks.
    a.dispose();

    // The abort hook must have been detached.
    expect(removeSpy).toHaveBeenCalledWith("abort", expect.any(Function));

    // The signal must not have residual listeners — firing it after dispose
    // must not invoke the handler.
    fn.mockClear();
    ctrl.abort();
    expect(fn).not.toHaveBeenCalled();
  });

  // SPR-R-01 (onComplete channel): same contract via the complete signal.
  it("dispose() detaches abort hooks from onComplete AbortSignals (SPR-R-01)", () => {
    const a = createSpriteAnimator({
      animations: { idle: ["i0"] },
      inputs: {},
      states: { idle: { animation: "idle", loop: false } },
      transitions: [],
      initial: "idle",
    });
    const ctrl = new AbortController();
    const removeSpy = vi.spyOn(ctrl.signal, "removeEventListener");
    a.onComplete(vi.fn(), { signal: ctrl.signal });
    expect(removeSpy).not.toHaveBeenCalled();
    a.dispose();
    expect(removeSpy).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  // C8: clear() must not abort early when a cleanup (detachAbort) throws.
  // Attach two listeners — the first with an AbortSignal whose removeEventListener
  // is spied to throw, the second plain. Call dispose() → stateChange.clear()
  // iterates over cleanups; a throwing cleanup must not prevent the remaining
  // listener from being removed and must not propagate out of dispose().
  it("clear() fully clears listeners even when an abort-hook cleanup throws (C8)", () => {
    const a = createSpriteAnimator(platformer());

    // A real AbortController gives us a properly-typed signal; spy on
    // removeEventListener so the first call throws, simulating a misbehaving signal.
    const ctrl = new AbortController();
    let throwCount = 0;
    vi.spyOn(ctrl.signal, "removeEventListener").mockImplementation(() => {
      throwCount++;
      if (throwCount === 1) throw new Error("detachAbort deliberately throws");
    });

    const fn1 = vi.fn();
    const fn2 = vi.fn();
    a.onStateChange(fn1, { signal: ctrl.signal });
    a.onStateChange(fn2); // plain listener — must also be cleared

    // dispose() calls stateChange.clear(); the first cleanup throws (spied signal).
    // The second listener must still be cleared, and dispose must not rethrow.
    expect(() => a.dispose()).not.toThrow();
    expect(a.disposed).toBe(true);

    // After dispose, driving the machine must throw — listeners are gone.
    expect(() => a.update(0)).toThrow();

    // fn1 and fn2 must not fire on any subsequent state change (listeners cleared).
    // (Cannot drive a disposed machine, so we verify indirectly: both mocks uncalled
    //  after the dispose call, confirming no stale emit happened during clear.)
    expect(fn1).not.toHaveBeenCalled();
    expect(fn2).not.toHaveBeenCalled();
  });

  // B9: emitter abort-before-fire.
  // Register onStateChange and onComplete with { once, signal }, abort the controller
  // BEFORE any state change, then cause a state change — the handlers must never fire
  // and no internal corruption should occur (a normal listener still works).
  it("abort-before-fire: { once, signal } handler never invoked after pre-fire abort", () => {
    const a = createSpriteAnimator(platformer());
    const abortedHandler = vi.fn();
    const normalHandler = vi.fn();
    const abortedComplete = vi.fn();

    const ctrl = new AbortController();
    // Register with { once, signal } on both channels.
    a.onStateChange(abortedHandler, { once: true, signal: ctrl.signal });
    a.onComplete(abortedComplete, { once: true, signal: ctrl.signal });
    // Register a normal (no signal) listener to verify it still works after abort.
    a.onStateChange(normalHandler);

    // Abort BEFORE any state change.
    ctrl.abort();

    // Now cause a state change (idle → walk).
    toWalk(a);

    // The aborted handler must have never been called.
    expect(abortedHandler).not.toHaveBeenCalled();
    // The normal listener still works — no internal corruption.
    expect(normalHandler).toHaveBeenCalledOnce();
    // onComplete handler also never called (no clip completion here, just verifying no crash).
    expect(abortedComplete).not.toHaveBeenCalled();
  });

  // A listener removed during an in-flight dispatch (by a `once` wrapper, by
  // dispose(), or by an aborted signal) must not be called by the remainder of
  // that dispatch. A nested update() is queued, so the `once` listener sees the
  // outer a→b first and is gone before the queued b→c runs.
  it("a { once } listener fires once even when an earlier listener re-enters update()", () => {
    const a = createSpriteAnimator(abc());
    const rec = vi.fn();
    a.onStateChange((to) => {
      if (to === "b") a.update(0);
    });
    a.onStateChange(rec, { once: true });
    a.setInput("go", true);
    a.update(0);
    expect(a.activeState).toBe("c");
    expect(rec).toHaveBeenCalledExactlyOnceWith("b", "a");
  });

  it("a listener registered after one that calls dispose() is not invoked", () => {
    const a = createSpriteAnimator(abc());
    const rec = vi.fn();
    a.onStateChange(() => a.dispose());
    a.onStateChange(rec);
    a.setInput("go", true);
    a.update(0);
    expect(a.disposed).toBe(true);
    expect(rec).not.toHaveBeenCalled();
  });

  it("a listener whose { signal } aborts mid-dispatch is not invoked", () => {
    const a = createSpriteAnimator(abc());
    const ctrl = new AbortController();
    const rec = vi.fn();
    a.onStateChange(() => ctrl.abort());
    a.onStateChange(rec, { signal: ctrl.signal });
    a.setInput("go", true);
    a.update(0);
    expect(rec).not.toHaveBeenCalled();
  });
});

// Run-to-completion (ai*js family rule for state-owning dispatchers): an
// update() / reset() called from a listener is queued in a FIFO mailbox and
// runs after the outer call's last notification.
describe("re-entrant update() / reset() are queued", () => {
  it("a nested update() runs after every listener of the outer update()", () => {
    const a = createSpriteAnimator(abc());
    const log: string[] = [];
    a.onStateChange((to, from) => {
      log.push(`first ${from}->${to} @${a.activeState}`);
      if (to === "b") a.update(0);
      log.push(`after nested @${a.activeState}`);
    });
    a.onStateChange((to, from) => log.push(`second ${from}->${to} @${a.activeState}`));
    a.setInput("go", true);
    a.update(0);
    expect(log).toEqual([
      "first a->b @b",
      "after nested @b", // the nested call returned without running
      "second a->b @b", // later listeners still see the outer transition
      "first b->c @c",
      "after nested @c",
      "second b->c @c",
    ]);
    expect(a.activeState).toBe("c");
  });

  it("nested calls drain in FIFO order", () => {
    const a = createSpriteAnimator(abc());
    const log: string[] = [];
    a.onStateChange((to, from) => {
      log.push(`${from}->${to}`);
      if (to === "b") {
        a.update(0); // b -> c
        a.reset(); // c -> a
      }
    });
    a.setInput("go", true);
    a.update(0);
    expect(log).toEqual(["a->b", "b->c", "c->a"]);
    expect(a.activeState).toBe("a");
  });

  it("setInput() from a listener applies at once (never queued)", () => {
    const a = createSpriteAnimator(platformer());
    let threwInListener = false;
    a.onStateChange((to) => {
      if (to !== "walk") return;
      try {
        a.setInput("speed", Number.NaN); // validated synchronously, right here
      } catch {
        threwInListener = true;
      }
      a.setInput("speed", 0);
      a.update(0); // queued; runs after this call and sees speed 0
    });
    a.setInput("speed", 1);
    a.update(0);
    expect(threwInListener).toBe(true);
    expect(a.activeState).toBe("idle");
  });

  it("dispose() from a listener drops the queued calls", () => {
    const a = createSpriteAnimator(abc());
    const rec = vi.fn();
    a.onStateChange((to) => {
      if (to === "b") {
        a.update(0); // queued b -> c
        a.dispose();
      }
    });
    a.onStateChange(rec);
    a.setInput("go", true);
    expect(() => a.update(0)).not.toThrow();
    expect(a.disposed).toBe(true);
    expect(a.activeState).toBe("b"); // the queued update never ran
    expect(rec).not.toHaveBeenCalled(); // cleared by dispose()
  });

  it("a nested update() after dispose() still throws SpriteAnimatorDisposedError", () => {
    const a = createSpriteAnimator(abc());
    a.onStateChange(() => {
      a.dispose();
      a.update(0);
    });
    a.setInput("go", true);
    expect(() => a.update(0)).toThrow(SpriteAnimatorDisposedError);
  });

  it("a throwing listener drops the queued calls and resets the dispatch flag", () => {
    const a = createSpriteAnimator(abc());
    a.onStateChange((to) => {
      if (to === "b") a.reset(); // queued, then dropped by the throw below
    });
    a.onStateChange((to) => {
      if (to === "b") throw new Error("boom");
    });
    a.setInput("go", true);
    expect(() => a.update(0)).toThrow("boom");
    expect(a.activeState).toBe("b"); // the queued reset() never ran
    // Not wedged in "dispatching": the next outer call runs normally, and the
    // dropped reset() does not resurface after it.
    a.update(0);
    expect(a.activeState).toBe("c");
  });

  it("an error from a queued call propagates from the outermost update()", () => {
    const a = createSpriteAnimator(abc());
    a.onStateChange((to) => {
      if (to === "b") a.update(0);
      if (to === "c") throw new Error("from queued");
    });
    a.setInput("go", true);
    expect(() => a.update(0)).toThrow("from queued");
    expect(a.activeState).toBe("c"); // state stays at the last commit
    a.reset(); // dispatch flag was reset
    expect(a.activeState).toBe("a");
  });

  it("two animators have independent mailboxes", () => {
    const x = createSpriteAnimator(abc());
    const y = createSpriteAnimator(abc());
    y.setInput("go", true);
    x.onStateChange((to) => {
      if (to === "b") {
        y.update(0); // a different animator: runs at once
        expect(y.activeState).toBe("b");
      }
    });
    x.setInput("go", true);
    x.update(0);
    expect(x.activeState).toBe("b");
  });
});
