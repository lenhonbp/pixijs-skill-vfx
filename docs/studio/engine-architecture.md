# Engine architecture: core library, VRAM manager, telemetry

Read this before you touch `runtime/src/core/`, `runtime/src/skill-factory/residency.ts`, anything that decodes GPU
textures, the zero-GC gate (`runtime/test/zero-gc-gate.mjs`) or the telemetry runner (`runtime/test/telemetry.mjs`).
Gate thresholds and the verdict format are in [gates.md](gates.md); per-frame coding patterns in
[../zero-gc-pixi-helper.md](../zero-gc-pixi-helper.md); the skill factory in [skill-factory.md](skill-factory.md). What a skill pack must deliver for the VRAM manager:
[asset-handoff-spec.md](asset-handoff-spec.md); who does what: [agent-orchestration.md](agent-orchestration.md).

Status (2026-12-11): every number in this page was measured in Node V8 12.4 (Node 22) with Pixi 8.23.0 on a Linux CI-class
machine, with a simulated GPU where frames in flight matter. `--chromium-like` is still Node, with V8's background
compiler on and Pixi's render group emulated; it is not Chromium. Nothing here has run in headless Chromium or on the
iPhone 13 mini (A15) yet: Chromium could not be downloaded where this was built. Section 6 says what to run and section 7
what the A15 run must check.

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
7. **Pressure.** After serving the queue, `frame()` rates the manager in `pressure[VP_LEVEL]` (`level`):
   `PRESSURE_NORMAL`; `PRESSURE_HIGH` when committed plus reserved bytes reach `highWaterBytes` (default 80 % of the
   budget, 36,000,000 B) or a request waits; `PRESSURE_CRITICAL` when a waiting request has found no room for
   `criticalAfterFrames` frames in a row (default 15, `pressure[VP_STALL_FRAMES]` counts them) and nothing could make room:
   every candidate is pinned, loading or of higher priority. A candidate that is only not idle long enough yet does not
   count (it will be evictable), so a busy but healthy combo stays HIGH. At CRITICAL, (a) a waiting request takes the best
   lower tier that fits, whatever its policy except `'refuse'`; (b) a new request of priority at or below `shedPriority`
   (default 128, -1 never sheds) that does not fit answers `VRQ_BUSY` at once instead of queueing (`counters[VC_SHED]`):
   the caller shows the skill as not ready, as for a cooldown; a request already waiting keeps its place; (c) owners read
   the level and shed procedural detail (section 3). `counters[VC_CRITICAL_FRAMES]` counts frames spent at CRITICAL. This
   is the fallback instead of an out-of-memory kill: nothing is ever admitted past the budget, so under pressure the
   choice is a lower tier, a refused cast or fewer particles, never a larger committed total.
8. **Deferred loads.** A resource registered with `deferred: true` does not return a promise from `load`: its owner
   calls `finishLoad(i, gen)` or `failLoad(i, error, gen)` when the decode ends (`gen` from `generation(i)` at load
   time; a stale generation is ignored). No promise and no closure per load, so the stress gate can load and evict every
   frame inside the measured window.

Per frame, `frame()` runs in the after-render phase. It reads pins, stamps integers in typed arrays and serves the queue.
Eviction, the release countdown, the queue's priority order, admission, the pressure rating, shedding and deferred loads
allocate nothing (gate scenario `vram-stress`, section 6). A load or a destroy allocates what the owner's `load` and
`destroy` callbacks allocate (decode, texture upload): load-time work, outside the zero-GC budget by design. A promise
load also allocates its `then` callbacks. `verify()` audits the ledger without allocating: it recounts committed and
releasing bytes, waiting requests and states, and returns `VRV_OK` or the first broken invariant (`VRV_COMMITTED`,
`VRV_RELEASING`, `VRV_WAITING`, `VRV_BUDGET`, `VRV_BYTES`, `VRV_STATE`). The stress suite calls it every frame, also
from inside load callbacks.

