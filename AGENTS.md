# pixijs-skill-vfx agent guide

Le Nhon Studio runtime and showcase. This file holds the review rules for skill code. Design and measurements of the
zero-GC helper are in `docs/zero-gc-pixi-helper.md`.

## Studio gates

- Zero-GC: a skill's own per-frame code allocates less than 0.5 B/frame in steady state, averaged over a documented window
  (warm-up excluded), at 1, 3 and 8 concurrent casts. Load and setup are excluded and said to be excluded.
- The release target is iPhone 13 mini (A15) Safari/WebKit. Node and Chromium numbers are V8 numbers: label them with
  host, engine version, workload and method, and never present them as A15 results.
- Decoded RGBA8 VRAM under 45 MiB; iso pitch 35.264° (atan(1/√2)), yaw 45°, ground squash 1/√3 (`docs/iso-map-contract.md`).

## Checks to run

```sh
npm run typecheck                 # runtime, examples, gate scenarios, showcase
npm run check:zero-gc             # helper unit tests (incl. real-Pixi parity) + hot-region lint
npm run gate:zero-gc -- --verbose # allocation gate, every scenario, 1/3/8 casts
npm run gate:zero-gc -- van-kiem --flags polish
npm run gate:zero-gc -- van-kiem --chromium-like --runs 3                 # render group + concurrent compiler
npm run gate:zero-gc -- van-kiem --chromium-like --flags polish --runs 3
```

A failing gate is fixed in the skill, never by raising `--budget`, shortening the window or turning off priming.

## Zero-GC review checklist

A change that touches per-frame skill code is reviewed against every line. "Measured 0 once" is not enough: V8's inlining
decisions change with run order, so the gate runs a primed second session.

1. Per-frame functions sit inside `/* zero-gc:begin NAME */ … /* zero-gc:end */`; Pixi writes sit only in
   `/* zero-gc:flush NAME */` regions (normally `SpriteTable.flush`). New hot code without markers is a Request Changes.
2. No `new`, literal, closure, spread, template string, `for-of`, allocating array builtin, `Math.hypot`, `copyWithin` or
   anchor write per frame (lint Z1-Z5).
3. No double crosses a call per frame (Z7): inputs through typed-array fields, results into typed arrays, fractional helpers
   (`hash`, easing) precomputed at construction or written out. This includes rarely taken branches and event code: a call
   that TurboFan compiled before its branch was hot is never inlined, and the gate's `--chromium-like` rows catch it.
4. Sprites that move every frame are driven by a `SpriteTable`; texture swaps that need another anchor use
   `anchorMode: 'fold'` or `frameAnchors`, never `anchor.set`.
5. Hide by alpha unless the pool stays hidden for long spans (Z8).
6. Pools have a fixed capacity set at construction; a full pool returns -1 and the caller handles it (Z9).
7. Every `// zero-gc-ok:` waiver has a reason a reviewer accepts; waivers inside draw code are rare.
8. A new skill adds a gate scenario in `runtime/test/zero-gc-scenarios/` and its row passes.
9. A change to an existing skill's look is proved with `runtime/test/scene-diff.mjs` (0 frames differ) or the diff is
   explained.
10. A Pixi upgrade passes the `SpriteTable` parity test before merge; if Pixi renamed the fields, `direct` turns false and
    the gate shows the setter cost.
11. Before a skill is called zero-GC on the A15, the device run in `docs/zero-gc-pixi-helper.md` section 8 is recorded.

## Repository rules

- Do not push to `main`; work on a branch and open a pull request only when asked.
- Do not skip hooks or checks to get a push through.
- Keep licensing and provenance of generated assets explicit.
