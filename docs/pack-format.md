# lenhon-vfx pack format · version 1

One effect is one pack, with two equivalent delivery formats:

- Plain: `<id>.vfx.json` and its named WebP atlas sheets.
- Container: `<id>.vfxb`, including the same manifest and WebP bytes.

The free collection ships containers for every effect and plain examples for
Fireball and Frost Nova in `docs/format-examples/` (outside the deployed site). These
legacy two-layer, uniform-scale examples demonstrate compatibility, not the current
collection's quality presets. The Free collection and these public format examples are MIT licensed;
the showcase's character artwork is separate and is not covered by that licence.
Only baked output is needed to play an effect. No factory or baker is distributed here.
Future Premium deliveries have their own customer terms, announced at release.
The current public catalog contains only the 28 Free effects.

## Manifest

```json
{
  "format": "lenhon-vfx", "version": 1,
  "id": "hoa-fireball", "name": { "en": "Fireball", "vi": "Hỏa Cầu Thuật" },
  "element": "hoa", "category": "attack",
  "fps": 30, "frameCount": 72, "durationMs": 2400, "scale": 0.5,
  "origin": { "x": 0, "y": 0 }, "target": { "x": 360, "y": 0 },
  "anchor": "caster",
  "layers": [
    { "name": "base", "blend": "normal", "sheets": ["hoa-fireball-base-0.webp"],
      "frames": [null, [0, 1, 1, 64, 32, -20, -70]] },
    { "name": "glow", "blend": "add", "sheets": ["hoa-fireball-glow-0.webp"],
      "frames": [null, [0, 1, 1, 100, 64, -40, -100]] }
  ],
  "cues": [
    { "t": 0, "type": "sound", "id": "windup" },
    { "t": 620, "type": "sound", "id": "release" },
    { "t": 900, "type": "hit" },
    { "t": 900, "type": "shake", "amp": 6, "ms": 180 },
    { "t": 900, "type": "hitstop", "ms": 60 },
    { "t": 900, "type": "sound", "id": "impact" }
  ]
}
```

The illustrative frame arrays above are shortened: a real layer has exactly
`frameCount` entries. A frame is `null` (no pixels) or
`[sheetIndex, x, y, width, height, offX, offY]`. Rectangle coordinates are atlas
pixels, while offsets are **world pixels before bake scaling**. The player draws
the rectangle at `1 / (layer.scale ?? scale)`; thus a half-scale atlas preserves world size.
Each layer may supply an optional positive finite `scale`, overriding the pack
scale for its atlas rectangles. Offsets remain world pixels and are never scaled
again. Missing layer scales retain the original v1 behavior. For example a base
layer at `scale: 1.0` and glow layer at `scale: 0.5` retain the same world size
while storing sharp detail and softer light separately. This is a backwards-
compatible manifest extension for this reader; older readers that ignore it
must use packs with uniform scales.
Sheets are at most 2048 × 2048. Filenames resolve relative to the manifest URL.

Origin and target are ground positions in world-pixel frame space. The anchor
(`caster` or `target`) chooses the real unit on which to position the effect's
origin. Offsets preserve baked choreography. Free packs use caster anchoring,
origin `(0, 0)` and reference target `(360, 0)`, including target-area effects.
For target anchoring, author frame offsets relative to that anchor's origin.
Mirror horizontally when the real target is left of the caster; optional
`fitDistance` scales X by real horizontal distance / baked horizontal distance.
Never rotate the effect to aim: that would break the 2.5D projection.

Draw layers in array order; names do not determine blend mode or ordering. Most
free casts use up to three ordered layers: `glow-back` (add), `base` (normal),
then `glow` (add), omitting empty layers. This groups interleaved draws into an
approximation. Stone Skin (`tho-stone-skin`) instead preserves consecutive
same-blend runs in exact draw order (five layers, within its eight-layer cap). The runtime supports arbitrary ordered layer counts,
not only this collection's three-role layout.

### Grayscale ramp mode (optional)

A pack baked with `--mono true` stores each **energy** layer (additive blend) as a luminance mask (`R = G = B = max(r, g, b)`) and flags
it `ramp: true`; material layers keep their colours. An optional `color` object describes how to colour the masks:

