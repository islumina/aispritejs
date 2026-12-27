# aispritejs Review

Current review state after the 2026-12-14 review of 0.7.1.

## Current Known Issues / Backlog

| Priority | Area | Status | Notes |
| --- | --- | --- | --- |
| P3 | Parser/compiler layering docs | Documented | Parser handles structural shape, compiler handles semantic graph correctness. Keep this distinction in errors/tests. |
| P3 | Optional Pixi peer clarity | Documented | `pixi.js` is optional and type-only for `/pixi`; root remains renderer-free. |
| P3 | Argument validation outside the graph/atlas (`src/sprite/emitter.ts`, `src/pixi/animator.ts`) | Documented | Kept as the 1.0 behaviour. `onStateChange`/`onComplete` accept a non-function handler (it throws a bare `TypeError` at the next notification, rethrown from `update()`), a `signal` that is not an `AbortSignal` throws a bare `TypeError` at subscribe, and `createPixiSpriteAnimator` with a missing `sprite` throws a bare `TypeError` after the texture check. Deferred: no existing error class fits (`InvalidGraphError` describes the graph, `MissingTextureError` the textures), and adding an argument error class is a 1.0 API-surface decision for the maintainer; STABILITY.md documents the boundary. |
| — | Frame key named `textures` | Documented | Spritesheet detection is structural (`pixi.js` is type-only), so a plain texture map with an object under `textures` is read as a Spritesheet. Workaround in README Sharp Edges and the `textures` JSDoc: pass the Spritesheet or `{ textures: map }`. |
| — | Size headroom | Note | 3,450 / 4,502 B (`index`), 3,964 / 5,237 B (`pixi`), 4,292 / 5,587 B (`atlas`) after enabling `minify: true` in `tsup.config.ts` (resolving the 0 B headroom; budgets unchanged). |
| P3 | Non-array transition conditions | Documented | Kept as the 1.0 behaviour. `parseAtlas` accepts a scalar `when`, then `loadAtlas` throws `InvalidGraphError`; rejecting it in the parser would change both entry points' error behaviour. |
| P3 | Empty unused animations | Documented | Kept as the 1.0 behaviour. The schema requires a frame in every animation, but the compiler accepts an empty list until a state references it; enforcing the constraint would reject existing graphs. |
| P3 | Frame containers and state options | Documented | Kept as the 1.0 behaviour. The core accepts an empty array for `frames`, treats a non-boolean `loop` as false and defaults a null `speed` or `defaultFrameDuration`; stricter checks would reject currently accepted graphs. |
| P3 | Malformed diagnostic values | Deferred | A JSON value such as `priority: { "toString": null }` throws `TypeError` during message formatting; reporting `InvalidGraphError` instead would change the observable error class. |
| P3 | Retrying a failed Pixi binding | Documented | Kept as the 1.0 behaviour. A throwing texture getter can leave the sprite on its previous frame; retrying that getter on a same-frame update would invoke user code and could throw again. |
| P3 | Abort propagation stopped on an idle animator | Deferred | When another abort listener stops immediate propagation, cleanup runs on the next notification, unsubscribe or disposal; relying on a dependent native signal for immediate cleanup needs a compatibility decision. |

## Fixed Summary

