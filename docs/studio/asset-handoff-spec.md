# Le Nhon Studio: artist-to-engine asset hand-off specification

What the Technical Artist & Asset Baker role (`asset`) delivers so a skill pack loads into the skill factory and the
`VramManager` with no runtime change and no per-frame allocation. Roles and the hand-off loop:
[agent-orchestration.md](agent-orchestration.md). Gate thresholds: [gates.md](gates.md). Engine side of the VRAM budget:
[engine-architecture.md](engine-architecture.md), section 2. Recipe fields and the five xianxia skills:
[skill-factory.md](skill-factory.md). Container byte layout: [../pack-format.md](../pack-format.md).

Every field below is marked **existing** (the code reads or checks it today, with the file and rule) or **proposed** (not
read or checked by any code yet; readers ignore it until a reviewed change adds it). Nothing proposed is a gate today.

## 1. VRAM ceilings (Founder & CTO, 2026-12-11)

Decoded size = width × height × 4 bytes per page, × 4/3 when the page has mipmaps (HR-4.6 counts mip levels), summed over
every sheet of the pack. Decimal bytes.

| Ceiling | Value | Applies to | Who enforces |
| --- | --- | --- | --- |
| **Standard skill pack** | at most **22,000,000 B** | every skill pack not in the climax class | `asset` at bake time; Gate 2a |
| **Climax / ultimate skill pack** | at most **26,000,000 B** | Vạn Kiếm Trảm Ma v3 and the studio's đại chiêu skills | `asset` at bake time; Gate 2a |
| **Global active ceiling (A15 Safari)** | strictly below **45,000,000 B** | everything decoded at one moment: skill packs, atlas pages, UI pages, render targets | `VramManager` at runtime (section 2); `runtime` proves it in Gate 2b |

The class of a pack (standard or climax) is decided in the preflight spec (packet A) by the Founder & CTO, not by the
bake. It is **not** the recipe's `tier` field: `tier` (light / heavy / ultimate) sets the hit-stop band (SKF-010) and
four of the five xianxia skills are `tier: "ultimate"`, and three of those four are standard-class packs.

The pack ceiling is the artist's target. It is met by packing and clipping, never by lowering the look:

- trim every frame to its tight alpha bounding box and export straight alpha with clean edges (HR-4.3);
- pack tightly (MaxRects-style) and reuse frames by flip or rotation instead of duplicating them (HR-4.8);
- move wide soft glow out of the bake into procedural modules (HR-4.5), which cost no texture memory;
- bake at native display resolution (HR-4.8);
- never break particles into fewer, larger cells or crop a glow's falloff to make the number: a visual review that sees
  broken particles or torn glow is a Request Changes for the bake, whatever its size.

How many packs can be resident together is the runtime's job, not a reason to shrink a pack (section 2).

| Combination at the ceilings | Sum | Fits strictly below 45,000,000 B? |
| --- | --- | --- |
| standard + standard | 44,000,000 B | yes, with 1,000,000 B left for every other resident page |
| climax + standard | 48,000,000 B | no: the manager evicts or queues |
| climax at its ceiling + Kim Cang Hộ Thể (12,582,912 B) | 38,582,912 B (≈ 38,200,000 B with Vạn Kiếm at ≈ 25,600,000 B) | yes |
| any three of the five xianxia skills | ≥ 54,525,952 B | no |

### 1.1 Packs measured against the ceilings

From each recipe's `vram.pages` (plans; the packed atlas replaces them when it exists).

| Pack | Decoded plan | Class | Status |
| --- | --- | --- | --- |
| Lôi Kiếm Trảm | 20,971,520 B | standard | within 22,000,000 B |
| Băng Phong Tuyệt Vực | 20,971,520 B | standard | within 22,000,000 B |
| Kim Cang Hộ Thể | 12,582,912 B | standard | within 22,000,000 B |
| Hư Không Phá | 20,971,520 B | standard | within 22,000,000 B |
| Hỏa Phượng Liêu Nguyên | 22,020,096 B | climax (Founder & CTO, 2026-12-11) | within 26,000,000 B |
| Vạn Kiếm Trảm Ma v3 | ≈ 25,600,000 B (24.4 MiB, van-kiem audit) | climax | within 26,000,000 B |

