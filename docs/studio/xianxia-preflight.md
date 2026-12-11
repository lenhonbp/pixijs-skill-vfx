# Le Nhon Studio: preflight and templates for a factory skill

Checklist before a skill played by the skill factory goes to review, and the files Devin and Dot copy. Architecture,
the five xianxia skills and the reasons for their numbers: [skill-factory.md](skill-factory.md). Gates and the verdict
format: [gates.md](gates.md). Asset delivery rules: [asset-handoff-spec.md](asset-handoff-spec.md).
Roles: names in this page (Devin, Dot, Claude Duet, the `devin` / `dot` owner tokens) are the role holders of
2026-12-11; read them as the roles in [roles.md](roles.md) ([agent-orchestration.md](agent-orchestration.md)). A factory skill needs no skill code: it is a recipe, a pack, sounds and a one-line gate
scenario.

## A. Preflight checklist

Tick every line with its evidence (a command's output, a JSON report, a receipt). A line without evidence is open.

### A1. Numbers (Founder & CTO)

- [ ] Beats, hit-stop, shake and audio events in the recipe are confirmed by the Founder & CTO. Until then the recipe's
      `notes` say "PROPOSAL" and the verdict cannot be Merge for a release.
- [ ] Hit-stop inside the tier band (light 40–60, heavy 80–110, ultimate 120–250 ms) and equal to `beats.hold`.
- [ ] Shake ≤ 12 px, 120–350 ms, easeOutQuad or easeOutCubic; it starts at the freeze release.
- [ ] Loadout written down: which skills can be resident together, each pair's decoded sum strictly below 45,000,000 B
      (Vạn Kiếm ≈ 25.6 MB leaves room for Kim Cang Hộ Thể only). A loadout larger than that is hosted with
      `loadResident` (skill-factory.md section 8): the equip screen preloads the first two, other skills load on demand.
- [ ] Every per-frame call path runs every frame: no function that is only called when a cast starts or ends sits on
      the frame path (skill-factory.md section 3 rule 8).

### A2. Dot (bakes and pack)

- [ ] Every `flipbook` module's cells baked at pitch 35.264°, yaw 45°; directional ones in the eight headings, named with
      `{dir}` = 000, 045 … 315; never rotated in the runtime to aim.
- [ ] Alpha-clipped, no halo on a dark and a light background (visual review).
- [ ] Every Dot cell named in a `particles` module (motes, sparks, shards, the Kim Cang bell) is in the pack.
- [ ] Packed pages ≤ 2048 px; decoded RGBA8 (W × H × 4 per page, × 4/3 with mips) written into `vram.pages`; total
      strictly below 45,000,000 B, within `vram.budgetBytes`, and at or below the pack's class ceiling (22,000,000 B
      standard, 26,000,000 B climax, named in `vram.class`; [asset-handoff-spec.md](asset-handoff-spec.md) section 1;
      SKF-053/055). Never added to an exception list.
- [ ] `.vfxb` built with `writeSkillContainer` (or the baker), its `atlas` block listing each cell's sheet, rectangle
      and pivot; `readSkillContainer` reads it back without SKF-113.
- [ ] Provenance and licence of every bake recorded (bake receipt).

### A3. Devin (runtime and gate)

- [ ] `checkRecipe(recipe)` returns `[]` (or `npm run check:skill-factory` passes with the recipe in
      `runtime/recipes/`).
- [ ] Spawned with the real pack textures and no `resolve` fallback: a missing cell throws SKF-110 at load.
- [ ] Gate scenario added (template C) and green at 1, 3 and 8 casts, default and `--flags whiff`:
      `npm run gate:zero-gc -- <name> --verbose --json test-artifacts/zero-gc-<name>.json`.
- [ ] Same scenario green on Chromium: `npm run gate:zero-gc -- <name> --browser --verbose` (needs
      `npx playwright install chromium`). Report the JSON with host, engine version, workload and window.
