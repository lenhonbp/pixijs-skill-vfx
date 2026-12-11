# Le Nhon Studio: skill factory and the five xianxia skills

Architecture for spawning any skill from metadata (`lenhon-skill/1` recipe, as JSON or inside an LVFX `.vfxb`) with no
per-skill code, and the first five skills built on it. Owner: Claude Duet (architecture). Runtime: Devin. Bakes: Dot.
Written 2026-12-11 on branch `claude/project-thread-ji8v1m`.
Roles: names in this page (Devin, Dot, Claude Duet, the `devin` / `dot` owner tokens) are the role holders of
2026-12-11; read them as the roles in [roles.md](roles.md) ([agent-orchestration.md](agent-orchestration.md)).

**Status of the numbers.** Cự Kiếm (Climax) and Vạn Kiếm are the engine references. The Founder & CTO confirmed the
hit-stop, camera shake and VRAM plan of each of the five new skills on 2026-12-11. Still proposals: the beat lengths
(telegraph, release, impact, dissipate). Still placeholders: the 10 ms audio anchors, until the sound files exist. None
has been played by a designer or measured on an A15; the only measured figures are the allocation gate rows in
`benchmarks/zero-gc-xianxia.md` (Node V8, not Chromium, not A15).

## 1. What a skill is

A skill is one recipe file. The recipe lists **modules**; each module has one owner, fixed by its type:

| Module type | Owner | Drawn as | Typical use |
| --- | --- | --- | --- |
| `particles` | Devin | SpriteTable rows (Dot's small cells) | motes, sparks, embers, shards, orbiting gathers |
| `ribbon` | Devin | triangle-strip mesh, rebuilt in place | trails along the release path, orbit bands |
| `bolt` | Devin | triangle-strip mesh, midpoint displacement (depth ≤ 6, HR-3.7) | lightning, rift cuts, arcs |
| `ring` | Devin | triangle-strip mesh (ground plane squashed by 1/√3, or screen plane) | shockwaves, sigil rings, implosions |
| `flash` | Devin | one full-viewport sprite, Screen_FX | contact flash, void blackout |
| `flipbook` | Dot | SpriteTable rows, frames from the pack | impact bursts, shockwaves, decals, smoke, aura loops, the phoenix |

The validator enforces the split (`SKF-067`: a flipbook is Dot's, everything else is Devin's) and that every skill is
hybrid (`SKF-099`: at least one procedural and one baked module, HR-1). Dot's cells used by particles stay Dot's art;
the module is Devin's because Devin's code moves them.

Directional bakes put `{dir}` in their cell names; the compiler expands it to the eight headings (000, 045, … 315) and
the runtime picks the block from the cast's heading. Effects are never rotated to aim (pack format), except procedural
meshes, which are built along the heading.

## 2. Data flow

```
<id>.skill.json ─┐                                       load time (allocates, not gated)
<id>.vfxb ───────┴─ parseRecipe / readSkillContainer ─ checkRecipe (SKF-001…101) ─ compileRecipe ─ CompiledSkill
                                                                                                    │ typed arrays only
SkillFactory.register(recipe) ─ SkillFactory.spawn(id, options) ─ SkillRuntime ────────────────────┘
                                                     │ 3 SpriteTables (Ground_Decal, Actor_Socket, Screen_FX)
                                                     │ 1 mesh per strand per slot, fixed vertex buffers
per cast:   write runtime.input[IN_*] → runtime.cast()           (copies 9 doubles, nothing else)
per frame:  write runtime.dt[0] → runtime.advance()               (FramePasses, gated < 0.5 B/frame)
            read runtime.shake[0..1], runtime.frozenCount, runtime.cueSlots → SfxVoices.trigger
```

Files (`runtime/src/skill-factory/`):

| File | Holds | Runs |
| --- | --- | --- |
| `recipe.ts` | constants, recipe types, `checkRecipe` (stable codes `SKF-*`), `compileRecipe`, `scheduleCues` | load |
| `state.ts` | `SkillState`: the cast pool, clocks, sockets, path head, shake, cue table, the six kernels | per frame |
| `runtime.ts` | `SkillRuntime` (Pixi objects + passes), `SkillFactory` (registry) | per frame / load |
| `vfxb.ts` | recipe JSON and `.vfxb` reading, atlas cell cutting, container writing | load |

`state.ts` has no Pixi import, so the whole timeline is unit-tested in plain Node (`npm run check:skill-factory`).

## 3. Rules the factory follows (Zero-GC)

These are the helper's rules (`docs/zero-gc-pixi-helper.md`) applied once, so a skill author never meets them:

1. **Compile once.** Every module becomes a fixed row: 28 doubles (`P_*`) and 27 ints (`I_*`). Kernels read rows by
   integer offset; no module object is touched per frame.
2. **One kernel per module type**, one closure per module, built at spawn. Each pass calls one kernel, so every call
   site stays monomorphic.
3. **Sprites:** one `SpriteTable` per layer, `anchorMode: 'fold'`, rows created at spawn with their blend, tint and label.
   `SpriteTable.adopt` is **not** used: it is the path under the Vạn Kiếm polish fix, which has not passed Chromium yet.
4. **Meshes:** `MeshSimple` triangle strips with `autoUpdate = false`; the kernel rewrites the vertex `Float32Array` in
   place and marks it dirty; the flush region uploads dirty buffers and toggles `visible` on transitions only.
5. **Casts are rare, so `cast()` does no arithmetic.** A rarely called function runs unoptimized, where every double it
   computes is a heap number (7 to 32 B/frame measured before this rule). `cast()` only writes small integers and copies
   `input` with one `Float64Array.set`; heading, sockets, path, beats and the cue schedule are computed in the next
   `clock()`, which is hot and optimized.
6. **Fixed capacity.** `recipe.casts` (≤ 16) slots; a full runtime returns -1 from `cast()` and the game decides (HR-3.14).
7. **Hot regions:** every per-frame function is inside `zero-gc:begin/end` or `zero-gc:flush`; `npm run lint:zero-gc`
   checks them (no `new`, literals, closures, spreads, string building).
8. **No rare call from the frame.** A call that only runs when something happens (a cast ending) is too rare for
   TurboFan to inline into the frame, so it stays its own function and reaches its own optimizing compile late, at a
   random moment mid-session; the gate then sees that compile once inside the window. This was Lôi Kiếm Trảm's
   0.47–0.49 B/frame at 3 casts (one 3.4–3.5 KB event at `clock()`, after the 8-cast and 1-cast rows; `--trace-opt`
   showed `TimelinePool.release` compiled then, and `--trace-turbo-inlining` showed `clock` declining to inline it).
   The frame now calls `TimelinePool.releaseEnded()` every frame, also when nothing ended, and that releases the
   whole ended list inline (`IndexPool.releaseSlots`). Result: 0 B in every row, every order (section 6 of the
   benchmark). Same rule for any new per-frame code: put the rare branch inside a function that runs every frame.
   The same holds on the cast path itself, which is rare and runs in the interpreter: it must not *read* a double out of
   a typed array. `TimelinePool.spawn()` reads its duration and speed from `input`, and with V8's background compiler on
   those two reads were a heap number each on some processes' first run (48 B samples at `spawn`, 0.19–1.57 B/frame, gate
   `--chromium-like`; split into one function per statement, the samples moved to the two reads). `SkillState.cast()`
   now calls `TimelinePool.begin(PENDING_MS)`, which reads nothing; `setup()` writes the real duration, optimized.