```json
"color": { "mode": "ramp", "channel": "value", "ramp": "hoa", "lut": "<base64, 768 bytes>" }
```

`lut` is the pack's native ramp: 256 RGB triples, the mean original colour of every mask level, fitted at bake time. Playing a ramp
layer through it reproduces the baked look; any other 1D ramp (black at 0, hottest colour at 1) restyles it. `ramp` suggests a preset id.
A `ramp` layer must be additive. Readers that do not know `color.mode` should ignore the block and play the layers as they are.
`@lenhonbp/pixijs-vfx-runtime` 1.3 colours ramp layers on the GPU (see its README).

### Ground layers (optional)

Sprites on the factory's `ground` layer that are not part of an impact tier (runes, rings, floor glows, scorch) are kept apart
in layers named `ground-under-*` (`ground-under-glow-back`, `ground-under-base`, `ground-under-glow`) and marked
`"default_z_layer": "background"`. A reader draws such a layer beneath the characters, in its own root, instead of in the
pack's own depth slot, which would paint the decal over their feet. Layers are ordered bottom to top: ground feedback,
ground under, untagged, body residual, hit point. A layer owned by an impact tier takes its depth from the tier and never
carries the field. `background` is the only value a plain layer may use today; a reader should ignore any other string. The field is
additive: `version` stays 1, and readers that ignore it still draw every layer in array order.
`@lenhonbp/pixijs-vfx-runtime` 1.4 places these layers (see its README).

### Ground dissolve colour (optional)

`"ground_dissolve": { "edge_color": "#7a2410" }` gives the rim colour a reader's ground dissolve (noise erosion of expiring
ground layers) burns this pack's decals with, instead of the reader's own colour. Readers without a ground dissolve ignore it.
`@lenhonbp/pixijs-vfx-runtime` 2.3 sets it on `GroundDissolveFilter.edgeColor` while the filter is on that pack. The factory
writes it for every pack with ground layers, from the element's ground palette (Mộc `#3ccf8e`, Hỏa `#7a2410`, Thủy `#4fc3ff`,
Phong `#8ff0d0`, Lôi `#8a7dff`, Kim `#dfe8ff`, Thổ and neutral `#2b231a`), and its QA rejects a pack whose rim is not its
element's or whose ground layers of a cool element (Mộc, Thủy, Phong, Lôi, neutral) carry orange/amber pixels. Runtime 2.4
falls back to the same element rims for packs without the block.

### Ground projection (optional)

New packs are baked for a floor seen from 30 degrees: `groundSquash` is 0.5, and a ground circle of radius r bakes to an ellipse r wide and
0.5 r tall, the 2:1 of a 64 x 32 tile. The packs published so far were baked from 35.264 degrees (`1/sqrt(3)` = 0.57735); each plays at its own
angle, so give your game's floor the squash the pack states. Packs with ground layers record the bake-time audit:

```json
"ground_projection": { "squash": 0.5, "anchor": "feet_ground", "decals": 48, "max_aspect_error": 0,
  "max_height": 0, "stretched": [], "floating": [], "unprojected": [], "mark_cores": ["#2b231a"] }
```

`max_aspect_error` is the worst deviation of a round ground decal from a projected circle (0 = exact; the factory rejects > 0.02),
`max_height` the highest decal above the floor (rejected > 0.5 px), `stretched` / `floating` / `unprojected` the textures that broke
those rules or faced the camera instead of lying on the ground, and `mark_cores` the normal-blend tints of cracks, gouges and scorch
marks (Neutral Dark `#2b231a`; elemental colour only as a rim). Ground decals are anchored to the actors' `feet_ground` point. The
runtime rejects a block whose squash is neither 0.5 nor 0.57735 (+/- 0.005) or differs from `groundSquash`, whose anchor is not `feet_ground`, or that
lists any stretched, floating or unprojected decal; it also gives the ground root the cast's rotation and uniform scale on the
ground plane instead of the pack root's shear, so the ellipses stay flat on the floor at every live direction.

### Impact tiers (optional)