API in short (`runtime/src/core/vram-manager.ts`):

| Call | Effect |
| --- | --- |
| `new VramManager({ budgetBytes, capacity, releaseFrames, minIdleFrames, starveFrames, highWaterBytes, criticalAfterFrames, shedPriority })` | Defaults: 45,000,000 B, 64, 3, 30, 60, 80 % of the budget, 15, 128 |
| `register(spec)` | `{ name, tiers, priority, onFull, degradeAfterFrames, deferred, load, detach, destroy, onReady, onError }`, returns the index |
| `request(i, tier)` | `VRQ_RESIDENT`, `VRQ_LOADING`, `VRQ_WAITING`, `VRQ_BUSY` or `VRQ_NEVER` |
| `want(i)` / `cancel(i)` | Queue without an immediate answer / leave the queue |
| `pins[i]`, `pin(i)`, `unpin(i)`, `use(i)` | Pinned: never evicted. `use` stamps the LRU clock. Writers may set `pins[i]` each frame (live casts) |
| `evict(i)` | Explicit eviction of an idle resource (same two-phase release) |
| `reserve(name, bytes)` / `unreserve(name)` | Memory the manager does not load but must count (render targets, a font atlas); released with the same delay |
| `frame()` | Once per frame after the renderer submitted |
| `finishLoad(i, gen)` / `failLoad(i, error, gen)` / `generation(i)` | End of a deferred load (rule 8) |
| `level`, `pressure` | Pressure level and stall frames (rule 7) |
| `verify()` | Ledger audit, `VRV_OK` or the broken invariant; allocates nothing |
| `ledger`, `counters`, `committedBytes`, `peakBytes`, `freeBytes`, `waitingRequests` | Telemetry, all integers |

Error codes: VRM-100 bad option, VRM-101 bad resource spec, VRM-102 name taken, VRM-103 a tier can never fit the budget,
VRM-104 capacity full, VRM-105 bad or impossible reservation, VRM-109 manager destroyed, VRM-199 ledger reached the budget
(a bug; the tests and fuzz runs never reached it).

## 3. Skill residency on the manager

`VramResidency` (`runtime/src/skill-factory/residency.ts`) is now an adapter: each skill is a resource `skill:<id>` with one
tier (its decoded bytes) and policy `'queue'`. Live casts pin it (`pins = live > 0`), a load runs the skill's loader and
then spawns its runtime, an eviction destroys the runtime at once (detach) and unloads its textures three frames later
(destroy). Pass `manager` in the options to share the engine's manager with atlas and UI pages; without it the residency
owns a private one with the same budget. Its `frame()` contract is unchanged, so `XianxiaSkillHost.loadResident` works as before. Additions for rule 7:

- **Tiers hook.** Option `tiers: (skill) => readonly number[]` registers a skill with lower tiers (decoded bytes per
  tier, the first one must be its full `decodedBytes`, else SKF-125). `loader.load(skill, tier)` and
  `loader.unload(skill, textures, tier)` receive the tier. No pack ships a lower tier yet: Art has to bake half-resolution
  sheets ([asset-handoff-spec.md](asset-handoff-spec.md), section 3.4). Without the hook a skill has one tier and degrade
  can only shed casts and particles.
- **Busy.** `request()` can answer `REQ_BUSY` (= `VRQ_BUSY`) when the manager sheds at CRITICAL: show the skill as not
  ready. Options `onFull` and `degradeAfterFrames` pass through to the manager.