## 4. Timing model

Two clocks per cast:

- **Cast clock** `tc`: real time since `cast()`. Hit-stop flashes (`clock: "cast"`) and the shake run on it.
- **Animation clock** `a`: telegraph runs 1:1; the release is stretched so it ends exactly at the gameplay contact
  (`IN_CONTACT_MS`, NaN = the recipe's nominal contact); the clock then **stops for `hitStopMs`**; impact and dissipate
  run 1:1 after it. Modules on the hold beat must use the cast clock (`SKF-069`), because the animation clock is frozen.

```
cast clock   0 ──── telegraph ──── release ──┬── hold (hit-stop) ──┬── impact ──── dissipate ── end
                                       contact (gameplay)    freeze release → shake starts
animation    0 ──── telegraph ──── release ──┴──────(stopped)──────┴── impact ──── dissipate
```

- `frozenCount` > 0 while any cast is in its hold: the game freezes actors for that time (one owner of the freeze).
- **Shake** starts at the freeze release, decays with easeOutQuad or easeOutCubic over `decayMs`, and the strongest live
  cast wins (no stacking, HR-3.9).
- **Whiff** (`IN_WHIFF = 1`, HR-6.15): no hold, no shake, no impact or contact cues; modules from the hold beat on are
  hidden unless they say `onHit: false`.
- **Audio** (HR-6.11 to 6.13): for each cue, `visual = event time + offsetMs` on the cast clock and
  `trigger = visual − syncAnchorMs (+ 19.44 ms when the runtime was built with webkit: true)`. The schedule is written
  once per cast into `runtime.cues` (two doubles per cue: visual, trigger); `cueSlots[0..cueSlotCount)` names the casts
  scheduled on the last frame. The game hands each to `SfxVoices.trigger` (pre-decoded `SfxBufferPool`). The offset is
  applied once, here; nothing else may add it again.

## 5. The recipe

Top level: `format "lenhon-skill"`, `version 1`, `id`, `name.vi`, `element`, `tier` (light / heavy / ultimate), `beats`
(telegraph, release, hold, impact, dissipate ms), `hitStopMs` (= `beats.hold`), `shake {ampPx, decayMs, ease}`, `path`
(`instant-beam`, `homing-bezier`, `ballistic`, `orbital`), `casts`, `skyPx`, `modules[]`, `audio.cues[]`, `vram
{budgetBytes, pages[]}`, optional `atlas {sheets, cells}` (in a `.vfxb`), `notes[]` (humans only).

Every module: `id`, `type`, `owner`, `layer` (`Ground_Decal` | `Actor_Socket` | `Screen_FX`, HR-6.9), `beat`, `startMs`,
`durationMs`, `clock`, `socket` (`caster_feet`, `caster_chest`, `target_feet`, `target_chest`, `viewport_center`,
`path_head`, `sky_above_target`), `offset`, `fadeIn`, `fadeOut`, `alpha`, `blend`, `tint`, `onHit`, plus its type's
fields (see `recipe.ts`).

Rules checked at load (a broken recipe never reaches a frame):

| Codes | Rule | Source |
| --- | --- | --- |
| SKF-010 to 013 | tier band of the hit-stop (light 40–60, heavy 80–110, ultimate 120–250 ms); `beats.hold = hitStopMs` | HR-3.11, HR-6.14 |
| SKF-020 to 023 | shake ≤ 12 px, 120–350 ms, quad or cubic, not longer than the cast | HR-3.8 |
| SKF-030, 031, 040 | path kind; casts 1–16 | HR-6.3, HR-3.14 |
| SKF-050 to 055 | pages ≤ 2048 px; decoded RGBA8 (× 4/3 with mips) **strictly below 45,000,000 B**, within the skill budget, and at or below the class ceiling: `vram.class` `standard` 22,000,000 B or `climax` 26,000,000 B (SKF-055); `vram.budgetBytes` at or below that ceiling (SKF-053) | Gate 2a, HR-4.6 |
| SKF-060 to 070 | unique ids, layer, beat, socket, owner by type, ground decals at a feet socket, hold-beat modules on the cast clock, fades | HR-1, HR-6.9 |
| SKF-080 to 099 | per-type limits (64 particles, 48 ribbon points, bolt depth 6 / 4 branches, 96 ring segments, 96 frames), additive ribbons, flipbooks alpha-clipped, impact kinds only on impact or dissipate, hybrid | HR-3.2, 3.7, 4.2, 4.3 |
| SKF-100, 101 | audio cue event and anchor | HR-6.11 |
| SKF-110 to 113 | missing texture for a cell at spawn, duplicate or unknown skill id, missing sheet in a `.vfxb` | load |
| SKF-114 | `XianxiaSkillHost.load`: the whole loadout is not below 45,000,000 B (use `loadResident`) | load |
| SKF-120 to 124 | residency: skill can never fit, reservation refused, count broken (bug), too many skills, sheet headers larger than the VRAM plan | load / event |

## 6. The five skills

Recipes: `runtime/recipes/xianxia/<id>.skill.json`. Each one below is the recipe as checked in (tables generated from
the JSON). Owner column: who builds it. For Dot, the cells listed per module are the bake list; for Devin, the module is
already played by the factory and needs no skill code, only tuning in the recipe.

### Lôi Kiếm Trảm (`loi-kiem-tram`)

Thunder Sword Slash. Element `loi`, tier `ultimate`, path `instant-beam`, built for 4 concurrent casts.

| Parameter | Value | Status |
| --- | --- | --- |
| Beats telegraph / release / hold / impact / dissipate | 900 / 80 / 130 / 420 / 560 ms (contact at 980 ms, cast 2090 ms) | proposal |
| Hit-stop | 130 ms (`ultimate` band 120-250 ms) | confirmed 2026-12-11 |
| Camera shake | 8 px, 220 ms, easeOutCubic, starts when the hit-stop releases, no stacking | confirmed 2026-12-11 |
| Audio cues | `loi-charge` on telegraph, `loi-crack` on release, `loi-thunder` on contact, `loi-rumble` on dissipate; trigger = visual − 10 ms anchor (+19.44 ms on WebKit) | anchor 10 ms is a placeholder until the WAV exists |
| Decoded VRAM | 2048×1024 + 2048×1024 + 1024×1024 RGBA8 = **20,971,520 B** (standard class, skill budget 22,000,000 B, studio limit < 45,000,000 B) | plan confirmed 2026-12-11; Dot's packed atlas decides |

| Module | Type | Owner | Layer | Beat | ms | Socket | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `charge-sigil` | flipbook | Dot | Ground_Decal | telegraph | 900 | `caster_feet` | charge-sigil, 12 f @ 24 fps, loop, alpha-clipped, add |
| `charge-sparks` | particles | Devin | Actor_Socket | telegraph | 200+700 | `caster_chest` | 18 × `orbit`, radius 70→18 px, Dot cells ×3; #a8b4ff |
| `sky-strike` | bolt | Devin | Actor_Socket | release | 380 | `sky_above_target` | to `target_chest`, depth 6, 3 branches, flicker 33 ms, 24 px; #a8b4ff; shows on a whiff |
| `sky-core` | bolt | Devin | Actor_Socket | release | 300 | `sky_above_target` | to `target_chest`, depth 5, 0 branches, flicker 33 ms, 8 px; #ffffff; shows on a whiff |
| `contact-flash` | flash | Devin | Screen_FX | hold | 96 | `viewport_center` | peak 0.8, add; #c8d0ff; cast clock |
| `socket-burst` | flipbook | Dot | Actor_Socket | impact | 400 | `target_chest` | impact-burst, 12 f × 8 headings @ 30 fps, alpha-clipped, add |
| `ground-shock` | ring | Devin | Ground_Decal | impact | 360 | `target_feet` | 64 seg, radius 24→230 px; #3a2aaa |
| `scorch` | flipbook | Dot | Ground_Decal | impact | 980 | `target_feet` | ground-decal, 6 f @ 12 fps, alpha-clipped, normal |
| `residual-arcs` | bolt | Devin | Actor_Socket | dissipate | 520 | `target_chest` | to `target_feet`, depth 4, 2 branches, flicker 50 ms, 6 px; #a8b4ff |

### Băng Phong Tuyệt Vực (`bang-phong-tuyet-vuc`)

Frozen Abyss Gale. Element `bang`, tier `ultimate`, path `ballistic`, apexPx 140, launchHeightPx 20, built for 4 concurrent casts.

| Parameter | Value | Status |
| --- | --- | --- |
| Beats telegraph / release / hold / impact / dissipate | 1000 / 420 / 180 / 520 / 900 ms (contact at 1420 ms, cast 3020 ms) | proposal |
| Hit-stop | 180 ms (`ultimate` band 120-250 ms) | confirmed 2026-12-11 |
| Camera shake | 6 px, 300 ms, easeOutQuad, starts when the hit-stop releases, no stacking | confirmed 2026-12-11 |
| Audio cues | `bang-gather` on telegraph, `bang-throw` on release, `bang-shatter` on contact, `bang-creak` on dissipate; trigger = visual − 10 ms anchor (+19.44 ms on WebKit) | anchor 10 ms is a placeholder until the WAV exists |
| Decoded VRAM | 2048×1024 + 2048×1024 + 1024×1024 RGBA8 = **20,971,520 B** (standard class, skill budget 22,000,000 B, studio limit < 45,000,000 B) | plan confirmed 2026-12-11; Dot's packed atlas decides |

| Module | Type | Owner | Layer | Beat | ms | Socket | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frost-circle` | ring | Devin | Ground_Decal | telegraph | 1000 | `target_feet` | 72 seg, radius 260→150 px; #a5f3fc; shows on a whiff |
| `gale-motes` | particles | Devin | Actor_Socket | telegraph | 300+700 | `caster_chest` | 20 × `orbit`, radius 90→24 px, Dot cells ×2; #a5f3fc |
| `orb-trail` | ribbon | Devin | Actor_Socket | release | 420 | `path_head` | 20 pts, 26 px, source path; #a5f3fc; shows on a whiff |
| `orb-core` | particles | Devin | Actor_Socket | release | 420 | `path_head` | 1 × `fixed`, radius 0→0 px, Dot cells ×4; shows on a whiff |
| `contact-flash` | flash | Devin | Screen_FX | hold | 120 | `viewport_center` | peak 0.6, add; #d9ffff; cast clock |
| `shatter` | flipbook | Dot | Actor_Socket | impact | 500 | `target_chest` | shockwave, 14 f × 8 headings @ 28 fps, alpha-clipped, add |
| `ice-spikes` | particles | Devin | Actor_Socket | impact | 1100 | `target_feet` | 12 × `burst`, radius 20→120 px, Dot cells ×4 |
| `frost-decal` | flipbook | Dot | Ground_Decal | impact | 1400 | `target_feet` | ground-decal, 8 f @ 12 fps, alpha-clipped, normal |
| `cold-mist` | flipbook | Dot | Actor_Socket | dissipate | 880 | `target_feet` | smoke, 16 f @ 18 fps, alpha-clipped, normal |

### Hỏa Phượng Liêu Nguyên (`hoa-phuong-lieu-nguyen`)

Phoenix Prairie Blaze. Element `hoa`, tier `ultimate`, path `homing-bezier`, apexPx 120, bendPx 90, launchHeightPx 30, built for 4 concurrent casts.

| Parameter | Value | Status |
| --- | --- | --- |
| Beats telegraph / release / hold / impact / dissipate | 800 / 640 / 160 / 480 / 1000 ms (contact at 1440 ms, cast 3080 ms) | proposal |
| Hit-stop | 160 ms (`ultimate` band 120-250 ms) | confirmed 2026-12-11 |
| Camera shake | 9 px, 280 ms, easeOutCubic, starts when the hit-stop releases, no stacking | confirmed 2026-12-11 |
| Audio cues | `hoa-gather` on telegraph, `hoa-cry` on release, `hoa-blast` on contact, `hoa-crackle` on dissipate; trigger = visual − 10 ms anchor (+19.44 ms on WebKit) | anchor 10 ms is a placeholder until the WAV exists |
| Decoded VRAM | 2048×1024 + 2048×1024 + 1024×1024 + 512×512 RGBA8 = **22,020,096 B** (climax class, skill budget 26,000,000 B, studio limit < 45,000,000 B) | plan confirmed 2026-12-11; Dot's packed atlas decides |

| Module | Type | Owner | Layer | Beat | ms | Socket | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ember-gather` | particles | Devin | Actor_Socket | telegraph | 800 | `caster_feet` | 24 × `rise`, radius 80→20 px, Dot cells ×3; #ff7a1a |
| `wing-trail` | ribbon | Devin | Actor_Socket | release | 640 | `path_head` | 28 pts, 34 px, source path; #ff7a1a; shows on a whiff |
| `core-trail` | ribbon | Devin | Actor_Socket | release | 640 | `path_head` | 20 pts, 12 px, source path; #fff3c4; shows on a whiff |
| `phoenix` | flipbook | Dot | Actor_Socket | release | 640 | `path_head` | socket-loop, 12 f × 8 headings @ 24 fps, loop, alpha-clipped, add; shows on a whiff |
| `contact-flash` | flash | Devin | Screen_FX | hold | 110 | `viewport_center` | peak 0.7, add; #fff3c4; cast clock |
| `sphere-shock` | flipbook | Dot | Actor_Socket | impact | 460 | `target_chest` | shockwave, 12 f @ 26 fps, alpha-clipped, add |
| `fire-ring` | ring | Devin | Ground_Decal | impact | 520 | `target_feet` | 72 seg, radius 30→260 px; #ff7a1a |
| `burn-decal` | flipbook | Dot | Ground_Decal | impact | 1450 | `target_feet` | lingering-burn, 10 f @ 10 fps, loop, alpha-clipped, normal |
| `smoke` | flipbook | Dot | Actor_Socket | dissipate | 980 | `target_feet` | smoke, 16 f @ 16 fps, alpha-clipped, normal |
| `ember-rise` | particles | Devin | Actor_Socket | impact | 1300 | `target_feet` | 28 × `rise`, radius 30→150 px, Dot cells ×3; #ff7a1a |

### Kim Cang Hộ Thể (`kim-cang-ho-the`)

Vajra Body Guard. Element `kim`, tier `light`, path `instant-beam`, built for 8 concurrent casts.

| Parameter | Value | Status |
| --- | --- | --- |
| Beats telegraph / release / hold / impact / dissipate | 500 / 260 / 50 / 300 / 1500 ms (contact at 760 ms, cast 2610 ms) | proposal |
| Hit-stop | 50 ms (`light` band 40-60 ms) | confirmed 2026-12-11 |
| Camera shake | 4 px, 150 ms, easeOutQuad, starts when the hit-stop releases, no stacking | confirmed 2026-12-11 |
| Audio cues | `kim-chant` on telegraph, `kim-bell` on contact, `kim-hum` on impact; trigger = visual − 10 ms anchor (+19.44 ms on WebKit) | anchor 10 ms is a placeholder until the WAV exists |
| Decoded VRAM | 2048×1024 + 1024×1024 RGBA8 = **12,582,912 B** (standard class, skill budget 22,000,000 B, studio limit < 45,000,000 B) | plan confirmed 2026-12-11; Dot's packed atlas decides |

| Module | Type | Owner | Layer | Beat | ms | Socket | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `vajra-sigil` | flipbook | Dot | Ground_Decal | telegraph | 760 | `caster_feet` | charge-sigil, 10 f @ 20 fps, loop, alpha-clipped, add |
| `bell-drop` | particles | Devin | Actor_Socket | release | 260 | `caster_feet` | 1 × `fall`, radius 0→0 px, Dot cells ×1; shows on a whiff |
| `contact-flash` | flash | Devin | Screen_FX | hold | 60 | `viewport_center` | peak 0.35, add; #ffe08a; cast clock |
| `bell-ring` | ring | Devin | Ground_Decal | impact | 300 | `caster_feet` | 64 seg, radius 40→170 px; #ffe08a |
| `sparks` | particles | Devin | Actor_Socket | impact | 300 | `caster_feet` | 16 × `burst`, radius 50→140 px, Dot cells ×2; #ffe08a |
| `bell-aura` | flipbook | Dot | Actor_Socket | impact | 1800 | `caster_feet` | aura-loop, 16 f @ 16 fps, loop, alpha-clipped, add |
| `guard-orbit` | ribbon | Devin | Actor_Socket | impact | 1800 | `caster_feet` | 24 pts, 10 px, source orbit; #ffe08a |

### Hư Không Phá (`hu-khong-pha`)

Void Breaker. Element `phong`, tier `ultimate`, path `instant-beam`, built for 4 concurrent casts.

| Parameter | Value | Status |
| --- | --- | --- |
| Beats telegraph / release / hold / impact / dissipate | 1100 / 200 / 220 / 560 / 900 ms (contact at 1300 ms, cast 2980 ms) | proposal |
| Hit-stop | 220 ms (`ultimate` band 120-250 ms) | confirmed 2026-12-11 |
| Camera shake | 11 px, 340 ms, easeOutCubic, starts when the hit-stop releases, no stacking | confirmed 2026-12-11 |
| Audio cues | `hu-suck` on telegraph, `hu-cut` on release, `hu-silence-break` on impact, `hu-tail` on dissipate; trigger = visual − 10 ms anchor (+19.44 ms on WebKit) | anchor 10 ms is a placeholder until the WAV exists |
| Decoded VRAM | 2048×1024 + 2048×1024 + 1024×1024 RGBA8 = **20,971,520 B** (standard class, skill budget 22,000,000 B, studio limit < 45,000,000 B) | plan confirmed 2026-12-11; Dot's packed atlas decides |

| Module | Type | Owner | Layer | Beat | ms | Socket | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `vacuum-vortex` | particles | Devin | Actor_Socket | telegraph | 150+950 | `target_chest` | 32 × `orbit`, radius 240→16 px, Dot cells ×3; #c0c0ff; shows on a whiff |
| `implode-ring` | ring | Devin | Ground_Decal | telegraph | 300+800 | `target_feet` | 64 seg, radius 280→30 px; #692dff; shows on a whiff |
| `rift-cut` | bolt | Devin | Actor_Socket | release | 420 | `caster_chest` | to `target_chest`, depth 4, 4 branches, flicker 66 ms, 10 px; #ffffff; shows on a whiff |
| `void-blackout` | flash | Devin | Screen_FX | hold | 220 | `viewport_center` | peak 0.55, normal; #0a0e14; cast clock |
| `void-shatter` | flipbook | Dot | Actor_Socket | impact | 540 | `target_chest` | impact-burst, 14 f × 8 headings @ 26 fps, alpha-clipped, add |
| `space-wave` | ring | Devin | Actor_Socket | impact | 420 | `target_chest` | 72 seg, radius 20→320 px, screen plane; #c0c0ff |
| `glass-shards` | particles | Devin | Actor_Socket | impact | 900 | `target_chest` | 24 × `burst`, radius 10→200 px, Dot cells ×4 |
| `void-smoke` | flipbook | Dot | Actor_Socket | dissipate | 880 | `target_chest` | smoke, 16 f @ 18 fps, alpha-clipped, normal |


### Why these numbers (hit-stop and shake confirmed 2026-12-11)

References: Vạn Kiếm hit-stop 150 ms (`VK_HIT_STOP_MS`), shake about 5 px × scale over 320 ms; Cự Kiếm public release
hit-stop 120 ms (`runtime/README.md`); runtime ceiling `MAX_HIT_STOP_MS` 250 ms; SFX onset tolerance < 5 ms.

| Skill | Hit-stop | Shake | Reason |
| --- | --- | --- | --- |
| Lôi Kiếm Trảm | 130 ms (ultimate) | 8 px / 220 ms cubic | Lightning reads as instant: a short freeze just above Cự Kiếm (120), a sharp, short shake. Release 80 ms so the strike lands two frames after the sky opens. |
| Băng Phong Tuyệt Vực | 180 ms (ultimate) | 6 px / 300 ms quad | Freezing is the theme: a longer hold than Vạn Kiếm (150) sells the shatter; a soft, slow shake because ice cracks rather than explodes. |
| Hỏa Phượng Liêu Nguyên | 160 ms (ultimate) | 9 px / 280 ms cubic | Heaviest fire hit, between Vạn Kiếm and Băng Phong; the long release (640 ms) lets the phoenix fly its curve. |
| Kim Cang Hộ Thể | 50 ms (light) | 4 px / 150 ms quad | A guard, not an attack: the bell landing on the caster should be felt, not stop the fight. Light band 40–60. |
| Hư Không Phá | 220 ms (ultimate) | 11 px / 340 ms cubic | The finisher: the longest freeze and the largest shake of the set, both still under the rulebook ceilings (250 ms, 12 px, 350 ms). The screen goes dark during the hold and the impact cue is on the freeze release. |

Audio: every cue uses `syncAnchorMs` 10 ms as a placeholder until the WAV exists; the real anchor is the transient's
position in the mastered file and replaces it then. With the default anchor the contact sound triggers 10 ms before the
visual contact, plus 19.44 ms on WebKit.

### VRAM and loadout

| Skill | Pages | Decoded RGBA8 |
| --- | --- | --- |
| Lôi Kiếm Trảm | 2048×1024, 2048×1024, 1024×1024 | 20,971,520 B |
| Băng Phong Tuyệt Vực | 2048×1024, 2048×1024, 1024×1024 | 20,971,520 B |
| Hỏa Phượng Liêu Nguyên | 2048×1024, 2048×1024, 1024×1024, 512×512 | 22,020,096 B |
| Kim Cang Hộ Thể | 2048×1024, 1024×1024 | 12,582,912 B |
| Hư Không Phá | 2048×1024, 2048×1024, 1024×1024 | 20,971,520 B |

- Each recipe names its VRAM class (`vram.class`) and budgets that class's ceiling: **22,000,000 B** standard
  (Lôi Kiếm Trảm, Băng Phong Tuyệt Vực, Kim Cang Hộ Thể, Hư Không Phá), **26,000,000 B** climax (Hỏa Phượng Liêu
  Nguyên). By their decoded plans, **any two of the five can be resident at
  once** under 45,000,000 B (largest pair: Hỏa Phượng + any 20.97 M skill = 42,991,616 B). A test holds this.
- **Vạn Kiếm is about 24.4 MiB (≈ 25.6 MB decoded, van-kiem audit).** With Vạn Kiếm resident, only Kim Cang Hộ Thể fits
  beside it (≈ 38.2 MB); any other new skill takes the pair over 45,000,000 B. A loadout with Vạn Kiếm and an ultimate
  needs one of them evicted first, or a smaller Vạn Kiếm pack. This is a design decision for the Founder & CTO.
- **No three of the five fit at once** (smallest three: 12.58 + 20.97 + 20.97 = 54.5 MB). A combo of a third skill
  therefore waits for one of the two resident skills to go idle and release: section 8 does this without ever going
  over the ceiling. Three resident together would need packs under 15,000,000 B each; the Founder & CTO decided on
  2026-12-11 not to ask the art for that: concurrency is the `VramManager`'s job ([asset-handoff-spec.md](asset-handoff-spec.md),
  section 2).
