# Engine architecture: core library, VRAM manager, telemetry

Read this before you touch `runtime/src/core/`, `runtime/src/skill-factory/residency.ts`, anything that decodes GPU
textures, the zero-GC gate (`runtime/test/zero-gc-gate.mjs`) or the telemetry runner (`runtime/test/telemetry.mjs`).
Gate thresholds and the verdict format are in [gates.md](gates.md); per-frame coding patterns in
[../zero-gc-pixi-helper.md](../zero-gc-pixi-helper.md); the skill factory in [skill-factory.md](skill-factory.md). What a skill pack must deliver for the VRAM manager:
[asset-handoff-spec.md](asset-handoff-spec.md); who does what: [agent-orchestration.md](agent-orchestration.md).

Status (2026-12-11): every number in this page was measured in Node V8 12.4 (Node 22) with Pixi 8.23.0 on a Linux CI-class
machine. Nothing here has run in headless Chromium or on the iPhone 13 mini (A15) yet: Chromium could not be downloaded
where this was built. Section 6 says what to run and section 7 what the A15 run must check.

## 1. Layout

The engine core is skill-agnostic: it knows resources, slots, frames and budgets, never a skill, a pack or an atlas format.
Skills, hosts and the skill factory build on it.

| Module | Holds |
| --- | --- |
| `runtime/src/core/budget.ts` | Studio numbers in one place: `ZERO_GC_BUDGET_BYTES_PER_FRAME` 0.5, `VRAM_BUDGET_BYTES` 45,000,000, `GPU_FRAMES_IN_FLIGHT` 3, `ALPHA_EPSILON`, `rgba8Bytes(w, h, mipmaps)` |
| `runtime/src/core/pools.ts` | `TypedRing`, `IndexPool`, `TimelinePool` (moved from `zero-gc.ts`), `IntQueue` (fixed FIFO of integers), `FixedPool<T>` (objects built once, handed out by slot) |
| `runtime/src/core/sprite-table.ts` | `SpriteTable` and its `COL_*` columns, `hasPixiFields` (moved from `zero-gc.ts`, unchanged) |
| `runtime/src/core/frame.ts` | `FramePasses` (moved) and `FrameLoop`: the engine's per-frame entry, phases update, flush, after-render |
| `runtime/src/core/vram-manager.ts` | `VramManager`: one ledger of decoded GPU memory for the whole engine (section 2) |
| `runtime/src/core/index.ts` | Barrel; `runtime/src/index.ts` re-exports it |

`runtime/src/zero-gc.ts` (ZeroGCPixiHelper) now re-exports the core modules and keeps only the gate's positive control
(`zeroGcControl`). Existing imports from `zero-gc.ts` keep working; new code imports from `runtime/src/core/` or the
package root.

`runtime/src/skill-factory/recipe.ts` reads its limit from `VRAM_BUDGET_BYTES`, so the factory, the residency and the VRAM
manager cannot drift apart.

## 2. VramManager

One instance per renderer. Everything that decodes textures registers its resources there: skills (through the residency,
section 3), atlas pages, UI pages. Each resource has one to four quality tiers (decoded bytes per tier, tier 0 best).
Sizes come from the image headers before decoding (`imageHeaderSize` in `skill-factory/vfxb.ts`); a page larger than
declared breaks the count.

Rules, in the order they apply (the code's header says the same):

1. **Admission before decode.** A resource's bytes are committed when its load starts, and a load starts only if
   committed + bytes stays strictly below the budget. Loads in flight at the same moment can never overshoot together.
2. **Room comes from idle resources only.** To admit a request the manager evicts resident resources that are unpinned
   and unused for `minIdleFrames` (default 30), lowest priority first, then least recently used. It never evicts a
   pinned resource, one still loading, or one of higher priority than the requester.
3. **Two-phase release.** Evicting calls the owner's `detach` now (it stops drawing: sprites swap to an empty texture,
   runtimes are destroyed). `destroy` (unbind and delete the GPU texture) runs `releaseFrames` frames later (default 3,
   `GPU_FRAMES_IN_FLIGHT`), counted in `frame()` calls. The bytes stay committed until then, so the ledger never
   reports memory free while a submitted frame may still sample it. Three frames is an assumption for WebKit on the A15,
   to be checked on the device (section 7).