- **Detail.** When the level changes, the residency calls `setDetail(level)` on every live runtime and on each runtime it
  spawns. A factory `SkillRuntime` draws every second particle at CRITICAL (`SkillState.particleShift` 1; measured:
  Băng Phong Tuyết Vực peaks at 20 particle sprites in full detail, 10 at CRITICAL) and all of them again below it. This
  eases fill rate and CPU; it frees no decoded bytes, because the sheets stay resident.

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
4. **Fixed: closure context in `VramManager.startLoad`.** The promise path's `then` callbacks captured `i` and the
   generation, and V8 allocates that closure's context when the function is entered, on every load, also a deferred one
   that never makes a promise: 1.35 and 1.03 B/frame in `vram-stress` at 1 and 3 casts (`--chromium-like`, before the
   fix). The wiring moved to a separate method (`watch`) that only the promise path calls. After: 0 B/frame.
5. **Fixed (registry, not GC): waiting flag during a load callback.** A request admitted from the queue started its load
   before leaving the queue, so a `load` callback that read the ledger (or called `verify()`) saw a resource marked both
   waiting and loading. The re-entrancy fuzz caught it; admission now leaves the queue first.
6. **Open: `TimelinePool.advance` under `--chromium-like` telemetry.** One full telemetry run of four measured 22.9 B/frame
   (82,520 B over 3,600 frames) in `advance` for `engine-core` at 1 cast; the next run of the same 36 rows, 4 more
   `engine-core` telemetry runs and 12 gate runs (`--chromium-like --runs 6 --casts 1,3`) measured 0. `advance` reads a
   double per live slot; when it runs unoptimized in the window, each sum is a heap number. Same function as finding 2.
   Not caused by this branch's code (it does not touch `pools.ts`), not proven either way, and it can fail the CI
   telemetry step at random. The failing report is kept as
   [telemetry-chromium-like-flake.json](../../benchmarks/telemetry/telemetry-chromium-like-flake.json).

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

Measured on `claude/project-thread-p2d7ub` (Node V8 12.4, Pixi 8.23.0, Linux x64, 2026-12-11), reports committed in
[benchmarks/telemetry/](../../benchmarks/telemetry/):

- Zero-GC gate, 12 scenarios (with `vram-stress`), default casts 1, 3, 8: PASS. `vram-stress` 0 B/frame at casts 1, 3, 8,
  Node and `--chromium-like --runs 3` (9 of 9 rows). Gate at `--casts 1,3`: PASS, the only non-zero row `van-kiem` 3 casts
  at 0.184 B/frame (finding 2). `--chromium-like --runs 3 --casts 1,3` for `vram-stress`, `engine-core`, `xianxia-host`
  and `xianxia-host-residency`: 24 of 24 rows 0 B/frame.
- Telemetry `--gate`, casts 1, 3, 8, 30,000 warm-up frames, 3,600-frame windows: Node 36 of 36 rows PASS
  ([telemetry-node.json](../../benchmarks/telemetry/telemetry-node.json)); `--chromium-like` 36 of 36 rows PASS
  ([telemetry-chromium-like.json](../../benchmarks/telemetry/telemetry-chromium-like.json)) on the second full run, the
  first failed one row (finding 6). Every row gated 0 B/frame and 0 GC events in the timing window.
- `vram-stress` rows (counters include warm-up, 37,200 frames in all): 1 cast: 1,166 loads, 1,164 evictions, 234 lower
  tiers, 609 shed casts, 13,335 frames at CRITICAL; 3 casts: 757 loads, 754 evictions, 225 lower tiers, 3,491 shed,
  26,401 at CRITICAL; 8 casts: 598 loads, 596 evictions, 185 lower tiers, 5,585 shed, 29,493 at CRITICAL. Peak
  44,000,000 B in all three, under 45,000,000 B. Whole process 4.2 to 4.7 B/frame: the harness's `drive` loop, outside the
  gate.
- `xianxia-host-residency` sits at CRITICAL for the whole window (two pinned skills, a third waiting): particles at half
  detail, still 0 B/frame, VRAM peak 33,554,432 B.

Earlier figures, branch `claude/project-thread-472csf` (same host):

