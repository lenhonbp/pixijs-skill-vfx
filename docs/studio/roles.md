# Le Nhon Studio: who owns what

Three roles carry the work; the Founder & CTO (Lê Thanh Nhơn) sets the studio standards and the gate thresholds in
`docs/studio/gates.md`. When a task crosses roles, the owner of the first gate it must pass starts it and hands over with
the evidence attached.

| Role | Owns | Produces | Gates it answers for |
| --- | --- | --- | --- |
| **Devin**: Runtime Engine & Code | Software engineering of the runtime (`runtime/src/`), engine math, Zero-GC hot paths, Pixi integration, the allocation gate and CI, the A15 device runs of code | Code diffs, gate scenarios, gate and bench JSON, device run records | Gate 1; Gate 2b and 2c |
| **Dot**: Art & Sprite Sheets | 3D asset crispness, alpha clipping without halo, atlas packing, sprite baking, the eight directions and four passes of each bake | Sprite sheets, atlases, bake receipts, VRAM reports | Gate 2a; visual review (no halo, correct layer) |
| **Claude Duet**: Architecture & Gatekeeper | System architecture, preflight specs, code review verdicts, this index (`AGENTS.md` and `docs/studio/`) | Specs, architecture docs, verdict records | Gate 3 |

## Hand-offs

- **New skill:** Claude Duet writes the preflight spec (budgets, sockets, beats, gate scenario) → Dot bakes and packs →
  Devin writes the runtime and its gate scenario (`docs/studio/new-skill.md`) → Claude Duet reviews and gives the verdict.
- **Asset change:** Dot rebakes → VRAM check (Gate 2a) → Devin runs the scene diff if the runtime reads the asset →
  verdict.
- **Runtime change:** Devin → Gate 1 in CI → device run where the change claims a device result → verdict.

## What each role does not do

- Claude Duet does not merge to `main` and does not change a gate threshold; it records evidence and gives the verdict.
- Nobody raises a budget, shortens a gate window or adds an exception to pass a gate (`docs/studio/gates.md`).
- Nobody reports a V8 number as an A15 result.

## Where each role's material lives

| Repository | Holds | Start at |
| --- | --- | --- |
| [pixijs-skill-vfx](https://github.com/lenhonbp/pixijs-skill-vfx) (this one) | Runtime, skills, showcase, hub, ZeroGCPixiHelper | `AGENTS.md` |
| [pixijs-vfx-factory](https://github.com/lenhonbp/pixijs-vfx-factory) | VFX factory, baker for VFX packs, hybrid rulebook (HR-*), vfxgate | `docs/HYBRID_VFX_RULEBOOK.md`, `SKILL.md` |
| [iso-prop-tile-baker](https://github.com/lenhonbp/iso-prop-tile-baker) | Prop and tile baker (Blender), atlas QA, Iso Props site | its `AGENTS.md` and `CLAUDE.md` |