Impact sprites tagged by the factory are kept in their own layers (`hit-point-*`, `ground-feedback-*`,
`body-residual-*`; untagged layers keep `glow-back`, `base`, `glow`) and described by an optional
`impact` object. It is additive: `version` stays 1, and readers that ignore it still draw every layer
in array order. Layers are ordered bottom to top: ground feedback, untagged, body residual, hit point.

```json
"impact": {
  "schema_version": 1,
  "hit_vector": { "x": 1, "y": 0, "angle_deg": 0 },
  "sequence_timing": { "unit": "frames", "fps": 30, "ordered": true,
    "hit_point": { "start_frame": 27, "offset_frames": 0 },
    "ground_feedback": { "start_frame": 27, "offset_frames": 0 },
    "body_residual": { "start_frame": 32, "offset_frames": 5 } },
  "tiers": [{
    "tier": 2, "id": "ground_feedback", "role": "ground-feedback",
    "anchor_type": "ground_center", "anchor_point": { "x": 360, "y": 0 },
    "pivot": "bottom_center", "y_sort": 0,
    "recommended_blend_mode": "ADD", "default_z_layer": "background",
    "start_frame": 27, "layers": ["ground-feedback-glow-back", "ground-feedback-base"]
  }]
}
```

`id` is `hit_point` (tier 1), `ground_feedback` (2) or `body_residual` (3). `anchor_type` is
`contact_normal`, `ground_center` or `body_center`; `anchor_point` is in frame-offset space (origin =
caster's feet, y down), and `contact_normal` tiers add `normal_deg`, the direction back toward the source.
`recommended_blend_mode` (`ADD`, `SCREEN`, `NORMAL`) applies to the tier's additive layers.
`default_z_layer` is `foreground`, `target_overlay` or `background`. `start_frame` values are measured
from the baked frames. A tier's layers exist in `layers`, belong to one tier, and do not draw before its
`start_frame`. A reader should ignore an `impact` object with an unknown `schema_version`.
`@lenhonbp/pixijs-vfx-runtime` 1.2 places and sorts the tiers (see its README).

Normal-blend pixels are stored on transparent; additive light is stored on black
and plays with additive blending. Frames exclude unit sprites, damage/healing numbers and UI.
Hit-stop and shake are metadata, not baked frozen frames or camera movement.
A player with hit-stop on starts a shake when the freeze ends, so `ms` never has to allow for it.
The free collection uses per-skill desktop/mobile scales and quality settings,
with selective 60 FPS for fast casts and 30 FPS elsewhere. Desktop normal scales
reach 1.5 and additive scales 1.25; mobile scales reach 0.75 for both roles.
Both additive roles use the additive scale; exact-order runs use the scale for
their blend mode. Per-pack budget reductions lower only the normal scale, not
additive scale, quality or FPS. Read each loaded manifest's actual layer scales
and FPS rather than assuming one fixed pair of scales or a shared frame rate.
Effects drain particles and timers through the fade, with a 15-second safety cap
(`capped` extension).

Cues use animation-clock milliseconds. Types include `hit`, `shake` (`amp`, `ms`),
`hitstop` (`ms`), and `sound` (`id`). Sound IDs are hints:
`windup | release | impact | buff | debuff | loop-end`. The game chooses audio
and gameplay meaning. Unknown cue types may be forwarded without built-in action.
Additional manifest fields may be ignored by readers.

## Anchors

Optional `anchors` (`schema_version: 1`) describes the cast and hit anchors the
pack was baked with, so a game can line its own character up with the effect.

- `map`: the normalized anchor table, `{ [name]: { x, y } }`. `x` is forward
  along the unit's ground aim and `y` is up from its feet, both in unit heights;
  `feet_ground` is `(0, 0)`. Names: `feet_ground`, `chest`, `head`, `mouth`,
  `hand_r`, `hand_l`, `weapon_tip`, `back`, `overhead`.
- `origin`: the caster anchor the effect leaves from.
- `heights`: unit height in pack px per actor (`caster`, `target`).
- `points`: frame-0 position of every anchor per actor in pack px (origin at
  the caster's feet, y down, height folded into y). Every actor has `feet_ground`.
- `tracks` (optional): `{ [actor]: { [name]: number[] } }`, one `x, y` pair per
  frame (`frameCount * 2` numbers) for anchors that move during the cast.

A missing anchor falls back in order: `mouth` → `head` → `chest`;
`hand_l` → `hand_r` → `chest`; `weapon_tip` → `hand_r` → `chest`;
`overhead` → `head` → `chest`; `head`, `hand_r`, `back` → `chest`; and every
chain ends at `feet_ground`. Runtimes ignore an unknown `schema_version`;
`@lenhonbp/pixijs-vfx-runtime` 1.5 reads the block through `handle.anchor()`
and earlier versions play the pack unchanged.

## LVFX binary container

All integers are unsigned, little-endian. Strings use UTF-8 byte lengths.

| Field | Encoding |
|---|---|
| Magic | 4 bytes, ASCII `LVFX` |
| Version | u8, `1` |
| Flags | u8, bit 0 = scrambled; other bits reserved |
| Reserved | u16, `0` |
| Manifest length | u32 |
| Manifest | UTF-8 JSON bytes |
| Sheet count | u32 |
| Each sheet | u16 name length, name bytes, u32 payload length, WebP bytes |

Only the first 8 bytes are always clear. If flag bit 0 is set, XOR **every byte
after that header**, including lengths, with the following byte stream:

1. Compute 32-bit FNV-1a over the key's UTF-8 bytes (offset `2166136261`, prime
   `16777619`, wrapping 32-bit multiplication).
2. Use the resulting unsigned value as the mulberry32 state.
3. For each payload byte, advance mulberry32 once and take
   `floor(randomFloat * 256)` (equivalently the upper 8 bits of its output word).
4. XOR that stream byte with the payload byte. Decoding repeats the same operation.

The default key is **`lenhon-vfx`**. A custom bake key must be supplied as
`loadKey` to the player. Wrong keys or truncated input fail decoding. This scheme
is **anti-scrape deterrence, not DRM, cryptographic encryption or access control**.
A client necessarily holds enough information to decode it.

## Instanced LVFX packs

Some skills ship as **instanced** packs instead of layered frame sheets. They use the same LVFX container (header,
optional scramble, JSON manifest, named sheets), but the manifest has `"format": "lenhon-vfx-instanced"` and `"version": 3`, and the
container carries one LVQT v2 track besides its texture sheets. There is one container per ground direction:
`<id>.vfxb` for 0 degrees and `<id>@<direction>.vfxb` for 45, 90, … 315 (0 = right, 90 = toward the camera; these
packs never mirror). The runtime reads them with `readInstancedContainer` / `InstancedPack` and plays them with
`InstancedPlayback`.

Manifest fields the runtime uses: `id`, `direction`, `frameCount`, `durationMs`, `textures[]` (`sheet`, `width`,
`height`, `sha256`), `cells[]` (`texture` index), `track` (`sheet`, `sha256`), `target` (target feet minus caster feet
in baked screen pixels), `anchors.reference` (caster feet, target feet and viewport centre in the baked surface),
`local.peakQuads`, `viewport.peakQuads` and `impact.contactMs`. Checksums are verified on load when Web Crypto is
available.

The LVQT v2 track is little-endian: `"LVQT"`, `u32 version = 2`, `u32 frames`, `u32 localRows`, `u32 viewportRows`,
`u32 reserved`; then `f64 tMs[frames]`; then for the local part and then the viewport part `u32 offsets[frames + 1]`,
`f32 rows × 11` (`x, y, a, b, c, d, u0, v0, u1, v1, alpha`) and `u8 rows × 4` (`anchor, layer, flags, spriteIndex`);
then `f32 shake[frames × 2]`. A row is the quad `p = (x, y) + (a, b)·s + (c, d)·t` for `s, t` in 0..1, sampling
`mix((u0, v0), (u1, v1), (s, t))` of its cell's texture, offset by its anchor (0 caster feet, 1 target feet, 2 viewport
centre) and by the frame's shake unless flag bit 0 (flash) is set. Flag bit 1 draws the row after the actors. Each
frame draws the viewport rows first, then the local rows, in row order, with premultiplied normal blending.

