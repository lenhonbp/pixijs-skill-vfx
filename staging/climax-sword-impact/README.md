# Climax Sword Impact · PixiJS 8 pre-flight

Approved single sovereign, white tip and underfoot accents, eight aim directions. Fixed camera: yaw 45°, pitch 35.2643896828°, ground Y compression 0.5773502692. The higher showcase camera is not part of this delivery.

- `atlas-climax-sword.json` is the PixiJS entry point. The five other JSON files are related multipacks automatically loaded by PixiJS 8 `Assets.load`. All six sheets are WebP lossless, RGBA8, and power-of-two.
- `heading-000.json` through `heading-315.json` contain 180 one-based timeline slots at 30 fps per heading (1,440 slots total). Fewer frames have drawn cel references because this is the climax pack, not the entire casting sequence.
- Each row in layers A/B/C/D references a named texture, centered on its normalized 0.5/0.5 anchor. Add its x and y offsets to the locked ground-impact anchor at native scale. Offsets refer to the **center of the trimmed texture**, not its top-left corner.
- Apply the projection once. Draw crater B, pressure/dust C and low sparks D below actors. A is the weapon, with settling sword fragments placed below actors from frame 123 in the reviewed scene. The explicit `flash` cues use the selected game actor’s own alpha mask.
- The frame timeline already includes the four held sword frames 119–122. Do not add the same visual hold a second time. The preview side hits at f125 and f127 refer only to the reviewed staging, not predictive collision times for a game.
- Use normal alpha blending, no mipmaps, and clamp the texture edges. White accents are straight-alpha in the WebP. PixiJS handles conversion to the renderer's alpha convention on upload.

```ts
import { Assets, Sprite } from 'pixi.js'

const atlas = await Assets.load('/staging/climax-sword-impact/atlas-climax-sword.json')
const textures = Object.assign({}, atlas.textures, ...atlas.linkedSheets.map(s => s.textures))
const sprite = new Sprite(textures[cellName])
sprite.anchor.set(0.5)
sprite.position.set(landingX + centerOffsetX, landingY + centerOffsetY)
```

`climax-sword-preview-60fps.mp4` is a black-background 45° preview of the delivered atlas. It runs at 60 displayed frames/s using two displays per authored frame (not interpolated artwork). `preflight.json` records decoded RGBA8 arithmetic, alloy/ground-ring fit and alpha checks. `pixi8-verification.json` records parser and framebuffer checks from a desktop Chromium WebGL2 renderer. No physical A15/Safari residency or FPS test was performed; the budget is decoded texture payload, not total process/GPU residency.

## SFX (`sfx/`)

`sfx/sfx-manifest.json` (`lenhon-sfx/1`) lists five cues (buildup, telegraph, hold, impact, embers; soundId 0-4), each as webm,
opus, mp3 and wav. All of them went through the Factory SFX pipeline of the SFX Manifest Sync Protocol (pixijs-vfx-factory PR #86,
commit 95fd489):

```sh
node staging/climax-sword-impact/sfx/source/climax-impact.mjs --factory ../pixijs-vfx-factory --out climax-impact.wav
node ../pixijs-vfx-factory/tools/sfx-pipeline.mjs --out staging/climax-sword-impact/sfx --tier ultimate --hit-stop-ms 150 \
  --true-peak -1.1 --formats webm,opus,mp3,wav --input impact=climax-impact.wav
```

- `impact` comes from `sfx/source/climax-impact.mjs` (seed 20261205, byte-identical on every run; its output is
  `sfx/source/climax-impact.wav`). It has three layers: a sub-bass transient (a 100 -> 38 Hz sine drop with a band-passed
  2nd harmonic for small speakers), a metallic slice (a steel contact click, a resonant band sweeping 9 -> 3 kHz in 25 ms, and a
  1480 Hz inharmonic ring) and a resonant ground rumble (brown noise through 47/63/88/121 Hz resonances, about 0.65 s decay).
- `buildup`, `telegraph`, `hold` and `embers` are the pipeline's built-in seeded recipes. The 150 ms `hold` fills the impact freeze.
- Loudness, true peak and onset in the manifest are the pipeline's own measurements of each decoded file: -14 LUFS (within
  0.01 LU), every file's true peak below -1.1 dBTP (impact at or below -1.2), and onsets from 0.021 to 0.146 ms.
  `ffmpeg -af ebur128=peak=true` agrees: -14.0 LUFS on every file of 400 ms or more. It cannot measure the 150 ms hold, which
  is shorter than one 400 ms loudness block.
- `mixDb` is the Factory's cue balance (buildup -4, telegraph -6, hold -2, impact 0, embers -12) lowered 3 dB for every cue.
  At the Factory levels, impact and hold (which start together at contact) summed to +0.8 dBTP. With the 3 dB of headroom the
  whole cast schedule, mixed as `SfxVoices` plays it, peaks at -2.2 dBTP (wav, mp3) and -2.6 dBTP (webm, opus), measured with
  `ffmpeg ebur128=peak=true` on an offline sum; `check:climax` checks the wav sum stays below -1 dBTP.
- These are synthesized sounds. Nobody has listened to them on a device or approved them as sound design.

Runtime: `ClimaxPlayback`, `SfxBufferPool` and `SfxVoices` in `runtime/src/climax.ts` and `runtime/src/sfx-pool.ts`.