- Zero-GC gate, all 11 scenarios at casts 1, 3, 8 (default priming): 0 B/frame in every row. Again at casts 1, 3:
  0 B/frame except `van-kiem` 3 casts at 0.18 B/frame (finding 2). `--chromium-like --runs 3` for `engine-core`, `xianxia-host` and
  `xianxia-host-residency`: 27 of 27 rows 0 B/frame.
- `engine-core` VRAM peak 24,000,000 B (8 pages of 3 MB) with a 22 MB request waiting every frame: no load and no
  eviction in the measured window, as designed (its pages stay pinned). Since rule 7 it reports CRITICAL at 3 and 8
  casts (every page pinned, the request has no room) and HIGH at 1 cast (some page is always unpinned).
- Telemetry, Node host, casts 1, 3, 8, 30,000 warm-up frames, 3,600-frame windows: 33 of 33 rows PASS, gated 0 B/frame,
  control seen in every row, whole process 4.5 to 4.8 B/frame (Pixi and the harness, outside the gate), 0 GC events in
  every timing window, frame step p99 at most 0.11 ms (no rendering in this host: CPU of the skill code only).
  `xianxia-host-residency` VRAM peak 33,554,432 B. Same run with `--chromium-like`: 33 of 33 rows PASS, gated 0 B/frame,
  0 GC events, frame step p99 at most 0.21 ms. CI writes `test-artifacts/telemetry-node.json` and
  `telemetry-chromium-like.json`; frame times there are the CI machine's.

## 6a. Pressure cases measured (stress suite)

`npm run check:vram-stress` (`runtime/test/vram-manager-stress.test.mjs`) drives the manager with a model of the GPU:
a page drawn at frame f may be sampled until f + 3; its memory counts as physical from load start until 3 frames after its
destroy, and the test fails if physical bytes ever exceed what the ledger says is committed. Every frame it also checks
`verify()` and committed < 45,000,000 B, and that no pinned resource is detached or destroyed. Packs: 20,000,000,
22,000,000, 23,500,000, 25,000,000 and 21,000,000 B (standard and climax caps), the 23.5 MB and 21 MB ones with a quarter
tier. A player model casts a focus skill and an alternate (switching every 30 to 120 frames, 0 to 3 attempts a frame; a
cast pins a resident pack 10 to 50 frames). JSON summary: `test-artifacts/vram-manager-stress.json` in CI,
[vram-manager-stress.json](../../benchmarks/telemetry/vram-manager-stress.json) for this run.

| Case | Frames | Peak committed | Loads / evictions | Lower tier / shed | At CRITICAL | Delay detach → destroy |
| --- | --- | --- | --- | --- | --- | --- |
| 3 packs spammed, 6 seeds | 18,000 | 43,500,000 B | 178 / 167 | 23 / 325 | 12,095 | 3 frames, every eviction |
| 4 packs spammed, 6 seeds | 18,000 | 43,500,000 B | 374 / 362 | 150 / 377 | 9,547 | 3 frames |
| 5 packs spammed, 6 seeds | 18,000 | 44,500,000 B | 495 / 485 | 128 / 793 | 9,628 | 3 frames |
| 5 packs, promise loads, 6 decode failures, completion in reverse order | 1,500 | 44,500,000 B | 55 / 48 | 0 / 248 | 1,070 | 3 frames |
| Same-frame race: 50 requests in one frame, then storms | 400 | 44,500,000 B | 44 / 43 | 0 / 0 | 1 | 3 frames |
| Re-entrancy fuzz: callbacks request, cancel, use and evict, 10 seeds | 20,000 | 44,776,547 B (seed 1) | 27 / 19 (seed 1) | 5 / 0 | 3 | 3 frames |

Physical peak equals committed peak in every spam case and stays below it in the fuzz (44,716,390 B): the ledger never
reported memory free while a frame in flight could still sample it. No case reached VRQ_NEVER, no pinned pack was
detached, and in the race test no skill was loaded twice.

Single cases:

