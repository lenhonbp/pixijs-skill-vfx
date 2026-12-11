# ZeroGCPixiHelper: zero-GC architecture for PixiJS 8 skills

Status: proposal on branch `claude/project-thread-jn0vmx`, built on `claude/project-thread-105j5i` (Van Kiem zero-GC patch,
03c2a46). Merge 105j5i first. Owner of this document: Technical Architect. Runtime owner: Devin.

Studio gate: a skill's own per-frame code allocates **less than 0.5 B/frame** in steady state, averaged over a documented
window, on iPhone 13 mini (A15) Safari/WebKit. This document says what the helper does toward that gate, what it cannot do,
and how every skill is checked.

## 1. What the helper guarantees, and what it does not

The helper (`runtime/src/zero-gc.ts`, exported from the runtime) removes the allocation sources that were measured in this
repository and gives skills a way of writing per-frame code that has none of them. It does **not** make a skill zero-GC by
being imported: a skill can still box a double in its own draw code. So the studio gate rests on three checks, all in CI:

| Check | What it proves | Where |
| --- | --- | --- |
| Hot-region lint | No allocating syntax and no Pixi setter inside marked per-frame code | `scripts/lint-zero-gc.mjs` |
| Allocation gate | Measured bytes per frame from the skill's own files under real Pixi 8, 1/3/8 casts, after a primed cast | `runtime/test/zero-gc-gate.mjs` |
| Review checklist | The rules the tools cannot see (Z7-Z9) | `docs/studio/gates.md`, Gate 1 |

Neither the Node gate nor the Chromium gate is the A15. JavaScriptCore does not box doubles the way V8 does and its inliner
has other budgets. The release gate for A15 Safari is a device run (section 8). Until it exists, every number in this
document is a V8 number and is labelled as such.

## 2. Where allocations come from in a PixiJS 8 hot path

