# Le Nhon Studio: the three review gates

Every change to skill code, runtime code or a baked pack goes through three gates, in order. A change that fails a gate
does not reach the next one. The gates apply to all three studio repositories; each section names the commands per
repository. Owner of this document: the Chief Architect & Gatekeeper role. Gate thresholds are set by the Founder & CTO
and change only on the Founder & CTO's word. Roles are defined in [agent-orchestration.md](agent-orchestration.md); who
fills each one today is in [roles.md](roles.md).

| Gate | Question | Evidence | Owner of the evidence |
| --- | --- | --- | --- |
| 1. Static code & Zero-GC | Does the hot path allocate less than 0.5 B/frame, and does the code obey the rules the tools cannot see? | Lint, typecheck, unit tests, allocation gate JSON, review of the diff | Runtime SWE & Headless CI Runner (runtime), Technical Artist & Asset Baker (bake tooling) |
| 2. VRAM & A15 Performance | Does it fit the A15 memory budget and keep its timing on the device? | VRAM report, device run record, audio offset test | Technical Artist & Asset Baker (VRAM of packs), Runtime SWE & Headless CI Runner (device run, audio) |
| 3. Studio Acceptance | Merge, Request Changes or Reject, then the Founder & CTO's acceptance | Verdict record (below) | Chief Architect & Gatekeeper (verdict), Founder & CTO (acceptance) |

## Rules for every number

- Only commands and paths that exist in the repository count as evidence. A number without a command, a host and a window is
  not evidence.
- Label every measurement with host (device or machine), engine and version (iOS/WebKit, Node/V8, Chromium), workload
  (scenario, casts, flags), window (warm-up and measured frames) and method (sampling profiler, Web Inspector, decoded-byte
  arithmetic).
- Node and Chromium numbers are V8 numbers. They are never presented as A15 results. JavaScriptCore boxes and inlines
  differently (`docs/zero-gc-pixi-helper.md` section 1).
- Never invent a device benchmark. A device run that was not done is written as "not run".
- A failing gate is fixed in the code or the bake, never by raising a budget, shortening a window, turning off priming, or
  adding a bake to an exception list.

## Gate 1: Static code & Zero-GC (< 0.5 B/frame)

Pass condition: every check below is green, and every line of the review checklist holds for the diff.

### Threshold

A skill's own per-frame code allocates **less than 0.5 B/frame** in steady state, averaged over a documented window
(warm-up excluded), at 1, 3 and 8 concurrent casts. Load and setup are excluded and said to be excluded. Typed arrays are
reused, pools have a fixed capacity, and no double is boxed across a call in per-frame code.

### Commands

pixijs-skill-vfx (this repository):

```sh
npm run typecheck                 # runtime, examples, gate scenarios, showcase
npm run check:zero-gc             # helper unit tests (incl. real-Pixi parity) + hot-region lint
npm run gate:zero-gc -- --verbose # allocation gate, every scenario, 1/3/8 casts (Node V8 + Pixi 8.23.0, primed)
npm run gate:zero-gc -- van-kiem --flags polish
npm run gate:zero-gc -- van-kiem --chromium-like --runs 3                 # render group + concurrent compiler
npm run gate:zero-gc -- van-kiem --chromium-like --flags polish --runs 3
npm run gate:zero-gc -- --browser # headless Chromium host; needs Playwright's Chromium
npm run bench:van-kiem -- --casts 1,3,8 --warmup 30000 --frames 7200 --runs 2 --verbose   # Van Kiem, Chromium
```

CI (`.github/workflows/ci.yml`) runs `check:zero-gc`, both Node gate runs and both Chromium Van Kiem bench runs on every
pull request, and keeps the JSON reports as the `storefront-screenshots` artifact (`test-artifacts/zero-gc-*.json`).

pixijs-vfx-factory: rulebook `docs/HYBRID_VFX_RULEBOOK.md` section 3.6 (HR-3.13 to HR-3.15); heap-sampled soak
`npm run vfxgate:soak` before a skill is sealed.

iso-prop-tile-baker: no zero-GC figure of its own; it keeps the same reuse rules (`CLAUDE.md`). Its checks are `npm test`.

### Zero-GC review checklist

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

The lint rules Z1-Z9 are written out in `docs/zero-gc-pixi-helper.md` section 3.

## Gate 2: VRAM & A15 Performance (< 45,000,000 B, 19.44 ms)

Pass condition: the VRAM check passes for every new or changed pack, and the A15 items that apply to the change are
recorded or explicitly marked not run (a "not run" item blocks a Merge only where the verdict rules below say so).

### 2a. Decoded RGBA8 VRAM

Decoded size is width × height × 4 bytes, summed over every resident RGBA8 page and pass (mip levels included where the
tool counts them). It is texture payload arithmetic, not a physical GPU residency measurement. The limit protects the
iPhone 13 mini from iOS jetsam.

**Studio limit: strictly below 45,000,000 B** of decoded RGBA8 per VFX pack / resident direction and per prop or tile
atlas bake, in every repository. The Founder & CTO set this figure on 2026-12-11 for all of Le Nhon Studio: it is 45 MB
in decimal bytes (about 42.9 MiB) and keeps a safety margin against iOS jetsam on A15 Safari. 47,185,920 B (45 MiB) is not
an accepted limit anywhere.