- [ ] Sounds: `lenhon-sfx/1` manifest valid (onset < 5 ms, −14 LUFS, true peak ≤ −1 dBTP); each cue's `syncAnchorMs`
      replaced by the transient position measured in the mastered file (the 10 ms placeholders go).
- [ ] The runtime is built with `webkit: isWebKitAudioClock()`; the sink calls `SfxVoices.trigger`, never
      `triggerAtVisual` (that would add the anchor and the 19.44 ms a second time).
- [ ] The game freezes actors while `frozen > 0` and applies `shake` to the camera only (no second shake from the pack).
- [ ] A15 Safari run recorded (device, iOS and WebKit version, workload, window, method) before any "zero-GC on A15"
      claim.

### A4. Review (Claude Duet)

- [ ] Diff read: no skill-specific code added to `runtime/src/skill-factory/` (a need for one is a factory change and
      gets its own review).
- [ ] Gate JSON and Chromium JSON attached; verdict record per Gate 3.

## B. Template: the recipe

Copy one of `runtime/recipes/xianxia/*.skill.json` (closest path kind) and change it. Minimal hybrid skeleton:

```json
{
  "format": "lenhon-skill", "version": 1,
  "id": "my-skill", "name": { "vi": "Tên Skill", "en": "Skill Name" },
  "element": "kim", "tier": "heavy",
  "beats": { "telegraph": 600, "release": 300, "hold": 90, "impact": 400, "dissipate": 700 },
  "hitStopMs": 90,
  "shake": { "ampPx": 6, "decayMs": 240, "ease": "quad" },
  "path": { "kind": "homing-bezier", "apexPx": 80, "bendPx": 40 },
  "casts": 4,
  "modules": [
    { "id": "trail", "type": "ribbon", "owner": "devin", "layer": "Actor_Socket", "beat": "release", "durationMs": 300,
      "socket": "path_head", "points": 20, "widthPx": 18, "source": "path", "blend": "add", "onHit": false },
    { "id": "flash", "type": "flash", "owner": "devin", "layer": "Screen_FX", "beat": "hold", "clock": "cast",
      "durationMs": 90, "socket": "viewport_center", "peak": 0.5 },
    { "id": "burst", "type": "flipbook", "owner": "dot", "layer": "Actor_Socket", "beat": "impact", "durationMs": 400,
      "socket": "target_chest", "kind": "impact-burst", "source": "blender-cycles", "fps": 30, "alphaClip": true,
      "blend": "add", "cells": ["my-skill/burst/{dir}/000", "my-skill/burst/{dir}/001"] }
  ],
  "audio": { "cues": [ { "id": "my-skill-hit", "event": "contact", "syncAnchorMs": 0 } ] },
  "vram": { "class": "standard", "budgetBytes": 22000000, "pages": [ { "id": "p0", "width": 2048, "height": 1024 } ] },
  "notes": ["PROPOSAL (Founder & CTO to confirm): ..."]
}
```

Notes on the fields that cause most rejections: hold-beat modules need `"clock": "cast"` (SKF-069); impact kinds
(`impact-burst`, `shockwave`, `ground-decal`, `smoke`, `lingering-burn`, `debris`, `climax-burst`) start on impact or
dissipate only (SKF-096); ground decals sit at a feet socket on `Ground_Decal` (SKF-068, SKF-097); ribbons are additive
(SKF-085).

## C. Template: the gate scenario

`runtime/test/zero-gc-scenarios/<name>.ts`, one line; the gate finds it by itself:

```ts
import { skillScenario } from './lib/skill-factory';
export default skillScenario('my-skill', 'runtime/recipes/my-skill.skill.json');
```

It counts `state.ts`, `runtime.ts`, `recipe.ts` and `zero-gc.ts` against 0.5 B/frame, casts 1, 3 and 8 with all eight
headings, and whiffs every third cast with `--flags whiff`. Until the pack exists it maps each cell name to a staged
Cự Kiếm or Vạn Kiếm cell; once the pack exists, load it in the scenario instead so the gate also proves the real cells.