4. **Concurrency.** Requests that do not fit wait in one queue, served by priority, then arrival order. A smaller request
   behind a blocked one may pass it (backfill) until the blocked one has waited `starveFrames` (default 60); from then
   nothing behind it is admitted and evictions accumulate room for it. No request starves and none overshoots.
5. **Degrade.** Policy `'degrade'` takes the best tier that fits now; `'queue'` (default) waits for the tier asked for
   and accepts a lower one after `degradeAfterFrames`; `'refuse'` never waits and answers `VRQ_BUSY` (show the skill as
   not ready, like a cooldown).
6. **Never.** A request whose smallest tier cannot fit even with everything else evicted (next to external
   reservations) answers `VRQ_NEVER` and counts in `counters[VC_NEVER]`.

Per frame, `frame()` runs in the after-render phase. It reads pins, stamps integers in typed arrays and serves the queue.
It allocates only when an event happens (a load starts, a delayed destroy runs): load-time work, outside the zero-GC
budget by design and said to be so.

API in short (`runtime/src/core/vram-manager.ts`):

| Call | Effect |
| --- | --- |
| `new VramManager({ budgetBytes, capacity, releaseFrames, minIdleFrames, starveFrames })` | Defaults: 45,000,000 B, 64, 3, 30, 60 |
| `register(spec)` | `{ name, tiers, priority, onFull, degradeAfterFrames, load, detach, destroy, onReady, onError }`, returns the index |
| `request(i, tier)` | `VRQ_RESIDENT`, `VRQ_LOADING`, `VRQ_WAITING`, `VRQ_BUSY` or `VRQ_NEVER` |
| `want(i)` / `cancel(i)` | Queue without an immediate answer / leave the queue |
| `pins[i]`, `pin(i)`, `unpin(i)`, `use(i)` | Pinned: never evicted. `use` stamps the LRU clock. Writers may set `pins[i]` each frame (live casts) |
| `evict(i)` | Explicit eviction of an idle resource (same two-phase release) |
| `reserve(name, bytes)` / `unreserve(name)` | Memory the manager does not load but must count (render targets, a font atlas); released with the same delay |
| `frame()` | Once per frame after the renderer submitted |
| `ledger`, `counters`, `committedBytes`, `peakBytes`, `freeBytes`, `waitingRequests` | Telemetry, all integers |

Error codes: VRM-100 bad option, VRM-101 bad resource spec, VRM-102 name taken, VRM-103 a tier can never fit the budget,
VRM-104 capacity full, VRM-105 bad or impossible reservation, VRM-109 manager destroyed, VRM-199 ledger reached the budget
(a bug; the tests and fuzz runs never reached it).

## 3. Skill residency on the manager

`VramResidency` (`runtime/src/skill-factory/residency.ts`) is now an adapter: each skill is a resource `skill:<id>` with one
tier (its decoded bytes) and policy `'queue'`. Live casts pin it (`pins = live > 0`), a load runs the skill's loader and
then spawns its runtime, an eviction destroys the runtime at once (detach) and unloads its textures three frames later
(destroy). Pass `manager` in the options to share the engine's manager with atlas and UI pages; without it the residency
owns a private one with the same budget. Its error codes (SKF-120 to SKF-124) and its `request()` / `frame()` contract
are unchanged, so `XianxiaSkillHost.loadResident` works as before.

## 4. Zero-GC core standards

On top of the checklist in [gates.md](gates.md), Gate 1, and the patterns in
[../zero-gc-pixi-helper.md](../zero-gc-pixi-helper.md):

- **No computed double crosses a call boundary in a hot path.** A double passed to a function V8 does not inline is
  boxed as a heap number, once per call. Write it into a `Float64Array` the callee reads (`FrameLoop.clock`,
  `TimelinePool.dt`, `CueSink.triggerFrom(id, times, k)`). Integers that fit a small integer (Smi) are free; doubles are
  not, even `origin + at / 1000`.
- **No closure, spread, array literal, `{ ... }`, template string or `bind` inside a frame.** Build passes once
  (`FramePasses`, `FrameLoop.add`), keep state in typed arrays.
- **Fixed capacity.** Pools never grow in a frame: `IndexPool.acquire()`, `FixedPool.acquire()` and `IntQueue.push()`
  return -1 or false when full, and the caller decides.