- Per-pack ceilings (Founder & CTO, 2026-12-11): at most 22,000,000 B for a standard skill, at most 26,000,000 B for a
  climax / ultimate skill ([asset-handoff-spec.md](asset-handoff-spec.md), section 1). `checkRecipe` enforces them:
  `vram.class` is required (SKF-055), the decoded plan must be at or below the class ceiling (SKF-055) and
  `vram.budgetBytes` at or below it (SKF-053). Hỏa Phượng Liêu Nguyên (22,020,096 B) is climax class (Founder & CTO,
  2026-12-11), the other four are standard. Vạn Kiếm Trảm Ma v3 (≈ 25,600,000 B) is not a recipe; it is climax class
  (`VAN_KIEM_VRAM_CLASS`), held to 26,000,000 B. At the ceilings a climax pack and a standard pack together are
  48,000,000 B, over the global ceiling, so the `VramManager` evicts or queues them (section 8).
- The plans assume no mipmaps (mips add a third). The figure that counts is Dot's packed atlas, checked with the pack
  tools; the recipe's `vram.pages` must be updated to the real pages, and `SKF-052` to `SKF-055` then gate it at load.

### What is not decided or not done

- Dot's bakes do not exist yet. The gate scenarios map every cell name to a staged Cự Kiếm or Vạn Kiếm cell, so the
  allocation figures are the factory's own; the GPU cost and the look are placeholders.
