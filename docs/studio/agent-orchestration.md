# Le Nhon Studio: role-based orchestration protocol

How the studio's work moves between roles, from a request to an accepted merge. Owner of this document: the Chief
Architect & Gatekeeper role. Gate thresholds: [gates.md](gates.md). Asset deliveries: [asset-handoff-spec.md](asset-handoff-spec.md).
Engine core and VRAM manager: [engine-architecture.md](engine-architecture.md). Skill metadata: [skill-factory.md](skill-factory.md).

## 0. Core principle: roles, not tools

Every rule in the studio's documents names a **role**, never a product, an AI agent or a person. A role is a contract: what
it receives, what it produces, which gate evidence it answers for and what it may not do. Any holder that meets the role's
capability requirements (section 2) can fill it: an AI agent, a human, or a mix. Changing who fills a role changes one row
in [roles.md](roles.md) and nothing else.

Rules that follow from this:

1. A document, a script, a CI job or a review comment refers to the role title (or its short id below), never to the
   current holder's name.
2. A role's evidence must be reproducible by any other holder of the same role: commands that exist in the repository,
   pinned versions, JSON reports, receipts. Evidence that only one tool can read or rerun is not evidence.
3. Hand-offs are files and branches (section 4), never a tool's private memory or chat history.
4. Legacy names: older documents and the recipe schema still say `devin` and `dot` (for example the recipe's
   `owner: 'devin' | 'dot'` field and the `SKF-067` rule). Read them as role ids: `devin` = `runtime`, `dot` = `asset`.
   The schema keeps those tokens until a schema change is reviewed on its own (proposal, not implemented).

## 1. The roles

| Role | Short id | Owns | Produces | Gate evidence it answers for |
| --- | --- | --- | --- | --- |
| **Chief Architect & Gatekeeper** | `architect` | System architecture, the engine core design (`runtime/src/core/`), memory and Zero-GC audit, preflight specs, technical specs, this documentation set (`AGENTS.md`, `docs/studio/`), review of every change | Specs, architecture docs, audit reports, verdict records | Gate 3 verdict (section 3) |
| **Runtime SWE & Headless CI Runner** | `runtime` | Runtime code (`runtime/src/`), engine math, Zero-GC hot paths, Pixi integration, the allocation gate and telemetry runner, headless Chromium / Playwright benchmarks, CI | Code diffs, gate scenarios, gate and telemetry JSON from real hosts, device run records, the pull request | Gate 1; Gate 2b and 2c |
| **Technical Artist & Asset Baker** | `asset` | Headless render pipeline (Blender), sprite baking, the eight directions and four passes, alpha clipping without halo, atlas packing, `.vfxb` packaging, sound mastering hand-off | Packs (`.vfxb`), atlases, bake receipts, VRAM reports, `lenhon-sfx/1` manifests | Gate 2a; visual review |

The **Founder & CTO** is not one of the three roles: it sets the studio standards and gate thresholds, confirms proposed
numbers, and gives the studio acceptance in Gate 3 (section 3). Only the Founder & CTO changes a threshold or approves a
grandfathered exception.

### What each role does not do

- `architect` does not merge to `main`, does not change a gate threshold, and does not count its own measurements as the
  Gate 1 or Gate 2 evidence for code it wrote (section 5).
- `runtime` does not change an asset's bytes, does not raise a budget or shorten a gate window, and does not report a V8
  number as an A15 result.
- `asset` does not change runtime code to fit an asset, does not add a bake to an exception list, and does not ship a pack
  without its receipt.
- Nobody bypasses a hook or a gate (`--no-verify`, a raised `--budget`, an exception entry) to get a change through.

## 2. Capability requirements per role

A holder that cannot meet a line below does not fill that part of the role; it hands that part to a holder that can, and
says so in the hand-off. Whatever the holder, the evidence formats stay the same.

| Role | Needs |
| --- | --- |
| `architect` | Read access to all three studio repositories; write access to a branch for docs and specs; Node 22 to run `npm run check:docs`, `npm run check:skill-factory` and the allocation gate when auditing |
| `runtime` | Write access to branches and pull requests; Node 22 and `npm ci`; a host where `npx playwright install chromium` works, for `npm run gate:zero-gc -- --browser` and `npm run telemetry -- --browser`; for Gate 2b, an iPhone 13 mini (A15) with Safari Web Inspector, or a named person who runs it |
| `asset` | Blender at the version pinned in iso-prop-tile-baker, run headless; the pack tools (factory `npm run vfxgate:vram`, `npm run verify:budget`; baker `npm run vram:check`); write access to the branch that carries the bake |

Today's holder of each role is listed in [roles.md](roles.md). An automated host never replaces the A15 device run
([gates.md](gates.md), Gate 2b): when no holder can reach the device, Gate 2b is written "not run".