- **Gate at the cast count that boxes, not only the one that primes.** The gate primes at the largest cast count. A path
  that boxes only with fewer casts can hide there (finding 1 below), so CI also runs `--casts 1,3`.
- **Core modules are gated with every scenario.** The gate attributes allocation in `runtime/src/core/*.ts` to the
  scenario that ran it, and `engine-core` drives `FrameLoop`, `TimelinePool`, `IntQueue`, `FixedPool` and a 12-resource
  `VramManager` under pressure (8 resident pinned pages and a waiting 22 MB request every frame).

Boxing sweep findings (measured in Node V8 unless said):

1. **Fixed: cue time in `XianxiaSkillHost.frame`.** `sink.trigger(sound[i], origin + at / 1000)` boxed the time once per
   cue: 0.72 and 2.32 B/frame at 1 and 3 casts when the gate primes at 3 casts (`npm run gate:zero-gc -- xianxia-host
   --casts 1,3`; already on `claude/project-thread-ji8v1m`), hidden by the default 1,3,8 priming. Proof of cause: the
   same run with the time replaced by a constant gave 0 B/frame. The sink API is now
   `CueSink.triggerFrom(soundId, times, k)` and `SfxVoices.triggerFrom`; the host writes the time into a `Float64Array`.
   After: 0 B/frame for `xianxia-host` and `xianxia-host-residency` at 1 and 3 casts. Web Audio's `setValueAtTime` still
   receives the time as a number, so one heap number per cue remains, at event rate (a cue is a hit), not per frame.
2. **Open: `van-kiem` 3 casts.** 0.18 B/frame (1,328 B over 7,200 frames) in `advance` when the gate primes at 3 casts,
   the same on the base branch. Under the gate; not proven to be boxing.
3. **Open: `VfxPlayer` in `runtime/src/index.ts`.** Devin's Chromium runs measured 0.022 to 0.293 B/frame residue there.
   Not changed in this branch: a change needs a Chromium run to prove, and no Chromium was available.

## 5. FrameLoop

`FrameLoop` is the one per-frame entry point. Write the elapsed time into `clock[CLOCK_DT_MS]` (or `attach(app.ticker)`,
which does it for Pixi 7 and 8 tickers), then `runFrame()` runs the update and flush passes and `runAfterRender()` the
after-render ones (`VramManager.frame`, telemetry). The elapsed time is clamped to `maxDtMs` (100 ms) after a tab comes
back. `frame[0]` is the shared integer frame counter.

## 6. Telemetry runner

`runtime/test/telemetry.mjs` writes one JSON report (`schema: "lenhon-telemetry/1"`) for every scenario of
`runtime/test/zero-gc-scenarios`, the same scenarios the zero-GC gate runs.

```
npm run telemetry -- [SCENARIO ...] [--browser | --chromium-like] [--casts 1,3,8] [--warmup 30000] [--frames 3600]
                     [--runs 1] [--flags polish] [--out test-artifacts/telemetry.json] [--gate]
```

Per scenario, cast count and run, after setup and `warmup` unmeasured frames (and one priming pass over the largest cast
count first):

1. **Allocation window**, driven exactly like the gate: V8's sampling heap profiler, attributed by module.
   `alloc.gatedPerFrame` counts the scenario's files, `runtime/src/zero-gc.ts` and `runtime/src/core/*.ts`.
2. **Control**: `zeroGcControl` must appear in the profile (`alloc.controlOk`), or the row fails.
3. **Timing window**, one frame per call: `frameTimeMs` (mean, p50, p95, p99, max, frames over 16.7 and 33.3 ms),
   `heap` (used before and after, delta per frame, the timer loop's own delta, and retained bytes after a forced full
   GC), `gc` (events, minor, major, total and longest pause; Node `PerformanceObserver`, Chromium trace events
   `MinorGC` / `MajorGC`).
4. `stats`: the scenario's own counters (the VRAM ledger: committed, peak, loads, evictions, waiting).

`--gate` exits 1 when a row's gated allocation is not below 0.5 B/frame, its control is missing, or a VRAM peak in its
stats is not below 45,000,000 B. Frame time and heap figures are reported, never gated: they depend on the machine.
`heap.netDeltaPerFrame` subtracts the timer loop's own allocation; it is an estimate and can come out negative. Heap
figures are coarse: in Node they move with V8's allocation pages and the whole process, so equal values across
scenarios (16.7 B/frame in the run below) say nothing about one skill. For attribution read `alloc`.