- Sound files do not exist; the 10 ms anchors are placeholders (above).
- Chromium (`--browser`) and A15 Safari runs of these scenarios have not been done (`benchmarks/zero-gc-xianxia.md`).
- `runtime/src/index.ts` does not export the factory yet: whether it ships in the public package is a release decision.

## 7. Templates

The preflight checklist and the copy-and-fill templates for Devin and Dot are in
[xianxia-preflight.md](xianxia-preflight.md): the recipe skeleton, the one-line gate scenario, and the scene host
(`runtime/examples/xianxia-skill-host.ts`, gated as `xianxia-host`) that queues casts, advances every skill, merges the
shake and freeze, and sends the audio cues. A sixth skill is a new recipe file plus a one-line gate scenario; no runtime
code. Measured allocation: [benchmarks/zero-gc-xianxia.md](../../benchmarks/zero-gc-xianxia.md).

## 8. VRAM residency for chain casts

`runtime/src/skill-factory/residency.ts` (`VramResidency`), used by `XianxiaSkillHost.loadResident`. Goal: when the
player chains skills, the decoded RGBA8 total of everything resident stays strictly below 45,000,000 B (Gate 2a, the
A15 Safari jetsam ceiling) at every moment, without a decode inside a combat frame.

1. **Count before decode.** A skill's bytes (its recipe's `vram.pages`: width × height × 4, × 4/3 with mips) are
   counted when its load starts, not when it finishes. A load starts only if `counted + bytes < 45,000,000`. Two loads
   in flight therefore can never overshoot together.
