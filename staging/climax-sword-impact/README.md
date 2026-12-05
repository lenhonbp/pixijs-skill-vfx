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