Impact: the frame at or after `impact.contactMs` is the contact frame. A runtime hit-stop (0–250 ms) holds it and
delays the rest of the timeline by the same amount. An already-baked hold cannot be added again. A requested runtime
hold must be within the pack's declared `impact.runtimeHitStopMs`, if present. The published npm 2.2.0 runtime does
not include this reader. An audio stem mastered for that hold (`clock.holdMs` in its audio
manifest) is started once with the cast and is not combined with per-beat cue sounds.

The showcase lists instanced packs in `showcase/src/instanced-catalog.json`: each entry names its immutable CDN release
(`base` + `release`), every file with its byte size and SHA-256, the audio stems and the cast cues the stage animates
on. `npm run check:instanced` verifies the published release against that file.

## Collection index

`index.json` is an array of entries with `id`, `name: {en, vi}`, `element`,
`category`, `frameCount`, `files: [{name, bytes}]`, `bytes`, `desktopBytes` and
`mobileBytes`. The showcase index lists only shipped desktop `<id>.vfxb` and mobile
`<id>.m.vfxb` containers, not additional plain output. `bytes` equals
`desktopBytes`, not the sum of the two files; each size is an actual container
byte count. Optional `desktopScales` / `mobileScales` map layer names to scales.
The single index `frameCount` is the desktop count. Some mobile casts use a lower
FPS and a different frame count; use the loaded manifest's `fps`, `frameCount`
and `durationMs` for playback. Container and plain examples are alternatives,
not two downloads required by the runtime.