Measured in this repository (Van Kiem audit, Climax bench, this branch's gate):

1. **Boxed doubles across calls.** A fractional number passed to, or returned from, a call V8 does not inline becomes a new
   HeapNumber (12-16 B). `anchor.set(ax, ay)` on a pose change, `ribbon.push(x, y)`, `show(sprite, alpha)`,
   `smoothUnit(u)` and getters returning floats all did this.
2. **The inlining budget decides, and it moves.** Whether `position.set` inlines depends on what else TurboFan inlined
   into the same function and on the process's history. The gate measured Van Kiem's `flushSwords` (105j5i patch) at
   **0 B/frame on the first cast and 145 / 436 / 1160 B/frame (1/3/8 casts) after one teardown and re-create**, and
   `SpriteTable.flush` itself at 36-108 B/frame in one run order before it stopped calling setters. A per-skill
   "it measured 0 once" is not evidence.
   TurboFan only inlines a call site that its feedback shows as frequent. A draw function compiled early, while one of its
   branches had rarely run (Sheet 4 before the smoke ever showed), keeps that branch's `position.set`, `show()` or
   `smoothUnit()` as real calls for the rest of the session, and they box every frame. Concurrent compilation makes it a
   lottery: Devin's Chromium bench measured Van Kiem at 34-35 B/frame on some runs only, and the gate's `--chromium-like`
   host reproduces 34.1-34.8 B/frame in `drawSheetFour` on the unfixed branch (section 9). Only Z7 removes it, because
   nothing is left to inline.
3. **Texture swaps that need a new anchor** call `anchor.set` at a low, irregular frequency, the worst case for the
   inliner (the top Van Kiem allocator in the audit).
4. **Allocating builtins:** `copyWithin` (TurboFan boxed its length argument), `Math.hypot` (argument list), closures,
   array/object literals, spread, `for-of`, string building.
5. **`visible` writes in Pixi 8** mark the render group's structure dirty and rebuild its instruction list on the next
   render; Pixi also emits events from it. A pool whose sprites come and go every frame should hide by alpha.
6. **Pools that grow** (`push` past the old length, `new Sprite` on cast).
7. **Rarely called code runs in the interpreter.** An event path (`emit`, a beat callback) runs a few times per cast, so V8
   keeps it in Ignition or Sparkplug for a long time, and there every double read from a field or computed is a new
   HeapNumber. Keep doubles out of event code: the Climax event carries the impact point from construction, and callers
   write `event.tMs` from optimized code before the call.

## 3. Rules

Z1-Z6 are checked by the lint inside `/* zero-gc:begin NAME */ … /* zero-gc:end */` regions. Z7-Z9 are review rules.

| Rule | Text |
| --- | --- |
| Z1 | No `new`, array literal or object literal in per-frame code. Preallocate at construction. |
| Z2 | No closures, spread/rest, template literals or string concatenation per frame. |
| Z3 | No `for-of`/`for-in`, no array builtins that allocate or call back (`map`, `forEach`, `slice`, `push`, …). Index loops. |
| Z4 | No `Math.hypot`, `copyWithin`, `arguments`. Use `Math.sqrt(dx * dx + dy * dy)`, index loops or `TypedRing`. |
| Z5 | No anchor writes per frame. Register frame anchors in a `SpriteTable` (`anchorMode: 'fold'`) or keep one sprite per pose. |
| Z6 | No Pixi setter outside a flush region (`/* zero-gc:flush NAME */`). Draw code writes tables; `SpriteTable.flush` writes Pixi. |
| Z7 | No double crosses a call in per-frame code. Inputs go through typed-array fields (`input`, `dt`, `now`), results are written into typed arrays, helpers that return a fraction (`hash`, `smoothUnit`) are precomputed or written out. |
| Z8 | Hide by alpha (`hide: 'alpha'`, the default) unless the pool stays hidden for long spans. |
| Z9 | Every pool has a fixed capacity chosen at construction; a full pool refuses (`-1`) and the caller decides. |

A line can opt out of Z1-Z6 with a trailing `// zero-gc-ok: <reason>`. The lint prints every waiver so review sees it.

## 4. API (`runtime/src/zero-gc.ts`)

### SpriteTable

A fixed set of sprites driven from flat tables. Draw code writes numbers; `flush()` is the only place that touches Pixi.

```ts
const table = new SpriteTable({ frames, parents: layer, capacity: 64, Sprite, anchorMode: 'fold' });
// per frame, in draw code (no Pixi call):
const o = i * SPRITE_STRIDE, v = table.rows;
v[o + COL_X] = x; v[o + COL_Y] = y; v[o + COL_ROTATION] = r; // NaN: keep rotation
v[o + COL_SCALE_X] = sx; v[o + COL_SCALE_Y] = sy; v[o + COL_ALPHA] = a; // <= hideAlpha: hidden, no other write
table.frame[i] = cell; // KEEP_FRAME (-1): keep texture
// once per frame, after all draw code:
table.flush();
```

- **Rows:** `rows` is a `Float64Array`, `SPRITE_STRIDE` (6) doubles per sprite: x, y, rotation, scale x, scale y, alpha.
  `frame` is an `Int32Array` of indices into `frames`.
- **Texture swap:** `flush` assigns `texture` only when it changed.
- **Anchor caching (`anchorMode: 'fold'`):** sprite anchors are 0,0 for life. Each frame's anchor (`frameAnchors`, else the
  texture's `defaultAnchor`) is cached once as a pixel offset `(-ax · orig.w, -ay · orig.h)` and folded into the position
  at flush, rotated and scaled with the sprite. Vertices equal an anchored sprite's (tested against real Pixi 8 to 1e-3);
  skew and pivot are not supported in this mode. `anchorMode: 'fixed'` keeps one anchor (default 0.5, 0.5).
- **Hiding:** alpha at or below `hideAlpha` (default `ALPHA_EPSILON` = 0.004) hides the sprite and skips its other writes.
  `hide: 'alpha'` (default) writes alpha 0; `hide: 'visible'` toggles `visible` (pools hidden for long spans).
- **Adopt (migration):** `adopt: existingSprites` drives sprites a skill already owns: anchors, textures, parents and
  lifetime stay with the skill; rows start from each sprite's current position and scale.
- **No setter with a double, on Pixi 8.** `flush` writes the fields Pixi's setters write (`_position._x/_y`,
  `_scale._x/_y`, `_rotation`, `localAlpha`, `_updateFlags`) and calls `_onUpdate(point)` exactly as the setters do
  (`pixi.js/lib/scene/container/Container.mjs`, `maths/point/ObservablePoint.mjs`, 8.23.0). No call in the flush takes a
  double, so its cost does not depend on inlining. This couples the helper to Pixi 8 internals, so:
  - `direct` is computed at construction and is false when any field is missing (Pixi 7, or an 8.x that renames them);
    the flush then uses the public setters and the gate reports what that costs. `pixiFields: false` forces that path.
  - A unit test plays 200 random frames through both paths in every mode and requires identical local transforms,
    alpha, visibility, texture, update flags and change ticks on real Pixi.
  - A Pixi upgrade must pass that test before merge (`docs/studio/gates.md`, checklist line 10).