## D. Template: hosting skills in a scene (Zero-GC)

`runtime/examples/xianxia-skill-host.ts` (`XianxiaSkillHost`) is the scene side, gated by the `xianxia-host` scenario
(two skills at once, cues sent to a sink). Use it as is:

```ts
import { Sprite } from 'pixi.js';
import { isWebKitAudioClock } from '../src/sfx-pool.js';
import { IN_CASTER_X, IN_CASTER_Y, IN_CONTACT_MS, IN_SEED, IN_TARGET_X, IN_TARGET_Y, IN_WHIFF } from '../src/skill-factory/index.js';
import { REQ_SKILL, REQ_STRIDE, XianxiaSkillHost } from './xianxia-skill-host.js';

// Load screen (allocates; never during play):
const host = new XianxiaSkillHost(16);
host.load([hoaPhuong, kimCang], { layers: [ground, actors, screenFx], textures, Sprite,
  webkit: isWebKitAudioClock(), sounds: sfxPool.ids, sink: sfxVoices });          // throws SKF-114 over 45,000,000 B
const HOA = host.index['hoa-phuong-lieu-nguyen'];

// Gameplay, inside your frame code (optimized), when a unit casts:
const o = host.requestCount++ * REQ_STRIDE, r = host.request;
r[o + REQ_SKILL] = HOA;
r[o + 1 + IN_CASTER_X] = cx; r[o + 1 + IN_CASTER_Y] = cy; r[o + 1 + IN_TARGET_X] = tx; r[o + 1 + IN_TARGET_Y] = ty;
r[o + 1 + IN_CONTACT_MS] = contactMs;   // gameplay contact on the cast clock, or NaN for the recipe's own
r[o + 1 + IN_WHIFF] = 0; r[o + 1 + IN_SEED] = castCounter;

// Every frame:
host.clock[0] = dtMs; host.clock[1] = presentedAudioTimeSeconds;
host.frame();
camera.x = baseX + host.shake[0]; camera.y = baseY + host.shake[1];
freezeActors(host.frozen > 0);
```

Loadout larger than 45,000,000 B decoded (the five skills together, or one with Vạn Kiếm): host it under the VRAM
residency instead of `load` (gated by `xianxia-host-residency`):

```ts
host.loadResident([loiKiem, bangPhong, hoaPhuong, kimCang, huKhong], { layers, Sprite, webkit: isWebKitAudioClock(),
  sounds: sfxPool.ids, sink: sfxVoices,
  reserve: { 'van-kiem': vanKiemDecodedBytes },               // other packs, counted before they decode
  loader: {
    async load(skill) {                                        // only this skill's sheets; called after its bytes are counted
      const { recipe, sheets } = readSkillContainer(await fetchArrayBuffer(skill.id), key);
      checkSheetBytes(recipe, sheets);                         // SKF-124 before any decode if a sheet is larger than planned
      return texturesFromAtlas(recipe, await decodeSheets(sheets));
    },
    unload(skill, textures) { destroySheetTextures(textures); }  // frees GPU textures and decoded copies
  } });
host.preload(['kim-cang-ho-the', 'hu-khong-pha']);            // equip screen, before combat
// In combat: a cast of a skill that is not resident is refused; host.notReady > 0 → show it as not ready.
```

Rules for the caller: write cast requests from code that runs every frame, not from a cold handler (a cold function
boxes every double it copies); check `host.requestCount < host.queueCapacity` before writing; `host.refused` counts casts
dropped because the skill's slots were full; zero the unused input columns (`IN_CASTER_H`, `IN_TARGET_H` default to
100 px when 0).

## E. What "done" means for a factory skill

Recipe confirmed (A1), pack and sounds delivered (A2, A3), Node and Chromium gate JSON green, A15 record attached, review
verdict Merge. Until the A15 record exists the skill is "zero-GC in V8 (Node/Chromium)", not "zero-GC on the A15".