2. **Check the files before decode.** `checkSheetBytes(recipe, sheets)` reads each sheet's size from its PNG or WebP
   header and refuses (SKF-124) a container whose sheets decode to more than the plan, so a mislabeled bake can never
   decode past the count.
3. **Make room from idle skills only.** When a skill is wanted and does not fit, the residency unloads resident skills
   that have had no live cast for `minIdleFrames` (default 30, 0.5 s), least recently cast first. A skill with a live
   cast, or one still loading, is never unloaded: its sprites hold the textures.
4. **Freed bytes count until the GPU is done.** WebGL frees a deleted texture only after the frames in flight that use it.
   An unloaded skill's bytes stay counted for `releaseFrames` (default 3) more frames before a new load may use them.
   Three frames is an assumption; the A15 run checks it with the Web Inspector memory timeline.
5. **A cast of a skill that is not resident is refused, never waited on.** `frame()` counts it in `notReady` (show it
   like a cooldown) and flags the skill as wanted. The residency starts its load as soon as rule 3 finds room.
   A skill that cannot fit even with every skill unloaded (next to an external reservation) is refused for good:
   `REQ_NEVER`.
6. **Other packs are reserved by name** before they decode: `reserve('van-kiem', bytes)` (e.g. ≈ 25.6 MB). With Vạn Kiếm
   reserved, only Kim Cang Hộ Thể can load; the other four are `REQ_NEVER`.
7. **Per frame it allocates nothing.** `VramResidency.frame()` reads live counts and stamps integers in typed arrays;
   loads and unloads happen on events (equip, a refused cast, a cast ending while a skill waits) and allocate then,
   like any load. Gated by the `xianxia-host-residency` scenario (two skills resident, a third pressed every frame and
   refused): 0 B in every row (benchmark).

Equip screen: `host.preload(['kim-cang-ho-the', 'hu-khong-pha'])` makes the first two resident before combat. With the
current budgets (section 6), a third skill in a combo is refused for about `minIdleFrames + releaseFrames` frames plus
its decode after one of the two goes idle. That delay is the cost of the 45,000,000 B ceiling with 21–22 MB packs.

Proof in `runtime/test/skill-residency.test.mjs` (`npm run check:skill-factory`): a 6,000-frame chain-cast simulation
over the five skills (four seeds, random casts, loads that take 1 to 20 frames, the GPU freeing 3 frames late) checks
every frame that the bytes physically decoded never reach the count and the count never reaches 45,000,000 B, and that
no skill is unloaded under a live cast. A control run with `releaseFrames: 0` fails that check, so the test can fail.