- Prototype-chain key hardening uses own-property checks.
- Atlas `frames`, `states`, `inputs`, `transitions`, and `when` shapes are validated.
- Non-finite duration/speed/defaultFrameDuration are rejected; invalid `dt` is clamped to no progress.
- Pixi adapter rejects missing frame textures before binding.
- Schema hardening shipped (0.5.8): `minProperties: 1` on `animations`; finite numeric maximums for `duration`, `defaultFrameDuration`, and state `speed`.
- `emit()` re-checks listener membership per call, so a `{ once }` listener can no longer double-fire and a listener removed mid-dispatch (by `dispose()` or an aborted signal) is no longer invoked.
- `onComplete` wraps every subscription with its own identity, so subscribing the same handler twice no longer shares one cleanup entry.
- A throwing `onComplete`/`onStateChange` listener no longer wedges the state machine: `emit()` calls every listener and rethrows the first error, and `update()` still enters `onEnd` in a `finally`.
- The Pixi adapter's `sync()` returns early once the core is disposed, so a listener that calls `dispose()` (and destroys the sprite) mid-update no longer crashes or has its texture overwritten.
- The Pixi adapter binds the initial frame correctly even when the first frame key is the empty string (`boundKey` now starts `undefined`, not `""`).
- The Pixi adapter only stops a playable sprite's own playback after a bind succeeds, so a failed `createPixiSpriteAnimator` call has no side effect on the caller's sprite.
- Documented that a satisfied Number/Boolean self-transition without a trigger is skipped by `resolve()` regardless of priority, so it cannot outrank a lower-priority exit.
- Corrected the "reachable frame keys" claim in README/README_ZHTW/STABILITY: the Pixi adapter requires a texture for every frame of every declared animation, not just frames a state references.
- Replaced the stale README_ZHTW schema backlog line (`minProperties` / finite maxima) with the shipped constraints.
- Corrected the example 02 comment claiming the Pixi adapter hides `onComplete`/`onStateChange`; it delegates both.
- 0.6.0: `update()`/`reset()` are run-to-completion with a FIFO mailbox; a call from a listener runs after the current call (including its `onEnd`), `dispose()` clears the queue, and a throw drops it (re-entrant listener dispatch).
- 0.6.0: `compileGraph` rejects a non-string `initial`, state `animation`/`onEnd`, transition `from`/`to`, or condition `input`/`op` with `InvalidGraphError` naming the field, before any `Object.hasOwn` lookup; validation tests pin each field against the schema's string type (P1 non-string identifiers).
- 0.6.0: `compileGraph` rejects a non-integer transition `priority` (non-numeric priority).
- 0.6.0: the Pixi adapter treats an own `null`/`undefined` texture entry, and a nullish texture map, as missing (nullish texture entries).
- 0.6.0: `parseAtlas` runs the embedded block's structural checks on an explicit `control` and rejects a wrong-typed `control.initial`/`control.defaultFrameDuration` (unchecked control block).
- 0.6.0: `update()` drops a step that would overflow `elapsed` to `Infinity` (huge finite `dt` overflow); the atlas budget blocker was cleared by trimming plus the 0.6.0 budget raise.
- 0.6.0: the Pixi adapter syncs the sprite in `finally`, so a throwing listener no longer leaves it on a frame the core has left.
- 0.6.0 family rules: `createSpriteAnimator`/`createPixiSpriteAnimator` report a malformed graph shape with `InvalidGraphError` instead of a bare `TypeError`; `package.json` `exports` nest `types` under `import`/`require` with `.d.cts` types, checked by the recursive `verify-exports` and `test/exports.test.ts`.
- 0.6.0 docs: corrected the Spritesheet-detection workaround for a frame named `textures` (the old `spritesheet.textures` advice hit the same misdetection).
- 0.6.0 size: the dead onEnd guard clauses and `CompiledState.animation` field, the duplicated input-default and duration/speed gates, and comments esbuild kept inside object literals were removed; `reset()` reuses `enter()`.
- 0.7.0: A graph without `initial` whose state names include an integer-like key now throws `InvalidGraphError` instead of silently starting in that key (JS enumerates array-index keys first, so declaration order is lost).
- 0.7.0: A looping state wraps `elapsed` into `[0, total)` on every step, so one huge finite `dt` (1e18 ms) can no longer freeze the clip by absorbing every later step.
- 0.7.0: The core compiler (shared by the Pixi adapter) rejects a non-string animation frame key with `InvalidGraphError`, matching the schema and `parseAtlas()`; `["a"]` no longer stringifies into frame `"a"`.
- 0.7.0: `parseAtlas()` iterates animation frame lists with `for..of` so sparse array holes throw `InvalidAtlasError` at parse time.
- 0.7.0: `compileGraph` rejects `NaN` in numeric input defaults and numeric transition conditions with `InvalidGraphError`, matching `setInput()`.
- `compileGraph` iterates `graph.transitions` by index instead of `.forEach()`, so sparse array holes throw `InvalidGraphError` instead of being skipped.
- `parseAtlas()` iterates `transitions` and `when` arrays by index instead of `.forEach()`, so sparse array holes throw `InvalidAtlasError` at parse time.
- `onStateChange()` and `onComplete()` attach the `AbortSignal` listener before registering the subscription, so a malformed `options.signal` throws `TypeError` without leaking a listener.
- Loop timing reduces a finite step to the remainder of a cycle before adding it to the existing playback position.
- Listener delivery checks the signal before calling the handler and detaches subscriptions whose abort event was interrupted.
- Disposal also cleans up a subscription whose options getter or abort hook registration disposed the animator.
- Pixi sync checks that the binding is still current after reading the texture and before applying its anchor.
- The shipped documentation indexes link to repository files that the npm package omits.
- Both READMEs and the onEnd JSDoc describe notifications only when state names change, including when the target is already the initial state.
- The examples index distinguishes the core platformer from the headless PixiJS explosion.

## Verification Baseline

- `pnpm typecheck`
- `pnpm test`
- `pnpm verify:docs`
- `pnpm verify:exports`
- `pnpm verify:dist`
- `pnpm verify:llms`
- `pnpm check:size`
