# Le Nhon Studio: who fills each role

The studio's roles, what each owns and the hand-off loop are defined in [agent-orchestration.md](agent-orchestration.md).
Every rule names a role, never a tool or a person. This page only says who fills each role today. Replacing a holder
changes one row here; no other document changes.

The Founder & CTO (Lê Thanh Nhơn) sets the studio standards and the gate thresholds in [gates.md](gates.md), confirms
proposed numbers and gives the studio acceptance in Gate 3.

## Current assignment (replaceable)

| Role | Short id | Filled today by | Legacy token in older docs and the recipe schema |
| --- | --- | --- | --- |
| Chief Architect & Gatekeeper | `architect` | Claude Duet | "Claude Duet", "Technical Architect" |
| Runtime SWE & Headless CI Runner | `runtime` | Devin | `devin`, "Devin" |
| Technical Artist & Asset Baker | `asset` | Dot | `dot`, "Dot" |

Where a document written before 2026-12-11 names Devin, Dot or Claude Duet, read it as the role in that row.

## Where each role's material lives

| Repository | Holds | Start at |
| --- | --- | --- |
| [pixijs-skill-vfx](https://github.com/lenhonbp/pixijs-skill-vfx) (this one) | Runtime, skills, showcase, hub, ZeroGCPixiHelper, engine core | `AGENTS.md` |
| [pixijs-vfx-factory](https://github.com/lenhonbp/pixijs-vfx-factory) | VFX factory, baker for VFX packs, hybrid rulebook (HR-*), vfxgate | `docs/HYBRID_VFX_RULEBOOK.md`, `SKILL.md` |
| [iso-prop-tile-baker](https://github.com/lenhonbp/iso-prop-tile-baker) | Prop and tile baker (Blender), atlas QA, Iso Props site | its `AGENTS.md` and `CLAUDE.md` |