| Where | Rule | Command | Code today |
| --- | --- | --- | --- |
| VFX packs (pixijs-vfx-factory, this repository's instanced releases) | factory HR-4.6, HR-4.7; `docs/pack-format.md` | factory `npm run vfxgate:vram`, `npm run verify:budget`; here `npm run check:instanced` | gates at 45,000,000 B |
| Prop and tile atlases (iso-prop-tile-baker, "Gate 04") | this section | baker `npm test` (runs `npm run qa:vram`), `npm run vram:check` on a new atlas | gates at 45,000,000 B on branch `claude/docs-architecture-index` (8c80020, c09a5a7), merged together with this branch; main (aa15b0b) still gates at 47,185,920 B |

Grandfathered releases: the baker's `scripts/vram-budget-exceptions.json` lists 14 released atlases by path, decoded
total and SHA-256. Twelve were already there. Two were added on 2026-12-11 with the Founder & CTO's approval because they
were released validly under the old 45 MiB gate: `son-mach-giang-ho-atlas-v3.1.1.zip!atlas.json` (46,661,632 B) and
`isoprops-collection/tan-co-thu/groups/b/atlas.json` (46,137,344 B). A pinned entry passes only while its bytes are
unchanged; any rebake of it must be below 45,000,000 B. The 2026-12-11 run on the baker branch: 109 atlases checked,
95 below 45,000,000 B, 14 pinned. Until both branches are merged, reviewers on baker main read the bake's decoded total
from `npm run vram:check` and hold it to 45,000,000 B by hand.

Skill packs also have a per-pack ceiling set by the Founder & CTO on 2026-12-11: at most 22,000,000 B for a standard
skill and at most 26,000,000 B for a climax / ultimate skill, inside the 45,000,000 B global active ceiling that the
`VramManager` enforces at runtime. Classes, measured packs and the delivery rules: [asset-handoff-spec.md](asset-handoff-spec.md).
No code checks the per-pack ceilings yet; reviewers hold the VRAM report to them by hand.

A scene that holds one VFX pack and prop atlases at once is not covered by either check alone; until a combined budget is
set, report both totals side by side. Never add a new bake to `scripts/vram-budget-exceptions.json` (baker) to pass;
only the Founder & CTO can approve a grandfathered entry, and only for an atlas already released.

### 2b. A15 Safari WebKit device run

The release target is iPhone 13 mini (A15) Safari/WebKit. No automated host replaces it.

- Zero-GC on the device: `docs/zero-gc-pixi-helper.md` section 8 (Web Inspector Timelines, 30 s warm-up, 120 s window at
  1/3/8 casts, pass = no GC attributable to the run and a flat JS heap).
- Props and Studio on the device: baker `docs/telemetry-iphone13mini.md` (fill every field, commit the filled copy as a
  receipt).
- Factory device tooling and past audits: factory `docs/ink-a15-device-audit.md`, `review/ink-a15-*.mjs|ts`.

Status today: no device run has been recorded for ZeroGCPixiHelper or the Van Kiem zero-GC patch.

### 2c. Audio sync: 19.44 ms submit-after-output

`INK_A15_SUBMIT_AFTER_OUTPUT_MS = 19.44` (`runtime/src/sfx-pool.ts`; factory `review/ink-foley-schedule.ts`) is the
measured A15 Safari residual from submitting audio until it is heard. Every cue is scheduled at

```
trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + INK_A15_SUBMIT_AFTER_OUTPUT_MS
```

- Apply it exactly once, in the scheduler, and only on WebKit's audio clock (`isWebKitAudioClock()`); 0 elsewhere
  (factory HR-6.11 to HR-6.13).
- `visual_event_time_ms` comes from the hit-stopped VFX clock.
- Sounds are decoded once into `SfxBufferPool`; `SfxVoices.trigger` allocates nothing (`npm run bench:climax` gates it at
  0 bytes per trigger in Chromium).
- `npm run check:climax` tests the formula and the pooled schedule. These are arithmetic and Chromium checks: the 19.44 ms
  value comes from the ink foley schedule on the A15 and has not been re-measured for later casts. Other device tiers need
  their own measurement (factory `docs/ink-foley-compensation.md`).

## Gate 3: Studio Acceptance

The Chief Architect & Gatekeeper gives one verdict per change, after reading the diff itself, the gate JSON and the
device record. A Merge verdict then goes to the Founder & CTO, who accepts and merges or sends it back; nothing reaches
`main` without both ([agent-orchestration.md](agent-orchestration.md), section 3).

| Verdict | When |
| --- | --- |
| **Merge** | Gate 1 green in CI on the change's last commit; Gate 2a green; the A15 items in 2b and 2c that the change touches are recorded, or the change claims nothing about the device and says so. |
| **Request Changes** | A gate fails, evidence is missing (a Chromium or device run not done where the change needs it), a checklist line does not hold, or the description claims more than the evidence shows. The verdict lists what would turn it into Merge. |
| **Reject** | The change breaks an invariant (camera, eight directions, the four bake passes, released bytes), bypasses a gate (raised budget, exception list, `--no-verify`, shortened window), or its approach cannot meet a threshold and needs a new design. |

A skill is called "zero-GC on the A15" only after its device run (2b) is recorded. Until then the verdict text says
"zero-GC in V8 (Node/Chromium)".

### Verdict record

Post this in the pull request or the review thread:

```
Verdict: Merge | Request Changes | Reject
Change: <repo> <branch> <commit>
Gate 1: <commands run, host, result per scenario at 1/3/8 casts, link to JSON>
Gate 2a: <VRAM bytes per pack / atlas, command>
Gate 2b: <device, iOS/WebKit version, workload, window, result> | not run
Gate 2c: <check:climax result; device timing if measured> | not applicable
Checklist: <lines that do not hold, or "all hold">
To reach Merge: <list, empty for Merge>
```

### Merge order

When branches stack, merge from the bottom: a branch built on another branch is reviewed only after its base has its own
verdict. Example today: `claude/project-thread-105j5i` (Van Kiem zero-GC patch) → `claude/project-thread-jn0vmx`
(ZeroGCPixiHelper) → `claude/docs-architecture-index` (this index).