## 3. The three gates, by role

The thresholds and commands are in [gates.md](gates.md). This table says who does what at each gate. A change stops at the
first gate it fails and goes back to the role that owns the failing evidence.

| Gate | Name | Who produces evidence | Who checks | Pass condition |
| --- | --- | --- | --- | --- |
| 1 | Static Code & Zero-GC | `runtime` (code), `asset` (bake tooling code) | `architect` reads the diff against the 11-line checklist | CI green on the last commit; < 0.5 B/frame at 1, 3 and 8 casts, Node and headless Chromium rows attached |
| 2 | VRAM & A15 Performance | `asset` (2a decoded VRAM per pack, [asset-handoff-spec.md](asset-handoff-spec.md)); `runtime` (2b A15 device run, 2c audio 19.44 ms) | `architect` checks every number has host, engine, workload, window and method | Pack under its ceiling and the global ledger strictly below 45,000,000 B; A15 items recorded or written "not run" with the reason |
| 3 | Studio Acceptance | `architect` writes the verdict record (Merge / Request Changes / Reject) | Founder & CTO accepts and merges, or sends it back | A Merge verdict, then the Founder & CTO's acceptance; nothing reaches `main` without both |

Gate 3 has two steps on purpose: the verdict says whether the evidence meets the standard; acceptance says the studio
wants the change now. A Merge verdict is not a merge.

## 4. The closed loop

Every piece of work runs the same loop. Each arrow is a hand-off packet (section 4.1); nothing moves on without one.

```
Founder & CTO request
   │
   ▼
architect ── spec / preflight (budgets, sockets, beats, gate scenario, VRAM class) ── packet A
   │                                   │
   ▼                                   ▼
asset ── bake, pack, receipt ── packet B ──►  runtime ── code, gate scenario, Chromium bench, PR ── packet C
                                                   │
                                                   ▼
                              Gate 1 (CI) ─► Gate 2 (VRAM, A15) ─► Gate 3 (verdict ─► acceptance)
                                   │               │                      │
                                   └─── fail: back to the owner of the failing evidence, with the reason ──┘
```

Work that needs no asset skips packet B; work that needs no code (a rebake with no runtime change) goes from packet B
straight to Gate 2, and `runtime` runs the scene diff only if the runtime reads the asset.

### 4.1 Hand-off packets

A packet is a commit on a named branch plus a short note (pull request description, task thread or `HANDOFF.md` on the
branch). It always lists:

1. **What and why:** the request it answers, in the requester's words where they exist.
2. **Where:** repository, branch, commit, and the merge order if branches stack.
3. **Evidence:** every command run, with host, engine and version, workload, window and result; JSON reports attached.
4. **Not done:** every check that was not run and why (for example "headless Chromium not available on this host").
5. **Next role and its first step.**

| Packet | From → to | Must contain besides the five items |
| --- | --- | --- |
| A: spec | `architect` → `asset`, `runtime` | Budgets (VRAM class and ceiling, hit-stop, shake), sockets and layers, beat timeline, audio events, the gate scenario name, which numbers the Founder & CTO confirmed and which are proposals |
| B: asset | `asset` → `runtime` | The files of [asset-handoff-spec.md](asset-handoff-spec.md) section 9: `.vfxb` (or recipe JSON + sheets), VRAM report, bake receipt, `lenhon-sfx/1` manifest and the measured transient anchors |
| C: change | `runtime` → `architect` | The pull request (or branch, when no PR is asked for), gate JSON from Node and headless Chromium, scene diff, device record or "not run" |
| Verdict | `architect` → Founder & CTO | The verdict record of [gates.md](gates.md), Gate 3 |

### 4.2 Returns

A Request Changes or Reject goes back to the role that owns the failing evidence, with the verdict's "To reach Merge" list.
That role fixes it in the code or the bake, never in the gate, and sends a new packet. The `architect` reviews the new
commit, not the old evidence.

## 5. Separation of duties

- The role that wrote a change does not provide the measurement that passes it. When `architect` writes runtime code (an
  audit patch, an engine-core module), `runtime` runs the Chromium gate and owns Gate 1 for it; the verdict notes that the
  author was `architect`, and the Founder & CTO's acceptance is required as for any change.
- When one holder fills two roles at once, it keeps the two outputs apart (separate commits and notes) and says which role
  each came from.
- A number measured on one host is never reported for another: Node V8 and headless Chromium are V8; only the device run
  is A15.

## 6. Status of this protocol

Written 2026-12-11 for the Founder & CTO's request to define studio roles by title, independent of tools. Section 5's
separation rule and the role ids `architect`, `runtime`, `asset` are proposals until the Founder & CTO confirms them; the
recipe schema still uses the legacy owner tokens (section 0, rule 4).
