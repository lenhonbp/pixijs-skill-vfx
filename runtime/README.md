# @lenhonbp/pixijs-vfx-runtime

Free forever, MIT. A small, zero-runtime-dependency atlas player for PixiJS **7 and 8**.
Commercial use welcome; keep the MIT copyright and license notice in copies of the runtime.
It plays baked effects; it does not import or require the procedural kit.

## Install

```sh
npm install @lenhonbp/pixijs-vfx-runtime pixi.js
```

To try unreleased changes, build this directory with `npm run build` and install
it locally with `npm install /path/to/pixijs-skill-vfx/runtime`. Install dev tools
from the repository root first. Packs can be downloaded per skill from the
[showcase](https://vfx.lenhon.dev/) or with the
[agent skill's fetch script](https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/skills/lenhon-vfx/SKILL.md).
Serve packs over HTTP(S); cross-origin sheets must permit CORS.
For black-backed additive atlases, use an opaque application background (the
Pixi default). A transparent WebGL canvas can accumulate opaque alpha in the
additive region when composited over HTML; put the game background inside Pixi.

```ts
import { VfxPlayer } from '@lenhonbp/pixijs-vfx-runtime';

const vfx = await VfxPlayer.create(app, { packs: ['packs/free/hoa-fireball.vfxb'] });
vfx.play('hoa-fireball', { from: caster, to: target });
```

`caster` and `target` expose `{ x, y }` **ground positions**, in the coordinate
space of the playback parent. Do not use a character's head position. With Pixi
v8, await `app.init(...)` first; v7 uses `new Application(options)`. The player
handles rectangle textures, blend constants and ticker differences internally.

## API

- `VfxPlayer.create(app, options?)` → `Promise<VfxPlayer>`; loads `options.packs`.
  `new VfxPlayer(app, options?)` is also available for explicit loading.
  - `maxResidentDirections`: baked directions of one skill kept in GPU memory,
    default 1. Loading another direction of a skill at the limit evicts its least
    recently loaded or played direction: its plays stop and its atlas textures are
    destroyed. Use 2 to cross-fade between directions, `Infinity` to keep them all.
  - `groundDissolve`: `{ filter: GroundDissolveFilter, ms?, edgeWidth?, edgeColor?, edgeIntensity?, noiseScale?, maskFalloff?, maskSquash? }` erodes expiring ground decals along noise
    (see [Ground dissolve](#ground-dissolve)). Off by default.
- `load(url | url[])` → `Promise<void>` accepts `.vfx.json` and `.vfxb`, including
  default-scrambled and unscrambled containers. Concurrent identical URLs share
  loading work. A loaded pack ID is not replaced; unload first to replace it.
  Failures reject; failed loads can be retried.
- `play(id, options)` → `{ stop(), finished: Promise<void> }`. `finished` resolves
  on natural completion, stop, unload or destroy. Missing IDs/invalid speed throw.
  - `from` (required), `to` (optional): live ground points, read every update.
  - `parent`: container, defaults to `app.stage`.
  - `zIndex`: effect-root depth; enable `parent.sortableChildren` to use sorting.
  - `speed`: positive playback multiplier, default 1.
  - `fitDistance`: scale the baked cast distance to the actual caster–target
    distance. Effects mirror automatically when the target is left of the caster.
  - `groundSquash`: camera squash (ground y / screen y) of your game view, used to
    pick a direction; defaults to the pack's baked value, else `ISO_GROUND_SQUASH` (1/sqrt(3) = 0.57735).
  - `loop`: repeat until explicitly stopped. The finished promise remains pending.
  - `layers`, `tiers`, `recommendedBlend`: see [Impact tiers](#impact-tiers).
  - `hitstop`, `target`, `flash`, `impulse`: see [Combat juice](#combat-juice).
  - `element`: recolour the pack's energy layers, see [Gradient ramps](#gradient-ramps).
- `on('cue', fn)` / `off('cue', fn)`: cue events contain manifest cue fields plus
  `packId` and the playback `handle`. Times are animation-clock milliseconds.
  Sound is only a hint; the runtime does not create audio.
- `on('tier', fn)` / `off('tier', fn)`: fired once when an impact tier starts; see
  [Impact tiers](#impact-tiers).
- `unload(id)`: stop that pack's plays and free sheet/frame textures. For a
  directional family, `unload('id')` frees every loaded direction and
  `unload('id@90')` (or `unload('id', 90)`) frees just that one.
- `directions(id)` → loaded ground directions of a pack family, e.g. `[0, 90]`.
- `packDirection(from, to, groundSquash?, available?)` (named export) →
  `{ direction, mirror }`: the canonical direction (0, 45, 90, -45 or -90) whose
  file a cast toward `to` needs, and whether it plays mirrored. Use it to load
  only the directions a scene needs.
- `destroy()`: stop all plays, detach ticker, restore shake offset, free resources.
- `stats()` → `{ active, pooled, packs, quadBatches, sheets, textureBytes }`: active
  plays, available pooled sprites, loaded packs, ramp draw calls, resident atlas
  sheets and their decoded GPU size (width × height × 4 bytes). Sprites and effect containers are reused on subsequent plays;
  frame textures are prepared on load, not on play.
- `playing` → the number of running plays, like `stats().active` without building the stats object (safe to read every frame).
- `update(dtMs)`: explicit deterministic stepping in real milliseconds, useful
  with a stopped application ticker for tests. Do not also auto-tick the same time.
- `getManifest(id)` returns a detached metadata snapshot of the loaded base bake,
  or `undefined` for an unloaded ID. `handle.manifest` returns the manifest of the
  direction bake that play actually picked. Use its cues and duration to
  synchronize a character clip without downloading the pack again.
- `handle.elapsedMs` is the read-only playback clock: it honors speed and hitstop,
  wraps on loops, and returns zero after stop or completion.

## Instanced packs

Instanced packs (`format: "lenhon-vfx-instanced"`, see `docs/pack-format.md`) bake one container per ground direction
and play as pooled sprites driven by a binary quad track. **This example is for the repository build.**
The published npm 2.2.0 package supports layered LVFX manifest v1, not Instanced LVFX manifest v3.
For a local source build, build and pack this directory, then install that tarball in your game.
Do not infer a physical A15 allocation or frame-pacing result from the Pixi showcase.

```ts
import { InstancedPack, InstancedPlayback } from '@lenhonbp/pixijs-vfx-runtime';

const pack = await InstancedPack.load(`cu-kiem${direction ? '@' + direction : ''}.vfxb`); // direction: 0, 45, … 315
const fx = new InstancedPlayback(pack, {
  caster, target,              // feet positions in the parent space
  under: world, over: overlay, // rows before / after the actors
  viewport: { x: 500, y: 290 }, // screen centre for viewport-anchored rows
  hitStopMs: 120,              // Cự Kiếm public release: hold f120 once; do not use on an already-baked freeze
});
const start = performance.now(); // start the pack's audio stem at the same moment
function step() {
  if (fx.update(performance.now() - start)) return;
  app.ticker.remove(step);
  fx.destroy();
}
app.ticker.add(step);
```

`scale` defaults to `'fit'`: local rows scale so the baked caster–target distance matches yours. `fx.place()` moves the
anchors without restarting, `fx.shake = 0` disables shake offsets in the baked rows, and `pack.destroy()` frees its textures after the last playback.
The 3000 ms Cự Kiếm visual contact is not a damage event. Start its mastered stem once, and dispatch
gameplay from the game's own validated contact event, not from audio.

## Climax Sword Impact

`ClimaxPlayback` plays the staged Climax Sword Impact (`staging/climax-sword-impact`) on the hybrid split of the Le Nhon Studio
Hybrid VFX Architecture Protocol: the runtime owns the falling sword's ribbon trail, the hit-stop, the hit-flash and the timing;
the baked atlas (layer A weapon, B crater, C dust, D accents) supplies the impact imagery, placed from a heading timeline.

```ts
import { ColorMatrixFilter } from 'pixi.js';
import { ClimaxPlayback, climaxHeadingFile, climaxSfxEvents, decodeClimaxHeading, loadClimaxAtlas,
  INK_A15_SUBMIT_AFTER_OUTPUT_MS, SfxBufferPool, SfxVoices, isWebKitAudioClock } from '@lenhonbp/pixijs-vfx-runtime';

const base = 'staging/climax-sword-impact/';
const textures = await loadClimaxAtlas(base + 'atlas-climax-sword.json');            // entry sheet + 5 linked sheets
const heading = decodeClimaxHeading(await (await fetch(base + climaxHeadingFile(direction))).json(), Object.keys(textures));
const fx = new ClimaxPlayback({ textures, heading, impact: groundPoint, under: world, over: overlay,
  targets: [enemyA, enemyB, enemyC], colorMatrixFilter: ColorMatrixFilter });

// Load time: decode every cue once into a pool indexed by soundId, and build the voice node.
const pool = await SfxBufferPool.load(audio, base + 'sfx/sfx-manifest.json');
const voices = await SfxVoices.create(audio, pool);
const events = climaxSfxEvents(fx.clock), offset = isWebKitAudioClock() ? INK_A15_SUBMIT_AFTER_OUTPUT_MS : 0;

// Cast: one shared origin on both clocks, then every cue at visual - sync_anchor_ms + offset.
const lead = 0.05, origin = audio.currentTime + lead, start = performance.now() + lead * 1000;
for (const id of ['buildup', 'telegraph', 'impact', 'hold', 'embers'] as const)
  voices.triggerAtVisual(pool.ids[id], events[id], origin, offset);
app.ticker.add(function step() {
  if (!fx.update(performance.now() - start)) { app.ticker.remove(step); fx.destroy(); }
  // fx.frozen is true during the 150 ms impact freeze: hold the actors' own animation too.
});
```

- **Hit-stop**: `VK_HIT_STOP_MS = 150`. The atlas already holds the sword for frames 119-122 (133.3 ms at 30 FPS); the clock
  stretches that baked hold to exactly 150 ms instead of adding a second hold, so the cast lasts 6016.7 ms.
- **Ribbon**: `ClimaxRibbon`, a triangle-strip mesh (`MeshSimple` with `topology: 'triangle-strip'` on Pixi 8, `SimpleMesh`
  with `DRAW_MODES.TRIANGLE_STRIP` on Pixi 7) whose vertices are rewritten in place in one `Float32Array`. Additive, core `#ffffff`,
  rim `#ffe08a`. It follows the sword tip from the top of the descent and is hidden on the impact frame.
- **Impact**: the `impact` event carries the impact point, the freeze starts and the baked crater, dust and accents draw there
  from their sprite pool; `release` fires when the 150 ms freeze ends.
- **Hit-flash**: each of the three targets turns pure white for one display frame (16 ms at 60 Hz) at its staged flash cue,
  through one preallocated `ColorMatrixFilter` per target that is only enabled and disabled. `fx.hitFlash(i)` flashes on demand.
- **Audio** (SFX Manifest Sync Protocol, `lenhon-sfx/1`): `validateSfxManifest` rejects cues off the -14 LUFS target, over a
  -1 dBTP true-peak limit or with an onset tolerance of 5 ms or more. `SfxVoices.trigger(id, time)` schedules one AudioParam
  event on a worklet node that mixes the pooled PCM in fixed voice slots, from each file's measured onset.
  `triggerAudioTimestampMs(visual, sync_anchor_ms)` is `visual - sync_anchor_ms + INK_A15_SUBMIT_AFTER_OUTPUT_MS` (19.44 ms).

`npm run check:climax` tests the timeline, clock, ribbon, flash and SFX contract against the staged files.
`npm run bench:climax` measures, in headless Chromium, the runtime's own allocation per frame while casts loop (gate < 0.5 B/frame
after warm-up; the first casts allocate more until V8 has optimised the hot paths), the bytes per `SfxVoices.trigger` (gate 0) and
the onset of every cue rendered by an `OfflineAudioContext` (gate < 5 ms). It is not an A15 Safari measurement: the 19.44 ms
offset comes from the ink foley schedule and has not been re-measured for this cast.

## Vạn Kiếm Trảm Ma (full skill)

`VanKiemTramMa` plays the complete five-beat skill on top of `ClimaxPlayback` (same clock, pool and 150 ms hit-stop):

| beat | ms (any heading) | procedural (runtime) | baked |
| --- | --- | --- | --- |
| 1 Buildup / Tụ khí | 0-1400 | Bagua spin and aura pulse, light column, 36 qi motes | Dot `bagua-taiji-circle/000` |
| 2 Telegraph / Đường dẫn | 1400-3933 | 16 flying swords on orbits, then a dive, each with a `ClimaxRibbon` | Dot `flying-sword-slash-trail/000`, climax layer A sword descent |
| 3 Hold / Hit-stop | 3933-4083 | `VK_HIT_STOP = 150` freeze (`frozen`), impact mark | climax hold frames 119-122 retimed |
| 4 Hit / Impact | 4083-4583 | two radial shock rings, crescent slash, camera `shake` | climax A sword slam, B crater, C dust; Dot `colossal-sword-crater-shockwave/001`, `flying-sword-slash-trail/001` |
| 5 Cooling embers / Tàn dư | 4583-6017 | 48 embers on ballistic arcs cooling gold to red, glowing ground cracks | climax C dust and sword fragments, D accents |

```ts
import { VanKiemTramMa, loadVanKiemAtlas, loadClimaxAtlas, decodeClimaxHeading, climaxHeadingFile, vanKiemSfxEvents } from '@lenhonbp/pixijs-vfx-runtime';
const art = await loadVanKiemAtlas('staging/van-kiem-tram-ma/atlas.json');
const fx = new VanKiemTramMa({ textures, art, heading, impact: groundPoint, under: world, over: overlay, targets, colorMatrixFilter: ColorMatrixFilter,
  onEvent: e => { /* e.type 'beat' (e.beat 0-4), 'impact', 'release', 'flash', 'end' */ } });
app.ticker.add(() => { if (!fx.update(performance.now() - start)) fx.restart(); world.position.set(fx.shake[0], fx.shake[1]); });
```

Zero-GC: every pool, typed array and texture is built in the constructor; show/hide is alpha only (a Pixi 8 `visible` write
rebuilds the render group), tints never change per frame (hot/cold copies cross-fade), and loop-free transforms go through a
`Float64Array` table applied in one loop. `update(tMs)` is a one-line shim over `advance()`, which reads `climax.now[0]`.
`npm run check:van-kiem` tests the beat map, counts, freeze and atlas checksums; `npm run bench:van-kiem -- [--pixi 7] [--capture sheet.png]`
gates 1, 3 and 8 concurrent casts at < 0.5 B/frame of runtime allocation and writes an 8-heading x 5-beat contact sheet;
`--out benchmarks/zero-gc-van-kiem.md` records the run, which lenhon.dev reads. That file is the current measurement: read it
before calling this path zero-GC.
Sheet 4 of the Dot sources (lightning, embers, smoke) is missing upstream; those parts are procedural (see `staging/van-kiem-tram-ma/README.md`).

## Cues, shake and hit-stop

```ts
const vfx = await VfxPlayer.create(app, {
  packs: ['packs/free/hoa-fireball.vfxb'],
  loadKey: 'lenhon-vfx', // default; supply your custom bake key here
  shake: { target: cameraContainer },
  hitstop: true,
});
vfx.on('cue', cue => {
  if (cue.type === 'sound') sounds.play(cue.id);
  if (cue.type === 'hit') console.log('visual contact', cue.packId);
});
vfx.shakeEnabled = false;
vfx.hitstopEnabled = false;
```

Both built-ins are opt-in (`shake` and `hitstop` respectively). Shake applies a
temporary offset to the supplied container, preserving your own camera movement.
Hit-stop pauses only this player's affected playback, not your game simulation.
A shake on the same hit waits for the hit-stop to end: the camera is still while frozen, then the shake runs its full length.
Toggle either at runtime; the underlying cue still fires for game-owned feedback.
Do not drive gameplay damage from the pre-baked cues without your own authority checks.
The showcase maps sound hints to small synthesized WebAudio tones.

## Publishing

Pushing a `runtime-v<version>` tag that matches `version` in this `package.json`
runs `.github/workflows/publish-runtime.yml`, which typechecks, builds and
publishes through npm trusted publishing (OIDC, with provenance); no npm token
is stored in the repository. One-time setup: a maintainer publishes the first
version from their own machine (`npm run build && npm publish` here, confirming
their 2FA), then adds this repository and workflow file as the package's
Trusted Publisher in its npm settings.

## Development

From the repository root: `npm run typecheck`, `npm run build`, then
`npm run check:runtime`. The smoke test serves the **built** showcase under a
subdirectory, exercises all free packs twice, checks cleanup and pool stability,
loads a plain manifest and tests the runtime bundled against Pixi v7 too.
Plain format examples are in `docs/format-examples/`, not the deployed showcase.

`runtime/src/factory-constants.ts` is generated and is the only definition of the constants the runtime shares with the
tools that bake the packs (contact types and codes, portable-effect states, ribbon uniform slots, anchors, ramps). Do not
edit it or redefine a value elsewhere: `npm run check:contracts` fails. Always index through the exported tables, for
example `uniforms[RibbonUniform.ALPHA]`, never with a literal number.

The showcase loads only its index and initially selected pack, then lazily loads
on selection and unloads the previous pack. Changing the aim unloads the skill's
previous direction before loading the new one, so one direction stays resident. It does not prefetch. Canvas backing
resolution follows the displayed width with DPR capped at 2, including on phones.

See [pack-format.md](https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/docs/pack-format.md). Scrambling is an anti-scrape
deterrent, **not DRM or encryption**. MIT code and free packs may be used commercially.

## Cast direction (3D and 2.5D games)

Packs are baked in ground space, so a cast can go any way on the ground: left,
right, up the screen (away from the camera), down (toward it) or diagonally.
Directional skills ship up to five files: `<id>.vfxb` (direction 0, cast to the
right), `<id>@45.vfxb` (down-right), `<id>@90.vfxb` (down), `<id>@-45.vfxb`
(up-right) and `<id>@-90.vfxb` (up). Left-hand directions reuse the right-hand
file mirrored. Their manifests carry `direction` and `groundSquash`. Skills that
look the same from every side (self buffs) ship only `<id>.vfxb`.

Load any subset of a family; the files share one id. A player keeps
`maxResidentDirections` of them (default 1), evicting the least recently used, so
load the direction a cast needs right before it, or raise the limit to keep more
resident at once. `play` picks the nearest
loaded direction for the actual caster–target angle, mirrors it when the target
is to the left, and skews it the remaining few degrees onto the real target, so
the effect lands on the target at any angle. With only `<id>.vfxb` loaded it falls
back to the original left/right behavior.

```ts
import { VfxPlayer, packDirection } from '@lenhonbp/pixijs-vfx-runtime';

const { direction } = packDirection(hero.position, enemy.position);
const base = 'packs/'; // or your CDN's pack directory
await vfx.load(`${base}hoa-fireball${direction ? '@' + direction : ''}.vfxb`);
vfx.play('hoa-fireball', { from: hero.position, to: enemy.position, fitDistance: true });
```

Packs without `direction` metadata (all 1.0 packs) keep playing exactly as before.

## Combat juice

Three cheap effects that make a hit feel like one, switched on per play:

```ts
const vfx = await VfxPlayer.create(app, { shake: { target: camera }, colorMatrixFilter: ColorMatrixFilter });
vfx.play('hoa-fireball', { from: hero, hitstop: true, target: enemySprite });   // `to` defaults to the target
```

At every contact (each `hit` cue of the pack):

- **Hit-stop.** `hitstop: true` freezes the whole player for 2 frames (32 ms); a number is the freeze in ms (0-100). It freezes
  every playback, not only this one, and sets `vfx.frozen`: pause your own game logic on it so everything stops together.
  `vfx.freeze(ms)` does the same by hand. It replaces the pack's own longer hit-stop cue for that play.
- **Directional impulse.** The camera (`shake: { target }`) is kicked 2.5 px along the blow (the pack's hit vector, mirrored for left
  casts, else `from` to `to`) and rings out over about 200 ms, returning to exactly where it started. `impulse: 4` changes the size,
  `impulse: false` turns it off. It replaces the pack's non-directional jitter shake for that play.
- **Flash.** `target` is flashed at full strength for 2 frames, then decays over 80 ms (`flash: { color, frames, decayMs }`,
  `flash: false` to skip). By default two additive overlay sprites burn a **Sprite** out towards the flash colour. Pass Pixi's
  `ColorMatrixFilter` class as `colorMatrixFilter` for an exact flat silhouette of any Sprite or Container. It is injected rather
  than imported so pages that never flash do not download Pixi's filter system (about 140 KB). Flashing never stacks: a second hit
  restarts the flash.

Plays without these options behave as before. A pack without `hit` cues has no contact to react to.

## Flow trails

`FlowTrail` draws high-velocity energy, flame and wind ribbons from one small energy texture and one 128x128 wrapping noise texture,
animated on the GPU instead of baked into dozens of frames (Pixi 8 on WebGL; `FlowTrail.supported(app)` tells you).

```ts
const trail = new FlowTrail({ texture: energyTexture, width: 40, speed: 1.6, turbulence: 0.25 });
stage.addChild(trail.mesh); trail.reset(x, y);
app.ticker.add(t => { trail.push(x, y); trail.dissolve = age / life; trail.update(t.deltaMS); });
```

The energy texture scrolls along the ribbon and its UVs are warped by scrolling noise (more towards the tail, so the head stays
attached). `dissolve` 0 to 1 eats the ribbon from its tail along the noise, with a bright rim. `makeNoiseTexture(seed, size)` builds the
seamless default (16 KB). One quad strip, one draw call, no per-frame allocation.

## Ground dissolve

Ground decals (fissures, runes, scorch and impact marks on `background` layers and background impact tiers) are baked with a
uniform alpha fade. With `groundDissolve` set, the player replaces the tail of that fade with procedural noise erosion and a burning
rim (Pixi 8 on WebGL; `GroundDissolveFilter.supported(app)` tells you, elsewhere leave the option off and the baked fade plays).

```ts
import { VfxPlayer, GroundDissolveFilter } from '@lenhonbp/pixijs-vfx-runtime';

const vfx = new VfxPlayer(app, {
  groundDissolve: GroundDissolveFilter.supported(app)
    ? { filter: GroundDissolveFilter, ms: 600, edgeIntensity: 1.5, edgeWidth: 0.12 }
    : undefined
});
```

A pack whose manifest has `ground_dissolve.edge_color` (see the [pack format](../docs/pack-format.md)) overrides `edgeColor` for its own
decals; the filter gets the player's colour back when it is released. A pack without one burns with its element's rim
(`GROUND_EDGE_COLORS`: Mộc jade `#3ccf8e`, Hỏa ember `#7a2410`, Thủy cyan, Phong jade-teal, Lôi electric violet, neutral soil
`#2b231a`) unless you pass `edgeColor`; the filter's own default is neutral soil `0x2b231a`, never orange.

For each ground root (the under root and each background tier) the player takes the last `ms` of the ground layers' visible span (at most 40% of it), holds the baked frame at
the start of that window and erodes it: `uProgress` runs 0 to 1 across the window, pixels whose noise value falls under the
threshold are cut (`smoothstep(threshold - aaBand, threshold, noise)`), and the band just above it is tinted with
`uEdgeColor * uEdgeIntensity`. The threshold is `uProgress * (1 + uEdgeWidth)`, so the decal is fully gone at 1. The noise is the same
shared 128x128 texture `FlowTrail` uses, offset per play so neighbouring decals erode differently.

The cut itself is anti-aliased: `aaBand` is 1.25 screen pixels of noise, `1.25 * fwidth(noise)`, so the boundary stays crisp at any noise
gradient. Pixi compiles a shader without a `#version 300 es` line as GLSL ES 1.00, where `fwidth` is missing on WebGL2, so the filter
switches its program on the first frame it renders (nothing to configure): `#version 300 es` on WebGL2, `OES_standard_derivatives` on
WebGL1 when the context has it, and otherwise a fixed `aaBand = 5.7 / noiseScale` (the same 1.25 px on average for the default noise;
a custom `noise` texture with a much steeper or flatter gradient gets a proportionally tighter or wider cut).

An elliptical falloff mask then keeps the quad's border at zero alpha: with the layer's frame mapped to -1..1 on both axes, the
mask is `1 - smoothstep(maskFalloff, 1, length(vec2(x, y / maskSquash)))`. It applies to the burning rim at once, so faint texels at a
frame's edges never burn its rectangle, and eases onto the decal over the first quarter of the erosion, so the held frame does not
lose its corners in one step. The player sets `filter.sprite` to the layer's sprite, so the mask follows the frame through the cast's
rotation, shear and mirroring and stays centred when the decal is partly off screen; with `sprite` null it is measured in the
filtered bounds. `maskFalloff` (default 0.7) is where the fade starts; `maskSquash` (default 1) narrows the ellipse vertically.
Baked ground frames already carry the camera's ground squash (1/sqrt(3) = 0.57735 as tall as wide), so the default ellipse fills the
frame; lower values crop the top and bottom of the decal.

Filters are pooled: one per ground layer currently dissolving, composited with that layer's blend mode (an additive glow keeps
adding light), reused across plays and returned on finish, stop or unload. The per-frame
cost is one uniform write; nothing is allocated while a decal erodes. `stats().dissolving` counts the active ones.

`new GroundDissolveFilter(options)` also works on its own on any Pixi 8 container: set `filter.progress` from 0 to 1 (and
`filter.sprite` when it is on a sprite).

## Gradient ramps

A pack baked with the factory's `--mono true` stores its energy (additive) layers as a luminance mask. The runtime colours the mask
through a 1D gradient ramp, so one atlas plays as any element and any custom colour:

```ts
vfx.play('hoa-fireball', { from, to, element: 'fire' });   // the pack's own look when `element` is omitted
vfx.play('hoa-fireball', { from, to, element: 'cyan' });   // the same atlas, recoloured
```

- Ramps: `kim`, `moc`, `thuy`, `hoa`, `tho`, `loi`, `phong` (aliases `metal`, `wood`, `water`, `fire`, `earth`, `lightning`, `wind`, ...)
  and the looks `gold`, `crimson`, `cyan` (`RAMP_PRESETS`). Add your own with `new VfxPlayer(app, { ramps: { ice: [[0, 0x000000], [0.5, 0x2040ff], [1, 0xffffff]] } })`
  or `vfx.addRamp(id, stops)`; a registered id beats an alias of the same name. Stops run from black at 0 to the hottest colour at 1.
- With no `element`, a pack plays through its **native ramp** (shipped in the manifest), which reproduces the baked look; an element
  ramp is a restyle (it colours by intensity, so it is not identical to the original colours).
- All ramps are rows of one 256 x 64 texture (64 KB). Quads carry their row as a vertex attribute, so different elements share a draw call.
- Every active play of a pack shares **one mesh per atlas sheet** and parent; `vfx.stats().quadBatches` is how many that is. Energy
  layers draw above the pack's material layers in the same parent. Materials (normal-blend layers) keep their own colours.
- Pixi 8 on WebGL runs the shader. On Pixi 7 and WebGPU the energy layers fall back to ordinary sprites tinted with the ramp's hue.
- Ramps and the batched mesh work with impact tiers (`layers`, `tiers`) too.

Honest limits: a mono pack uses the **same GPU memory** as the RGB one (a grey sheet still uploads as RGBA); the gain is that one atlas
serves every element. Packs currently use one sheet per layer, so a pack costs about one draw call per layer however many times it plays;
a shared atlas per pack would make that two.

## Allocation and pooling

Steady-state playback allocates nothing in the runtime itself: sprites and root containers come from pools (`Pool<T>`:
`acquire()` / `release()`, exported), the per-frame transforms write into preallocated typed arrays, ramp and trail vertices are
written into fixed buffers, and no closures, iterators or spreads run in `update()`. Listeners get one shared event object per type
(`reuseEvents`, on by default), valid only inside the callback, so copy what you need; `handle.pose(name, out)` fills an object you
own. `Playback.finished` is created on first read.

`play()` reuses its playback record (its arrays, matrix, tier plans and quad refs) from a pool and caches the per-family direction lists,
and `update()` rewrites a play's transforms and sprite frames only when they change (at 120 FPS a 30 FPS pack holds each frame for four
updates). By default `play()` hands out the pooled handle (`recycleHandles`, on by default), so it allocates nothing; do not call a
handle after its play has finished, because a later `play()` may be using the same object.

> **Zero-GC warning.** `reuseEvents` and `recycleHandles` both default to `true`, and the zero-GC budget
> (< 0.5 B/frame, `benchmarks/zero-gc.md`) is only measured with both on. Passing `reuseEvents: false` allocates one event object
> per cue and tier while listeners are attached, and `recycleHandles: false` allocates one handle per `play()` (that handle stays
> safely inert after its play ends). Either one breaks the zero-GC guarantee. Releases up to 2.4.0 defaulted both to `false`.

The first seconds after load allocate more until V8 has optimised the hot paths.

### Benchmark

`npm run bench` (`runtime/test/bench-gc.mjs`) keeps 50 and 100 skill instances casting at once in virtual 60 and 120 FPS loops,
rendering every frame in headless Chromium, and gates the result: at most 100 B/frame allocated by the runtime's own source (V8's
sampling heap profiler), at most 100 B/frame of retained heap growth across the run (forced GC before and after), and no major GC.
It also reports page-wide allocation (Pixi's render bookkeeping included), scavenges and the longest GC pause, frame time p50/p95/p99
and stalls (frames over twice the frame budget). The exit code is 1 when a run misses the gate; `--strict` also fails on stalls.
Scenarios: `sprites`, `juice` (hitstop, impulse and flash on every hit), `ramp` (mono pack, 4 elements) and `mixed` (Thunder Domain,
Whirlwind, Fissure with ground dissolve, Fireball). The latest results are in [`benchmarks/latest.md`](../benchmarks/latest.md).

```sh
node skills/lenhon-vfx/scripts/fetch-packs.mjs --all --out showcase/public/packs/free   # the packs it plays
npm run bench                                   # full matrix, writes benchmarks/latest.md (about 30 minutes)
npm run bench -- --scenarios juice --instances 100 --fps 120 --frames 1200 --no-write
```

Not a device benchmark: it runs with a software GL, so frame times show stalls and regressions, not frame time on a phone.

## Ground layers

Packs baked since the factory split its ground sprites out keep floor decals (runes, rings, glows, scorch) in layers marked
`default_z_layer: 'background'`. `play()` draws them in their own root **beneath** the pack: one more root at `zIndex - 1`, so a ring or
scorch mark never lies over the caster's or the target's feet. That root mirrors like the pack and lands the baked target on the same
point, but turns and scales the cast **on the ground plane** (rotation and uniform scale between the baked and live `groundSquash`)
instead of taking the pack's shear, so a projected ellipse stays an isometric ellipse at every live direction. Put it
under every actor with `layers: { background }`; without that slot it sits in `parent` just below the pack, and with impact tiers it sits
above the ground-feedback tier and below the rest. The near half of a floor ring stays in the pack's own layers by design: it passes in
front of the feet while its far half is under them. Packs without the field play exactly as before.

## Impact tiers

Packs baked with an `impact` block (format v1, optional field) split a hit into three tiers:
hit point (flash and sparks, drawn in front), ground feedback (decal and shockwave, under the
feet) and body residual (aura and wisps on the target's body). `play()` gives each tier its own
root and anchors it on the target instead of pasting one flat sticker:

- Each tier is **translated and mirrored, never sheared or stretched**, to its anchor: the baked
  target's feet as the pack itself places them (exactly your `to` with `fitDistance: true`, the baked
  distance along the cast otherwise), plus the tier's own height above the feet.
- Display order is bottom to top: ground feedback, the pack's other layers, body residual, hit point.
  Roots share `parent` and are separated by `zIndex` (-1, 0, +1, +2 around `zIndex`), so
  `sortableChildren` parents work. For real depth, pass `layers: { background, overlay, foreground }`:
  put `background` under every actor, `overlay` just above the target's sprite and `foreground` above
  everything. Missing slots fall back to `parent`.
- `tiers: { body_residual: false }` switches tiers off (they are not even attached): handy for low-end devices.
- A tier's additive layers use its `recommended_blend_mode` (`SCREEN` for the body residual, so it does not
  blow out the character's own pixels; `ADD` otherwise). `recommendedBlend: false` keeps the baked additive blend.
- `vfx.on('tier', e => ...)` fires once per tier, in cause-to-aftermath order, at its baked start frame
  (every loop cycle): `{ tier, tierNumber, packId, handle, point, anchorType, normalDeg?, zLayer, blend, startMs }`.
  `point` is the tier's live anchor in the parent's space; `normalDeg` (hit point only) is the contact
  normal, mirrored for left casts. Use it for decals under logic, hit-stop, sound and damage popups.

Packs without an `impact` block, or with a schema version this runtime does not know, play as flat
layers exactly as before. A version-1 block that contradicts its pack fails to load.

## Cast anchors

Packs baked with the anchor map carry an optional `anchors` block (see
docs/pack-format.md#anchors). `handle.anchor(name, actor = 'caster', out?)` returns
where that anchor is right now in the parent's local space, after the same
mirroring, `fitDistance` and direction transform as the VFX, or null when the
pack has no anchors or the playback is over. Names are `feet_ground`, `chest`,
`head`, `mouth`, `hand_r`, `hand_l`, `weapon_tip`, `back` and `overhead`; a
name the pack lacks falls back along `ANCHOR_FALLBACKS` (ending at
`feet_ground`). Pass your own `out` point to read it every frame without
allocating.

Characters that are not the default humanoid pass their own normalized table
(x forward along the aim and y up from the feet, both in unit heights):
`play(id, { anchors: { hand_r: { x: 0.42, y: 0.7 } } })`. `anchor()` then moves
the caster's points by the difference to the table the pack was baked with.
`anchorsFromSkeleton({ bones, feet, height, facing })` builds that table from a
posed 2D rig (Spine, DragonBones, Mixamo or Blender bone names, or your own
`aliases`). Older runtimes ignore the block. A rig with a head bone but no mouth or jaw
bone (Mixamo) gets its mouth from the head bone plus the default table's offset (0.1 of the
height forward, 0.05 down), which suits humanoid proportions; pass `headTilt` in radians,
positive when the head nods forward, to turn the offset with the head.

```ts
const handle = player.play('hoa-fireball', { from: home, to: target, anchors: anchorsFromSkeleton(rigPose) });
const muzzle = { x: 0, y: 0 };
app.ticker.add(() => { if (handle.anchor('hand_r', 'caster', muzzle)) flare.position.copyFrom(muzzle); });
```

## Actor tracks and playback poses

Optional `actors` is an object with `caster` and/or `target` tracks. Each track
has `frames: [dx, dy, lift, flags][]`, exactly `frameCount` entries. Offsets are
finite screen-space ground pixels relative to that actor's home; lift is height
above ground (render at ground y minus lift). The baker rounds to 0.1 px and
omits unchanged actors. Flags are integers 0–3: bit 0 visible, bit 1 facing flipped.
Malformed lengths, tuples, numbers, flags and unknown actor names are rejected.
This optional field does not change the v1 format; old packs remain valid.

`handle.pose('caster' | 'target')` returns `{ x, y, lift, visible, facing }`
or null when that actor has no track. Numeric values interpolate by the same
playback clock as VFX, including speed, looping and hitstop. Visibility/facing
step at frame boundaries. Coordinates are relative to actor home in the chosen
parent's local space and follow the same transform as the VFX: mirroring
reverses x and facing, and `fitDistance` and direction correction move x and y
(lift is unchanged).
After stop or natural end, each tracked actor returns
`{ x: 0, y: 0, lift: 0, visible: true, facing: 1 }` once, then null.
Untracked actors always return null, including after stop. No pose event is emitted.

```ts
const handle = player.play('kim-golden-edge', { from: home, to: target });
app.ticker.add(() => {
  const pose = handle.pose('caster');
  if (pose) hero.position.set(home.x + pose.x, home.y + pose.y - pose.lift);
});
```
