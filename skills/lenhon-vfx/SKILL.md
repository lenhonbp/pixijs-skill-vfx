---
name: lenhon-vfx
description: Add Lenhon's free 2.5D skill effects (Giant Sword, Myriad Swords, Thunder God Descent, Next-Gen 4-phase skills and more) to a PixiJS v7 or v8 game with the MIT @lenhonbp/pixijs-vfx-runtime. Use when the user wants spell, skill, hit or combat VFX in a PixiJS project, or asks to wire up a Lenhon `.vfxb` pack.
license: MIT
---

# Lenhon VFX for PixiJS

This skill integrates **existing baked packs** into a PixiJS game. It does not
author new effects: each `.vfxb` file is a finished, self-contained effect
(sprite sheets + timing + cues) that the runtime plays. Preview every effect at
https://vfx.lenhon.dev/ before choosing.

## Workflow

1. **Check the project.** Find the PixiJS version in `package.json` (`pixi.js`
   7.x or 8.x are supported) and the static assets directory (`public/` for
   Vite, Next.js and CRA; otherwise wherever the game serves files from).
2. **Install the runtime.**
   ```sh
   npm install @lenhonbp/pixijs-vfx-runtime
   ```
   `pixi.js` is a peer dependency; do not add a second copy.
3. **Choose an effect** from https://vfx.lenhon.dev/ and download its kit or
   direction bundle from the showcase. For compatible `.vfxb` pack indexes, the
   bundled fetch script also supports downloading by ID:
   ```sh
   node <this-skill-dir>/scripts/fetch-packs.mjs --list --source <index-base-url>
   node <this-skill-dir>/scripts/fetch-packs.mjs <pack-id> --out public/vfx --source <index-base-url>
   ```
4. **Create one player** after the Pixi application exists, and load packs once
   (at startup or before a fight), not on every cast.
5. **Play at ground positions.** `from` and `to` are the caster's and target's
   feet, in the coordinate space of `parent` (default `app.stage`).
6. **Clean up** with `vfx.unload(id)` for packs a scene no longer needs and
   `vfx.destroy()` when the game or scene is torn down.

## Minimal integration (v3 instanced packs — `cu-kiem` & Next-Gen)

All active downloadable `.vfxb` packs in the showcase (`cu-kiem` and the 5 Next-Gen R2 skills) are **v3 instanced packs** (`lenhon-vfx-instanced`). Load them with `InstancedPack` and drive playback with `InstancedPlayback` (do **not** pass v3 instanced packs to `VfxPlayer.create`, which validates v1 baked-atlas manifests only):

```ts
import { Application, Container } from 'pixi.js';
import { InstancedPack, InstancedPlayback } from '@lenhonbp/pixijs-vfx-runtime';

const app = new Application();
await app.init({ width: 1280, height: 720 }); // Pixi v7: new Application({ ... })

const under = new Container(); // ground layer behind characters
const over = new Container();  // aerial/foreground layer in front of characters
app.stage.addChild(under, world, over);

const pack = await InstancedPack.load('vfx/cu-kiem.vfxb'); // single-direction .vfxb
// For multi-direction Next-Gen R2 bundles, fetch the direction's byte range (offset..offset+bytes-1
// from showcase/src/next-gen-catalog.json) and decode with InstancedPack.fromBuffer(slice).

const playback = new InstancedPlayback(pack, {
  caster: hero.position,
  target: enemy.position,
  under,
  over,
});
let elapsedMs = 0;
const tick = () => {
  elapsedMs += app.ticker.deltaMS; // works on both Pixi v7 and v8
  if (!playback.update(elapsedMs)) {
    app.ticker.remove(tick);
    playback.destroy();
  }
};
app.ticker.add(tick);
```

## V1 baked-atlas integration (`VfxPlayer`)

For external or custom **v1 baked-atlas** `.vfxb` packs (`format: "lenhon-vfx", version: 1`), use `VfxPlayer`:

```ts
import { VfxPlayer } from '@lenhonbp/pixijs-vfx-runtime';

const vfx = await VfxPlayer.create(app, { packs: ['vfx/<v1-pack-id>.vfxb'] });
vfx.play('<v1-pack-id>', { from: hero.position, to: enemy.position });
```

Choose the mobile file on small or high-DPR screens when a v1 pack provides one:

```ts
const mobile = matchMedia('(max-width: 720px)').matches;
const pack = (id: string) => `vfx/${id}${mobile ? '.m' : ''}.vfxb`;
await vfx.load([pack('<v1-pack-id>')]);
```

## Gameplay hooks