### TypedRing

Fixed-capacity history of `stride` doubles per sample (trails, ribbons). Write the sample into `input`, call `commit()`:
O(1), nothing shifts. `offset(i)` is the index of sample `i` (0 = newest); `truncate(n)` expires samples without moving data.

### IndexPool and TimelinePool

`IndexPool(capacity)`: `acquire()` returns a free slot or -1, `release(slot)` throws on a double release. No objects.
`TimelinePool(capacity)`: cast clocks for concurrent plays as parallel typed arrays. Write duration and speed into
`input`, `spawn()` returns a slot or -1. Write the frame time into `dt[0]`, `advance()` steps every live slot and lists
the slots that ended in `ended[0 .. endedCount)`; draw their last frame, then `release(slot)`. Live slots are
`live[0 .. liveCount)`. Integer loops only; no iterator, no callback.

Prefer `releaseEnded()` (once per frame, before `advance()`, also when nothing ended) to a `release(slot)` per ended
slot from the frame: a call that only runs when a play ends is too rare for TurboFan to inline into the frame, so it
compiles on its own later, mid-session, and the gate sees that compile once (the skill factory's Lôi Kiếm Trảm, 3.4 KB at
3 casts, docs/studio/skill-factory.md section 3 rule 8). `IndexPool.releaseSlots(list, count)` is the same for a list.

