# Le Nhon Studio: a new skill with ZeroGCPixiHelper and the automated bench

The path from an empty file to a verdict for a new PixiJS 8 skill. The helper's design, API and measurements are in
`docs/zero-gc-pixi-helper.md`; this page is the order of work and what CI does by itself. Runtime owner: the Runtime SWE & Headless CI Runner role.
Roles: names in this page (Devin, Dot, Claude Duet, the `devin` / `dot` owner tokens) are the role holders of
2026-12-11; read them as the roles in [roles.md](roles.md) ([agent-orchestration.md](agent-orchestration.md)).

A skill made only of the factory's module types (particles, ribbon, bolt, ring, flash, baked flipbook) needs no code:
write a recipe and follow [xianxia-preflight.md](xianxia-preflight.md) instead. This page is for a skill that needs its
own runtime code.

## 0. Before code

- A preflight spec exists for the skill (Claude Duet): beats and their ms, baked parts and their sockets, the VRAM figure
  of its pack (`docs/studio/gates.md` Gate 2a), the cast counts it must hold, and its audio cues.
- Its baked parts are packed (Dot) at the studio camera: pitch 35.264° (atan(1/√2)), yaw 45°, eight directions, ground
  squash 1/√3 (`docs/iso-map-contract.md`).

## 1. Start from the integration sample

Copy the structure of `runtime/examples/sword-qi-burst.ts` ("Kiếm Khí Bộc Phát"). It uses every part of the helper:

| Need | Helper (`runtime/src/zero-gc.ts`) |
| --- | --- |
| Clocks for concurrent casts | `TimelinePool(capacity)`: `input` → `spawn()`, `dt[0]` → `advance()`, `ended[]` |
| Every moving sprite | `SpriteTable` (`anchorMode: 'fold'` when cells have different pivots); draw code writes `rows` and `frame`, only `flush()` touches Pixi |
| Trails, ribbons, history | `TypedRing`: write `input`, `commit()`, `offset(i)` |
| Slot bookkeeping | `IndexPool(capacity)`: `acquire()` / `release()` |
| Pass order | `FramePasses`: clock → draw passes → `table.flush()` → recycle |

Rules that shape the class:

- Inputs arrive through typed-array fields (`input`, `dt`), never as number arguments in per-frame calls (Z7).
- Every pool and table has a fixed capacity at construction; a full one returns -1 and the caller decides (Z9).
- Per-frame functions sit inside `/* zero-gc:begin NAME */ … /* zero-gc:end */`.
- The file lives under `runtime/src/` (shipped) or `runtime/examples/` (sample): the lint scans only those two folders.
- Iso constants come from the runtime (`ISO_GROUND_SQUASH`), not retyped.
- Audio, if any: pre-decoded `SfxBufferPool` + `SfxVoices`, scheduled with `triggerAudioTimestampMs` and the 19.44 ms A15
  offset on WebKit only (`docs/studio/gates.md` Gate 2c).

## 2. Add the gate scenario

Create `runtime/test/zero-gc-scenarios/<skill>.ts` that default-exports a `GateScenario` (`types.ts`):

- `name`: the skill id used on the command line.
- `files`: the skill's own runtime sources. These are what the 0.5 B/frame budget counts (the gate adds `zero-gc.ts`).
- `setup(host, casts, flags)`: build `casts` concurrent plays from the staged atlas (`atlas.ts` helpers). Allocation here
  is not gated. Stagger the casts so they do not all end on the same frame.
- `step(frames)`: advance at 60 FPS; a cast that ends restarts in place. The driver itself allocates nothing (pre-build
  positions and headings in a typed array, as `sword-qi.ts` does).
- `teardown()`: destroy everything; the gate calls `setup` again for the next cast count and once more after priming.

No CI edit is needed: the gate runs every file in that folder except `types.ts` and `atlas.ts`.

## 3. Run the checks locally

```sh
npm ci
npm run typecheck                                  # includes runtime/examples and the scenarios
npm run lint:zero-gc                               # hot-region lint, prints every waiver
npm run check:zero-gc                              # helper tests + lint
npm run gate:zero-gc -- <skill> --verbose --json test-artifacts/zero-gc-<skill>.json
npm run gate:zero-gc -- <skill> --browser --verbose  # Chromium host; needs `npx playwright install chromium`
```

Gate defaults: casts 1,3,8; warm-up 30,000 frames; window 7,200 frames; one primed session first; 32 B sampling; positive
control `zeroGcControl` must be seen or the row fails. Do not change `--budget`, shorten `--frames`, or pass `--no-prime`
to get a pass.

If the change touches an existing skill's look, prove it with the scene diff. It plays Climax and Van Kiem today
(`runtime/test/scene-diff-entry.ts`); another skill adds itself there first.

```sh
node runtime/test/scene-diff.mjs BASE_CHECKOUT a.json   # on the base tree
node runtime/test/scene-diff.mjs . b.json               # on the branch
node runtime/test/scene-diff.mjs --compare a.json b.json
```

## 4. What CI does on the pull request

`.github/workflows/ci.yml`, job `verify`, Node 22, Pixi 8.23.0:

1. `npm run check:zero-gc`: helper tests and lint.
2. `npm run gate:zero-gc -- --verbose --json test-artifacts/zero-gc-gate.json`: every scenario, the new one included.
3. `npm run gate:zero-gc -- van-kiem --flags polish …`: the store preview path of Van Kiem.
4. `npm run bench:van-kiem` twice (default and `--polish`) in headless Chromium.
5. The JSON reports are uploaded with the `storefront-screenshots` artifact (14 days).

A red gate step is a failed Gate 1. CI does not run the `--browser` host of `gate:zero-gc` for new skills and does not
run anything on an A15; record those runs by hand (below).

## 5. Device run and evidence

- A15 Safari: `docs/zero-gc-pixi-helper.md` section 8. Record device, iOS and WebKit version, workload, window and method.
- Write the pull request description with the verdict record fields from `docs/studio/gates.md` (Gate 3), linking the CI
  artifact JSON.
- Until the device run is recorded, the skill is "zero-GC in V8 (Node/Chromium)", not "zero-GC on the A15".

## Migrating an existing skill

Follow `docs/zero-gc-pixi-helper.md` section 6: mark regions, move one sprite group at a time to a `SpriteTable` with
`adopt`, write out doubles across calls, prove the scene with `scene-diff.mjs`, then add or update its gate scenario.