### 1.2 What the code checks today, and where it disagrees

- `checkRecipe` (`runtime/src/skill-factory/recipe.ts`): SKF-052 decoded plan strictly below 45,000,000 B; SKF-053
  `vram.budgetBytes` below 45,000,000 B; SKF-054 decoded plan within `vram.budgetBytes`. No check knows the 22,000,000 B or
  26,000,000 B ceilings.
- The five xianxia recipes set `vram.budgetBytes` to 22,500,000 B, above the standard ceiling; [skill-factory.md](skill-factory.md)
  section 6 and [xianxia-preflight.md](xianxia-preflight.md) line A2 still describe that 22,500,000 B budget. The recipes
  are unchanged on this branch.
- `checkSheetBytes` (SKF-124) holds the real sheets to the recipe's plan, not to a ceiling.
- **Proposed:** a field `vram.class` (`"standard"` | `"climax"`) and a check `SKF-055` "decoded plan above the class
  ceiling" (22,000,000 B or 26,000,000 B), with the recipes' `budgetBytes` set at or below their class ceiling. Until then
  `asset` reports the class and the decoded total in the VRAM report and the reviewer holds it to the ceiling by hand.

## 2. What the engine does with the bytes (VramManager)

The artist delivers one pack under its ceiling. Concurrency is the `runtime` role's: when casts together would reach the
global ceiling, the `VramManager` (`runtime/src/core/vram-manager.ts`) and the skill residency
(`runtime/src/skill-factory/residency.ts`) handle it. Existing behaviour, described in full in
[engine-architecture.md](engine-architecture.md) sections 2 and 3:

1. **Admission before decode.** A pack's bytes are counted when its load starts, from the sheets' PNG or WebP headers
   (`imageHeaderSize`), and a load starts only if the total stays strictly below 45,000,000 B.
2. **LRU eviction of idle packs.** To make room, the manager detaches resident packs with no live cast that have been idle
   for `minIdleFrames` (30 frames by default), lowest priority first, then least recently used; it never evicts a pack
   with a live cast.
3. **Three-frame release.** The evicted pack's textures are destroyed `releaseFrames` later (3, `GPU_FRAMES_IN_FLIGHT`)
   and its bytes stay counted until then. Three frames is an assumption for WebKit, to be checked on the A15.
4. **Queue, degrade, refuse.** A request that does not fit waits in a priority queue (skills use `'queue'`); a cast of a
   pack that is not resident is refused like a cooldown, never waited on mid-frame.

**Degrade needs a second tier from the artist.** The manager can drop a resource to a lower quality tier (up to 4 tiers),
and the skill residency can now register lower tiers per skill (its `tiers` hook, engine-architecture.md section 3), but
no pack ships one, so for skills degrade mode today sheds casts (`REQ_BUSY`) and halves procedural particles at critical
pressure; it frees no decoded bytes. To drop a skill to fewer bytes, `asset` delivers a reduced tier (section 3.4,
**proposed**) and the loader reads it.

## 3. The `.vfxb` container and its header metadata

### 3.1 Binary envelope (existing)

A skill pack is an LVFX v1 container, the same envelope as the effect packs ([../pack-format.md](../pack-format.md),
"LVFX binary container"), read by `readLvfx` and `readSkillContainer` (`runtime/src/skill-factory/vfxb.ts`), written by
`writeSkillContainer`. Integers unsigned, little-endian; strings UTF-8.

| Field | Encoding | Rule |
| --- | --- | --- |
| Magic | 4 bytes `LVFX` | existing |
| Version | u8 `1` | existing |
| Flags | u8, bit 0 = scrambled (keyed XOR, default key `lenhon-vfx`; deterrence, not DRM) | existing |
| Reserved | u16 `0` | existing |
| Manifest length, manifest | u32, UTF-8 JSON: the `lenhon-skill` v1 recipe (section 3.2) | existing |
| Sheet count | u32 | existing |
| Each sheet | u16 name length, name, u32 payload length, PNG or WebP bytes | existing; SKF-124 rejects any other image type |

The manifest's `format` is `lenhon-skill`, not `lenhon-vfx`, so an effect player refuses a skill pack instead of
misreading it.

