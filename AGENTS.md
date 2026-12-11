# pixijs-skill-vfx: Le Nhon Studio index

Start here. This file is the studio's navigation index: each row says when a document applies. Open every file whose row
matches the work before you change anything. The rules live in those files; this page holds only what is always on.

## Where to read

| When you… | Read |
| --- | --- |
| review or merge any change, or need a gate threshold, command or the verdict format | [docs/studio/gates.md](docs/studio/gates.md) |
| need to know which role owns a task, a gate or a hand-off, and how work moves between roles | [docs/studio/agent-orchestration.md](docs/studio/agent-orchestration.md) |
| need to know who fills each role today, or which repository holds what | [docs/studio/roles.md](docs/studio/roles.md) |
| bake, pack or hand over a skill pack (`.vfxb`, atlas, VRAM ceiling, frame rate, audio anchor) | [docs/studio/asset-handoff-spec.md](docs/studio/asset-handoff-spec.md) |
| write a new skill, add its allocation gate scenario, or run the bench | [docs/studio/new-skill.md](docs/studio/new-skill.md) |
| spawn a skill from metadata (recipe JSON / `.vfxb`), or build one of the five xianxia skills | [docs/studio/skill-factory.md](docs/studio/skill-factory.md), [docs/studio/xianxia-preflight.md](docs/studio/xianxia-preflight.md) |
| touch per-frame skill code, `runtime/src/zero-gc.ts`, the lint or the allocation gate | [docs/zero-gc-pixi-helper.md](docs/zero-gc-pixi-helper.md) |
| touch the engine core (`runtime/src/core/`: pools, `FrameLoop`, `VramManager`), texture residency, or the telemetry runner | [docs/studio/engine-architecture.md](docs/studio/engine-architecture.md) |
| read past zero-GC bench results | [benchmarks/](benchmarks/) |
| change the iso camera, ground squash, directions or the map handoff | [docs/iso-map-contract.md](docs/iso-map-contract.md) |
| change the pack format, transport or VRAM budget of a pack | [docs/pack-format.md](docs/pack-format.md), [docs/pack-hosting.md](docs/pack-hosting.md) |
| use or change the runtime API (Climax, Van Kiem, SFX, instanced) | [runtime/README.md](runtime/README.md) |
| replace a showcase effect or change the store catalogue | [docs/showcase-migration.md](docs/showcase-migration.md), [docs/storefront-catalog.md](docs/storefront-catalog.md) |
| change the hub site | [hub/README.md](hub/README.md) |
| change the agent skill that ships packs | [skills/lenhon-vfx/SKILL.md](skills/lenhon-vfx/SKILL.md) |
| bake a VFX pack, or need a hybrid rule (HR-*) | pixijs-vfx-factory: `docs/HYBRID_VFX_RULEBOOK.md` |
| bake props or tiles, sockets, atlas QA, or Iso Props releases | iso-prop-tile-baker: `AGENTS.md`, `CLAUDE.md`, `VERIFICATION.md` |

## Always on

- **Three gates, in order.** Gate 1 Static code & Zero-GC, Gate 2 VRAM & A15 Performance, Gate 3 Studio Acceptance
  (verdict Merge / Request Changes / Reject, then the Founder & CTO's acceptance). A change that fails a gate stops there ([gates](docs/studio/gates.md)).
- **Zero-GC.** A skill's own per-frame code allocates less than 0.5 B/frame in steady state, averaged over a documented
  window (warm-up excluded), at 1, 3 and 8 concurrent casts. Load and setup are excluded and said to be excluded. Reuse
  typed arrays, fixed-capacity pools, no boxed doubles across calls.
- **VRAM.** Decoded RGBA8 (width × height × 4, every resident page and pass) stays strictly under 45,000,000 B per VFX
  pack / direction and per prop atlas bake, studio-wide (set 2026-12-11). The baker gates at 45,000,000 B on its
  `claude/docs-architecture-index` branch, with 14 released atlases pinned; see Gate 2a.
  Skill packs: at most 22,000,000 B standard, at most 26,000,000 B climax / ultimate; the `VramManager` keeps everything
  resident at once strictly below 45,000,000 B ([asset handoff](docs/studio/asset-handoff-spec.md)).
- **Iso camera.** Pitch 35.264° (atan(1/√2)), yaw 45°, ground squash 1/√3 (`ISO_GROUND_SQUASH`), eight directions.
  Prop and tile bakes produce four passes per view: albedo, shadow, depth, normal (iso-prop-tile-baker `CLAUDE.md`).
- **A15 is the target.** iPhone 13 mini (A15) Safari/WebKit. Node and Chromium numbers are V8 numbers: label them with
  host, engine version, workload and method, and never present them as A15 results. Never invent a device benchmark.
- **Audio.** Pre-decoded AudioBuffers in fixed pools; trigger at `visual - sync_anchor_ms + 19.44 ms` on WebKit's audio
  clock only, applied once (`runtime/src/sfx-pool.ts`, factory HR-6.11 to HR-6.13).
- **No gate games.** A failing gate is fixed in the code or the bake, never by raising `--budget`, shortening the window,
  turning off priming, or adding an exception.
- **Roles, not tools.** Chief Architect & Gatekeeper, Runtime SWE & Headless CI Runner, Technical Artist & Asset Baker
  ([orchestration](docs/studio/agent-orchestration.md)). Rules name roles; who fills them today is in
  [roles](docs/studio/roles.md).

## Checks to run

```sh
npm run typecheck                 # runtime, examples, gate scenarios, showcase
npm run check:docs                # docs present, iso contract numbers, links in this index
npm run check:zero-gc             # helper unit tests (incl. real-Pixi parity) + hot-region lint
npm run check:skill-factory       # recipe rules, timeline, audio schedule, .vfxb round-trip, VRAM residency
npm run gate:zero-gc -- --verbose # allocation gate, every scenario, 1/3/8 casts
npm run gate:zero-gc -- van-kiem --flags polish
npm run gate:zero-gc -- van-kiem --chromium-like --runs 3                 # render group + concurrent compiler
npm run gate:zero-gc -- van-kiem --chromium-like --flags polish --runs 3
```

The Zero-GC review checklist (11 lines) is in [docs/studio/gates.md](docs/studio/gates.md), Gate 1.

## Repository rules

- Do not push to `main`; work on a branch and open a pull request only when asked.
- Do not skip hooks or checks to get a push through.
- Keep licensing and provenance of generated assets explicit.