- **Safe eviction.** Pack A (25 MB) drawn last at frame 34, idle from then; B (25 MB) requested. A is detached at frame
  37 (`minIdleFrames` reached), destroyed at frame 40, and B's load starts at frame 40, when A's bytes leave the ledger.
  Control: the same run with `releaseFrames` 0 is caught by the GPU model (the page is freed while a frame in flight
  samples it).
- **Pinned never evicted.** A 25 MB pack pinned by long casts and a 22 MB one requested (47 MB together): over 600
  frames no detach, the 22 MB request waits and the manager reports CRITICAL.
- **Degrade to a lower tier.** 20 MB pinned, a 25 MB pack with a 9.5 MB tier waits; at frame 15 (CRITICAL) it loads the
  9.5 MB tier: 29,500,000 B committed.
- **Shed.** At CRITICAL a new priority-128 request that does not fit answers `VRQ_BUSY`; a priority-200 request queues
  as before; a request already waiting keeps its place.
- **Residency detail.** Skills of 20 and 22 MB casting, 21 MB requested, through `VramResidency`: both runtimes get
  `setDetail(2)` when the manager goes CRITICAL (frame 15) and lower detail back once a cast ends, the idle skill is
  evicted and the 21 MB one loads. Runtimes spawned during CRITICAL also get the level (code path, not asserted by a test).

Design consequence found by the race test: a low-priority request never evicts an idle resident of higher priority
(rule 2), so it can wait as long as that resident stays; the manager then goes CRITICAL and degrades or sheds instead.
Give skills of one combo the same priority.

## 7. What the A15 run must check

None of this replaces the device gate ([gates.md](gates.md), Gate 2). On iPhone 13 mini, Safari, with Web Inspector:

1. Memory timeline during a chain of concurrent casts that forces evictions: peak decoded texture memory stays below
   45,000,000 B, and memory drops within about three frames of each `destroy`. If WebKit frees later, raise
   `releaseFrames` (one number, `GPU_FRAMES_IN_FLIGHT`) and record the measured delay in [gates.md](gates.md).
2. No texture sampled after `destroy` (no black or garbage frame on eviction).
3. JavaScriptCore allocation: Safari has no sampling heap profiler, so compare GC activity in the timeline with casts on
   and off. A JSC number goes in the bench folder labelled with device, iOS and WebKit version, workload and method.
4. The pressure path: spam 4 to 5 packs until `level` reads CRITICAL; confirm no jetsam, that shed casts show as not
   ready, and how half particle detail looks. None of this has run outside Node.

## 8. Tests

- `npm run check:core`: `runtime/test/core.test.mjs` (admission, two-phase release, eviction order, pins, priority and
  FIFO queue, backfill and starvation, 8 concurrent 12 MB requests under 45,000,000 B, degrade, refuse, never,
  reservations, failed loads, destroy, a 5-seed fuzz with a model of frames in flight that checks the physical peak, a
  control proving `releaseFrames` 0 and 2 are caught) and `runtime/test/telemetry.test.mjs` (report shape).
- `npm run check:vram-stress`: section 6a, 18 tests, writes the JSON summary (`$VRAM_STRESS_JSON` sets the path).
- `npm run check:skill-factory`: the residency's chain-cast simulation, now on the manager.
- `npm run gate:zero-gc` and `npm run lint:zero-gc`: core modules are gated and linted with the scenarios.

## 9. Branch and merge order

Branch `claude/project-thread-472csf` builds on `claude/project-thread-ji8v1m`; `claude/project-thread-p2d7ub`
(pressure, degrade, stress suite) builds on `claude/project-thread-w2ezg9`. Merge order:
`claude/project-thread-105j5i` → `claude/project-thread-jn0vmx` → `claude/docs-architecture-index` →
`claude/project-thread-ji8v1m` → `claude/project-thread-472csf` → `claude/project-thread-w2ezg9` →
`claude/project-thread-p2d7ub`.