```ts
const vfx = await VfxPlayer.create(app, {
  packs: ['vfx/<pack-id>.vfxb'],
  shake: { target: world }, // optional camera shake on the given container
  hitstop: true,            // optional freeze-frame on impact cues
});
vfx.on('cue', cue => {
  if (cue.type === 'sound') sfx.play(cue.id); // the runtime never creates audio
  if (cue.type === 'hit') flashTarget();      // visual contact; keep damage server/game authoritative
});

const handle = vfx.play('<pack-id>', { from: home, to: enemy.position, parent: world, zIndex: 10 });
app.ticker.add(() => {
  const pose = handle.pose('caster'); // dashes and flight baked into the effect; null if none
  if (pose) hero.position.set(home.x + pose.x, home.y + pose.y - pose.lift);
});
await handle.finished;
```

Other `play` options: `speed` (default 1), `loop` (repeat until `handle.stop()`),
`zIndex` (needs `parent.sortableChildren = true`), `fitDistance` (stretch the baked horizontal distance to the real caster–target
gap), `groundSquash` (your camera's ground y / screen y; default from the pack).
Effects mirror automatically when the target is left of the caster.

### Any direction (3D / 2.5D)

Directional packs come as a family: `<id>.vfxb` (cast right), `<id>@45.vfxb`
(down-right), `<id>@90.vfxb` (down), `<id>@-45.vfxb` (up-right), `<id>@-90.vfxb`
(up); mobile adds `.m` before `.vfxb`. Left-hand casts mirror these. Load the
direction a cast needs under the same id; `play` picks the nearest loaded one
for the real caster–target ground angle and corrects the rest. `packDirection(from, to)`
returns which file a cast needs. Instanced and Next-Gen bundles bake all eight
ground directions (0, 45, 90, 135, 180, 225, 270, 315 degrees) without mirroring.
`vfx.getManifest(id)` returns duration and cues for syncing animations;
`vfx.stats()` reports active plays, pooled sprites, loaded packs and resident
texture bytes. A player keeps one direction of each skill in GPU memory by
default: loading another evicts the least recently used one
(`new VfxPlayer(app, { maxResidentDirections: 2 })` keeps two).
`vfx.unload('id@90')` frees one direction, `vfx.unload('id')` all of them.

## Pitfalls

- Pass **ground points** (feet), never head or sprite-center positions.
- Pixi v8 needs `await app.init(...)` before creating the player.
- Serve packs over HTTP(S). Cross-origin hosting needs CORS headers.
- Keep an opaque Pixi background (draw the game background inside Pixi). A
  transparent canvas over HTML can show dark boxes around additive glow.
- An id is loaded once; `unload(id)` before loading a replacement file for it.
- `.vfxb` files are lightly scrambled against casual scraping. Do not try to
  decode, edit or re-export them; play them through the runtime.

## Active Free collection

| Id | Name (EN / VI) | Element | Category | Format |
|---|---|---|---|---|
| `cu-kiem` | Giant Sword / Cự Kiếm | kim | aoe | Instanced LVFX v3 |
| `hoa-long-pha-thien` | Fire Dragon Sky-Shatter / Hỏa Long Phá Thiên | hoa | attack | Next-Gen 4-Phase LVFX |
| `loi-than-giang-the-nextgen` | Thunder God Descent / Lôi Thần Giáng Thế (Next-Gen) | loi | aoe | Next-Gen 4-Phase LVFX |
| `bang-phong-kiem-vu` | Frostwind Sword Dance / Băng Phong Kiếm Vũ | thuy | aoe | Next-Gen 4-Phase LVFX |
| `kim-chung-tran-ma` | Golden Bell Demon-Seal / Kim Chung Trấn Ma | kim | buff | Next-Gen 4-Phase LVFX |
| `phong-loi-than-kich` | Wind-Thunder God Strike / Phong Lôi Thần Kích | phong | attack | Next-Gen 4-Phase LVFX |
| `van-kiem-tram-ma` | Myriad Swords / Vạn Kiếm Trảm Ma | kim | aoe | Staged preview |
| `loi-than-giang-the` | Thunder God Descent / Lôi Thần Giáng Thế | loi | aoe | V23 SkillSpec v2 |
| `han-bang-kiem-tran` | Frost Sword Formation / Hàn Băng Kiếm Trận | thuy | aoe | V23 SkillSpec v2 |
| `xich-viem-doat-menh` | Scarlet Flame Soul-Reaver / Xích Viêm Đoạt Mệnh | hoa | attack | V23 SkillSpec v2 |

The runtime and free packs are MIT and may be used commercially; keep the
copyright and license notice. The showcase's character artwork is not part of
the packs.