From a rarely called path (a cast), start a play with `begin(duration)` instead of `spawn()`: speed 1, a small-integer
duration you pass, and no double read. `spawn()` reads duration and speed back out of the `input` Float64Array, and a
rare path runs in the interpreter, where a double read out of a typed array can be a new heap number on every call (48 B
per cast in the skill factory with V8's background compiler on, gate `--chromium-like`). Set the real duration from
optimized code before the next `advance()`. Writing doubles into a typed array on that path is fine: reading them is not.

### FramePasses

Runs a skill's passes from one call site, built once. With several targets the site is megamorphic, so V8 compiles each pass
on its own inlining budget. This is a V8 heuristic that lowered Van Kiem's numbers; section 2 shows it does not hold across
a teardown, which is why `SpriteTable.flush` no longer relies on it. Use it to order passes, not as a guarantee.

### Constants and the control

`ZERO_GC_BUDGET_BYTES_PER_FRAME` (0.5), `ALPHA_EPSILON`, `COL_*`, `SPRITE_STRIDE`, `KEEP_FRAME`, `SLOT_*`.
`zeroGcControl(n)` allocates a known amount in `zero-gc.ts`; the gate uses it as a positive control and skills never call it.

## 5. A new skill (`runtime/examples/sword-qi-burst.ts`)

"Kiếm Khí Bộc Phát" is the integration sample: ten spinning shards per cast that swap between four cells with different
pivots, a dust puff and a fading trail, many casts at once.

```ts
export class SwordQiBurst {
  readonly input = new Float64Array(3);      // cast(): x, y, heading. No double crosses a call (Z7).
  readonly dt: Float64Array;                 // advance(): elapsed ms (= clock.dt)
  readonly table: SpriteTable;               // every sprite of every cast, anchorMode 'fold'
  private readonly clock: TimelinePool;      // one slot per live cast
  private readonly trails: TypedRing[] = []; // lead shard tip history per slot
  private readonly passes = new FramePasses();
  constructor(o: SwordQiBurstOptions) {
    // … build table, rings and clock once, at fixed capacity (Z9) …
    this.passes.add(() => this.clock.advance()).add(() => this.drawShards()).add(() => this.drawDust())
      .add(() => this.drawTrail()).add(() => this.table.flush()).add(() => this.recycle());
  }
  cast(): number { /* clock.input → spawn(); origin from this.input; returns slot or -1 */ }
  advance(): void { this.passes.run(); }
  private drawShards(): void {
    /* zero-gc:begin SwordQiBurst.drawShards */
    // integer loops over clock.live; writes table.rows and table.frame; ring.input[...] = …; ring.commit();
    /* zero-gc:end */
  }
}
```

Frame order: clock → draw passes (write tables only) → `table.flush()` → recycle ended slots (hide rows, `release`).
The sample's gate scenario is `runtime/test/zero-gc-scenarios/sword-qi.ts`.

A new skill is done when: its per-frame code is inside lint regions, it has a gate scenario (below), the gate passes at
1/3/8 casts, and the device run (section 8) has been recorded.

### Adding a gate scenario

A scenario is a file in `runtime/test/zero-gc-scenarios/` that default-exports a `GateScenario` (`types.ts`):
`name`, `files` (the skill's runtime sources, which are what the gate measures), `setup(host, casts, flags)` building N
concurrent casts from the staged atlas (`atlas.ts` helpers), `step(frames)`, and `teardown()`. The gate finds it by
name. Keep the scenario's own driver allocation-free too; the gate reports it under "not gated".

## 6. Migrating an existing skill

The helper supports incremental migration: `adopt` lets a table drive sprites the skill already owns, so one group of
sprites moves at a time.

1. Mark the per-frame functions with lint regions and run `npm run lint:zero-gc`.
2. Move one group of sprites to a `SpriteTable` (`adopt` keeps their anchors and parents). Draw code writes rows; the
   group's flush becomes `table.flush()` in the pass list.
3. Replace remaining doubles across calls (Z7): write helper calls out, precompute per-sprite constants.
4. Prove the picture did not change: `node runtime/test/scene-diff.mjs BASE_CHECKOUT a.json`, the same on the branch,
   then `--compare a.json b.json` (every visible sprite's label, position, scale, rotation, alpha and cell, per frame,
   Climax and Van Kiem on eight headings, two cycles each).
5. Run the gate for the skill.

Done on this branch, all with an identical scene (17,376 frames, 0 differ, against 03c2a46):

| Skill part | Change |
| --- | --- |
| `ClimaxPlayback` cell pool | `SpriteTable` (created sprites, `hide: 'visible'` as before); one row write site per frame |
| Van Kiem polish path | `flushPolish` → `SpriteTable` adopting the polish sprites; `polishT` is the table's rows |
| Van Kiem flying swords | `flushSwords` → `SpriteTable` adopting the blades; `drawSwords` writes rows (lint region) |
| Van Kiem impact | fissures, underfoot pulses, weld glints, tip contact → `SpriteTable`; `put()`/`show()`/`hash()`/`smoothUnit()` calls written out (lint region) |

## 7. The allocation gate

```
npm run gate:zero-gc -- [SCENARIO …] [--casts 1,3,8] [--warmup 30000] [--frames 7200] [--flags polish]
                        [--runs 1] [--budget 0.5] [--json REPORT.json] [--verbose] [--no-prime] [--browser | --chromium-like]
```

Method, per scenario:

1. Bundle the scenario with the real runtime sources and Pixi (esbuild), recording each module's line range.
2. **Priming:** one full setup → warmup → teardown at the largest cast count, under the profiler, not measured. This puts
   the measured runs in a second session, as a game is after the first cast, and absorbs the inspector's first session and
   one-time deoptimisations. `--no-prime` measures a first session.
3. For each cast count: setup, `warmup` unmeasured frames, then `frames` frames under V8's sampling heap profiler
   (32 B interval, objects already collected by minor and major GC included). Frames are stepped in chunks of 60 from one
   driver: a single `step(7200)` call is optimized on-stack inside the window, and V8 installs that code at the next
   interrupt check, where the profiler charges its allocations to whichever JS frame runs, often a skill function.
4. Sum sampled bytes whose allocating frame is a line of the scenario's `files` or of `zero-gc.ts`. Gate: sum / frames
   < 0.5. Everything else (Pixi internals, the driver, V8) is reported per site under "not gated", never hidden.
5. Positive control: `zeroGcControl` must then be seen and attributed (≥ 32 KiB), or the row fails. An empty profile
   proves nothing.

Hosts: **Node** (default, CI): Node V8 + real Pixi 8.23.0, no renderer, `--single-threaded` (deterministic profile). It
measures the skill's JavaScript, not Pixi's render path. **`--browser`**: headless Chromium via Playwright with WebGL
(SwiftShader) and `renderer.render` every frame. The browser host is written but was not run in this environment
(Playwright's browser download is blocked here); run it on Devin's machine or in CI before relying on it.
**`--chromium-like`** (CI): the Node host as Chromium runs it. The background compiler stays on (no `--single-threaded`)
and the stage is a Pixi render group whose CPU half of `RenderGroupSystem` runs every frame (onRender hooks,
`updateRenderGroupTransforms`, the `didChange` / `didViewUpdate` resets; no GPU). Without a renderer Pixi never resets
`didChange`, so setters never take their render-group branch and TurboFan inlines differently: that is why the default
Node host saw 0 where Chromium saw 34-35 B/frame. Rows are nondeterministic, so run it with `--runs 3` or more. It is
still not Chromium: `--browser` stays the reference.

Limits: attribution counts allocations in the skill's own frames. Allocations Pixi makes because of a skill's writes
appear under "not gated". Sampling at 32 B can miss single allocations smaller than the interval; across 7,200 frames a
steady per-frame allocation cannot hide.

## 8. Device gate: iPhone 13 mini (A15) Safari

Not run. Safari exposes no sampling heap profiler, so the device gate measures GC, not attribution:

1. Build the showcase with the skill, serve it to the device, open Web Inspector (Timelines: JavaScript Allocations and
   Memory) from a Mac.
2. Warm up 30 s, then record 120 s (7,200 frames) at 1, 3 and 8 casts.
3. Pass: no garbage-collection events attributable to the run in the window and a flat JS heap (≤ 0.5 B/frame × 7,200
   frames ≈ 3.5 KB growth over the window). Record device, iOS and WebKit version, workload and method with the result.

## 9. Measurements (V8, not A15)

Node 22.23.5 (V8 12.4), Pixi 8.23.0, no renderer, warmup 30,000 frames, window 7,200 frames, 32 B sampling; bytes from
the skill's files per frame at 1 / 3 / 8 casts. "Primed" is the CI gate (second session).

| Scenario | main (aaa7b68) | 105j5i (03c2a46) | this branch |
| --- | --- | --- | --- |
| Climax, primed | 10.7 / 31.6 / 82.4 | 0 / 0 / 0 | 0 / 0 / 0 |
| Van Kiem, primed | 135.6 / 403.6 / 1079.7 | **144.5 / 435.9 / 1160.0** | 0 / 0 / 0 |
| Van Kiem polish, primed | 204.2 / 615.0 / 1633.0 | 6.0 / 18.4 / 49.3 | 0 / 0 / 0 |
| Kiếm Khí Bộc Phát, primed | n/a | n/a | 0 / 0 / 0 |
| Climax, first session | 16.5 / 31.6 / 83.6 | 0.57 / 0 / 0 | 0.56 / 0 / 0 |
| Van Kiem, first session | 72.6 / 405.8 / 1080.0 | 0 / 0.84 / 0 | 0 / 0.89 / 0 |
| Van Kiem polish, first session | 117.6 / 857.1 / 2272.2 | 0 / 3.84 / 0 | 0 / 3.91 / 0 |

First-session residues on this branch (0.56-3.91) are about 4 KB per window that does not grow with the window (28,800
frames: same bytes): one-time tier-up and deoptimisation during the first configuration, the same on 03c2a46.

Node 24.22.3 (V8 13.6), primed, this branch: Climax 0 / 0.39 / 0.84, Van Kiem 0.53 / 0 / 0.40, polish 0.53 / 0.59 / 0.43.
Over 28,800 frames: Climax 0.46 / 0 / 0, Van Kiem 0.31 / 0 / 0. The bytes come from deoptimisations ("dependent field
type changed", "insufficient type feedback") in `flush`, `pushHead` and `advance`, a few KB per window. Node 24 is
advisory until CI moves to it; the open item is below.

Before/after methods are the same gate on each tree (scenarios and gate copied onto the older trees). Figures from the
earlier Van Kiem audit harness are not comparable (different warm-up and attribution).

**Render group and concurrent compiler (Dec 11, after Devin's Chromium run).** Devin's Chromium bench measured Van Kiem
polish at 34-35 B/frame on 105j5i and jn0vmx, and 5.11-7.18 B/frame at 1 cast on run 1, in `drawSheetFour` and
`advance`/`update`, where the Node host above measured 0. Method: Node 22.23.5 and 24, Pixi 8.23.0, the render-group
emulation of `--chromium-like`, background compiler on, 30,000 warm-up frames, 7,200 measured frames stepped in 60-frame
chunks, 6 runs per row, Van Kiem default and polish (the bench's own setup, orbit under the actors), 1/3/8 casts.

| Tree | Rows at or above 0.5 B/frame | Worst row |
| --- | --- | --- |
| jn0vmx 6f9e226 | 15 of 72 | 482.1 B/frame (Node 24, 8 casts, `drawSheetFour`) |
| this fix | 0 of 72 | 0.22 B/frame |

The gate itself, `--chromium-like`, 3 runs: jn0vmx Van Kiem at 3 casts failed 4 of 4 runs at 34.1-34.8 B/frame
(`drawSheetFour`), the Chromium figure; the fix passes 18 of 18 rows (default and polish, 1/3/8 casts) at 0 B/frame.
`scene-diff.mjs` against jn0vmx: 17,376 frames compared, 0 differ. Still V8 on Node: the Chromium run on Devin's machine
is the reference, and the A15 run is separate (section 8).

## 10. Open items

1. **Device gate (A15 Safari):** not run. Needed before any skill is called zero-GC on the A15.
2. **Chromium host:** run `npm run gate:zero-gc -- --browser` on a machine with Playwright's Chromium.
3. **Node 24 residue:** up to 0.84 B/frame from one-time deoptimisations; decide whether the gate window grows or the
   remaining field-type transitions are pre-warmed at construction.
4. **Rest of Van Kiem:** `drawSigils`, `drawMotes`, `drawSheetFour`, `drawEmbers` still call setters with doubles; they
   measured 0 on this branch, which section 2 shows is not a guarantee. Move them to tables next.
5. **Pixi 7:** `SpriteTable` falls back to setters there; no gate scenario runs on Pixi 7.