### 3.2 Manifest fields the asset role fills (existing)

The full recipe is in [skill-factory.md](skill-factory.md) section 5; the architect writes most of it in the preflight.
The asset role owns and must fill these:

| Field | Type | Rule (code) |
| --- | --- | --- |
| `format`, `version` | `"lenhon-skill"`, `1` | SKF-001 |
| `id` | string, the pack's file stem | must match the registered skill (SKF-111/112) |
| `vram.pages[]` | `{ id, width, height, mipmaps? }` per sheet, the real packed pages | width and height 1-2048 (SKF-051); decoded total strictly below 45,000,000 B (SKF-052) and within `vram.budgetBytes` (SKF-054) |
| `vram.budgetBytes` | integer | below 45,000,000 B (SKF-053); at or below the class ceiling (section 1, proposed check) |
| `atlas.sheets[]` | container sheet names, in index order | every name present in the container (SKF-113) |
| `atlas.cells` | `{ [cellName]: [sheetIndex, x, y, width, height, anchorX, anchorY] }` | rectangle in sheet pixels, origin top left, y down; anchor = the pivot as a fraction of the cell; every cell a module names must exist (SKF-110 at spawn) |
| `modules[].cells` (flipbook, particles) | cell names in play order; `{dir}` expands to `000`, `045` … `315` | 1-96 flipbook frames (SKF-092) |
| `modules[].fps` (flipbook) | number | within (0, 60] (SKF-093); section 5 |
| `modules[].alphaClip` (flipbook) | `true` | SKF-094 |
| `modules[].source` (flipbook) | `"dot"` or `"blender-cycles"` (legacy token for the asset role's tool) | SKF-098 |
| `audio.cues[].syncAnchorMs` | ms ≥ 0 | SKF-101; section 6 |

Sheets must decode to no more than `vram.pages` says: `checkSheetBytes` reads each sheet's header before decode and throws
SKF-124 otherwise, so a mislabeled bake can never decode past what the manager counted.

### 3.3 Hand-off block (proposed)

The recipe accepts extra top-level fields (`[extension: string]: unknown`) and ignores them, so this block can ship in
today's packs. Nothing reads it yet; a reviewed change would make the preflight validator check it.

```json
"handoff": {
  "schema": "lenhon-handoff/1",
  "class": "standard",
  "decodedBytes": 20971520,
  "sheets": [{ "name": "p0.webp", "width": 2048, "height": 1024, "mipmaps": false, "bytes": 812345, "sha256": "…" }],
  "bake": { "tool": "blender-cycles", "toolVersion": "4.3.2", "pitchDeg": 35.264, "yawDeg": 45, "groundSquash": 0.5773502691896258,
            "headings": 8, "paddingPx": 2, "extrudePx": 2, "date": "2026-12-11" },
  "licence": "…", "provenance": "bake receipt path"
}
```

`decodedBytes` must equal the decoded total of `vram.pages`; `sha256` lets the runtime verify sheets the way instanced
packs already do.

### 3.4 Reduced tier for degrade (proposed)

`"vram": { …, "tiers": [{ "scale": 0.5, "pages": [ … ], "sheets": [ … ] }] }`: a second set of sheets at half resolution,
same cell names, rectangles and anchors scaled. The residency side exists (`tiers` hook, `loader.load(skill, tier)`); the
format field, its validator and the baked sheets do not.

## 4. Atlas packing

| Rule | Value | Source |
| --- | --- | --- |
| Page size | at most 2048 × 2048 px | SKF-051, pack format |
| Power-of-two pages | recommended when `mipmaps` is true | proposed |
| Padding and edge extrusion | at least 2 px around every cell, edges extruded | HR-4.4 |
| Trim | tight alpha bounding box per frame | HR-4.3 |
| Alpha | straight alpha, no dark or light matte halo; additive light on black, played additively | HR-4.3, pack format |
| Directions | eight headings `000`-`315`, baked at pitch 35.264°, yaw 45°; never rotated in the runtime to aim | iso map contract, skill-factory.md section 1 |
| Ground decals | lie on the ground plane, squash 1/√3 (0.57735), anchored at `feet_ground` | pack format, HR-6.10 |
| Frame reuse | flip or rotation, not duplicate cells | HR-4.8 |
| Decoded total | at or below the class ceiling (section 1), with mips counted | Gate 2a |

## 5. Frame rate and timing

- Flipbook `fps` within (0, 60] (SKF-093). The iPhone 13 mini display runs at 60 Hz, so a rate that divides 60 (60, 30,
  20, 15, 12, 10) shows every frame for the same number of display frames. **Proposed rule:** use one of those rates.
  The current xianxia recipes also use 28, 26, 24, 18 and 16 fps; they predate this rule and are unchanged.
- Frame timing lives in the recipe, in milliseconds on the animation clock. A bake never contains hit-stop holds or
  camera shake: those are metadata (pack format, skill-factory.md section 4).
- Each frame of a flipbook is a cell in the atlas; all cells are cut into textures once at load (`texturesFromAtlas`),
  never per frame.

## 6. Audio: transient anchor and the 19.44 ms A15 offset

| Item | Rule | Source |
| --- | --- | --- |
| Manifest | `lenhon-sfx/1`, validated by `validateSfxManifest`: onset < 5 ms, −14 LUFS, true peak ≤ −1 dBTP, dense `soundId` | `runtime/src/sfx-pool.ts` |
| Transient anchor | each cue's `syncAnchorMs` (recipe) = the manifest's `sync_anchor_ms` = the position of the transient in the mastered file, measured, in ms | recipe.ts `CueSpec` |
| Trigger | `trigger = visual_event_time_ms − syncAnchorMs + 19.44` on WebKit's audio clock, `+ 0` elsewhere | HR-6.11 to HR-6.13 |
| Who adds 19.44 ms | the scheduler, exactly once (`webkit: isWebKitAudioClock()`); never the file, never the recipe | gates.md Gate 2c |
| Loading | decoded once into `SfxBufferPool` at load; `SfxVoices.trigger` allocates nothing | engine-architecture.md |

The asset role never pads a sound with silence or shifts it to compensate for the 19.44 ms: that would apply the offset
twice. Example: contact at 980 ms, transient at 10 ms in the file: the sound is triggered at 970 ms in Chromium and at
989.44 ms on WebKit. The five xianxia recipes still carry the 10 ms placeholder anchors until their mastered files exist.

The factory rulebook (HR-6.11) words `sync_anchor_ms` as "the visual time its transient lines up with"; the runtime reads it
as the transient's position in the file. The formula is the same in both; the runtime's wording is the one this spec uses.

## 7. Zero-GC compatibility of an asset

A pack is compatible when the runtime can play it with the factory's existing code paths:

- every cell a module names is in `atlas.cells` (a missing cell is SKF-110 at spawn, never a per-frame fallback);
- pivots live in the cell anchor, so the runtime swaps frames with `anchorMode: 'fold'`, never `anchor.set`;
- counts stay within the module limits (64 particles, 96 flipbook frames), fixed at spawn;
- no texture is created, cut or decoded during combat: everything is cut at load and admitted by the manager first.

## 8. Packs that miss their ceiling

A pack over its class ceiling is fixed in the bake (section 1). It is never added to an exception list, and the ceiling
is not raised for it; only the Founder & CTO changes a ceiling or grandfathers a released pack. No pack is open today
(section 1.1).

## 9. Hand-off checklist (packet B)

Attach each item with its evidence; an item without evidence is open.

- [ ] `<id>.vfxb` (or `<id>.skill.json` and its sheets), read back with `readSkillContainer` without an error.
- [ ] `checkRecipe` returns `[]`: `npm run check:skill-factory` with the recipe in `runtime/recipes/`.
- [ ] VRAM report: per page width, height, mipmaps, decoded bytes; total; class and ceiling; `checkSheetBytes` passes.
- [ ] Visual review on a dark and a light background: no halo, no broken particles, no torn glow, correct layer.
- [ ] `lenhon-sfx/1` manifest valid; measured transient anchors written into the recipe.
- [ ] Bake receipt: tool and version, camera, headings, padding, date, licence and provenance of every source.
- [ ] Not done: every check above that was not run, and why.