Hosts: Node V8 (default, `--single-threaded`, like the gate), `--chromium-like` (background compiler on, Pixi's render
group CPU pass), `--browser` (headless Chromium through Playwright, WebGL on SwiftShader, CDP heap usage and tracing).
The `--browser` path is written but has not run yet. To run it:

```
npx playwright install chromium
npm run telemetry -- --browser --gate --out test-artifacts/telemetry-chromium.json
npm run gate:zero-gc -- --browser --verbose
```

CI (`.github/workflows/ci.yml`) runs `npm run check:core`, the gate at `--casts 1,3`, telemetry on Node and
`--chromium-like` with `--gate`, and telemetry `--browser` after Playwright is installed; reports go to the
`test-artifacts/` upload.

Measured on this branch (Node V8 12.4, Pixi 8.23.0, Linux x64, 2026-12-11):

- Zero-GC gate, all 11 scenarios at casts 1, 3, 8 (default priming): 0 B/frame in every row. Again at casts 1, 3:
  0 B/frame except `van-kiem` 3 casts at 0.18 B/frame (finding 2). `--chromium-like --runs 3` for `engine-core`, `xianxia-host` and
  `xianxia-host-residency`: 27 of 27 rows 0 B/frame.
- `engine-core` VRAM peak 24,000,000 B (8 pages of 3 MB) with a 22 MB request waiting every frame: no load and no
  eviction in the measured window, as designed (its pages stay pinned).
- Telemetry, Node host, casts 1, 3, 8, 30,000 warm-up frames, 3,600-frame windows: 33 of 33 rows PASS, gated 0 B/frame,
  control seen in every row, whole process 4.5 to 4.8 B/frame (Pixi and the harness, outside the gate), 0 GC events in
  every timing window, frame step p99 at most 0.11 ms (no rendering in this host: CPU of the skill code only).
  `xianxia-host-residency` VRAM peak 33,554,432 B. Same run with `--chromium-like`: 33 of 33 rows PASS, gated 0 B/frame,
  0 GC events, frame step p99 at most 0.21 ms. CI writes `test-artifacts/telemetry-node.json` and
  `telemetry-chromium-like.json`; frame times there are the CI machine's.

## 7. What the A15 run must check

None of this replaces the device gate ([gates.md](gates.md), Gate 2). On iPhone 13 mini, Safari, with Web Inspector:

1. Memory timeline during a chain of concurrent casts that forces evictions: peak decoded texture memory stays below
   45,000,000 B, and memory drops within about three frames of each `destroy`. If WebKit frees later, raise
   `releaseFrames` (one number, `GPU_FRAMES_IN_FLIGHT`) and record the measured delay in [gates.md](gates.md).
2. No texture sampled after `destroy` (no black or garbage frame on eviction).
3. JavaScriptCore allocation: Safari has no sampling heap profiler, so compare GC activity in the timeline with casts on
   and off. A JSC number goes in the bench folder labelled with device, iOS and WebKit version, workload and method.

## 8. Tests

- `npm run check:core`: `runtime/test/core.test.mjs` (admission, two-phase release, eviction order, pins, priority and
  FIFO queue, backfill and starvation, 8 concurrent 12 MB requests under 45,000,000 B, degrade, refuse, never,
  reservations, failed loads, destroy, a 5-seed fuzz with a model of frames in flight that checks the physical peak, a
  control proving `releaseFrames` 0 and 2 are caught) and `runtime/test/telemetry.test.mjs` (report shape).
- `npm run check:skill-factory`: the residency's chain-cast simulation, now on the manager.
- `npm run gate:zero-gc` and `npm run lint:zero-gc`: core modules are gated and linted with the scenarios.

## 9. Branch and merge order

Branch `claude/project-thread-472csf` builds on `claude/project-thread-ji8v1m`. Merge order:
`claude/project-thread-105j5i` → `claude/project-thread-jn0vmx` → `claude/docs-architecture-index` →
`claude/project-thread-ji8v1m` → `claude/project-thread-472csf`.