### Current free collection and download sizes

Snapshot verified on 2026-12-04: **28 legacy skills**, with **256 containers**
(128 desktop and 128 mobile). Cự Kiếm adds one separate Instanced LVFX release
with eight native directions, bringing the live catalog to **29 skills**.

| Legacy assets | Bytes |
|---|---:|
| Desktop containers | 295,472,878 |
| Mobile containers | 102,582,650 |
| All containers | 398,055,528 |
| `index.json` | 58,190 |

Largest desktop: `phong-whirlwind@90.vfxb` (3,992,033 B). Largest mobile: `thuy-glacier-path@-45.m.vfxb` (1,495,545 B).
These are decimal transport bytes, not GPU memory. For new instanced releases, the
mobile gate is at most 1,500,000 B per container and strictly under 45,000,000 B of
decoded RGBA8 textures per direction. Decoded texture size is not a physical GPU residency measurement.

The following historical cold first loads were measured on 2026-11-22 over a local
uncompressed HTTP server, include code, character artwork, index, selected pack
and HTTP overhead. Desktop viewport was 1440×900; mobile was 390×844 at DPR 3.

| Initial effect (page) | Desktop transfer bytes | Mobile transfer bytes |
|---|---:|---:|
| `hoa-fireball` (default) | 2,195,377 | 1,444,150 |
| `hoa-fire-dragon-crossing` | 3,019,015 | 1,622,625 |
| `thuy-glacier-path` (largest desktop pack) | 3,875,904 | 1,868,189 |

Non-pack overhead was 575,215 bytes in these measurements. In that snapshot, the default met the
3,100,000-byte desktop / 1,700,000-byte mobile first-load targets (measured when effects were addressed as `#<id>`; each effect now has its own page at `/<id>/` and the old links are rewritten to it). Deep links to
heavier skills exceed them because the selected pack alone is larger. The desktop target rose
from 3,000,000 to 3,100,000 bytes and the mobile target from 1,600,000 to 1,700,000 bytes when the
shared lenhon.dev fonts (Inter and JetBrains Mono, latin + vietnamese, about 100 KB) joined the
showcase's first load.
The smoke test now budgets the app shell (everything except `.vfxb` packs: 880,000 bytes on desktop and
mobile) and the selected pack (2,350,000 desktop / 900,000 mobile for the default effect, plus the
1,500,000-byte mobile cap on every pack) separately instead of one total, so the numbers above are history.
Container limits do not guarantee whole-page first-load limits. These are local
measurements, not CDN-compressed transfer sizes or physical-device benchmarks;
remeasure after asset or application changes.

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
parent's local space: mirroring reverses x and facing; `fitDistance` scales x
only, matching the runtime's horizontal VFX fit (y/lift are unchanged).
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
