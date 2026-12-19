# Vạn Kiếm Trảm Ma · showcase preview

The checked-in sprite pages came from Le Nhon Studio's Factory art handoff
(`Van-Kiem-Tram-Ma-Factory`, `29a9f9d`). Small swords use the isolated blade
in normal blend; no crescent slash art is shipped in this atlas. Sheet 4
provides paired purple/cyan coil poses, embers, billowing dust and a ground
ring. Climax timing, contact placement, and terrain layer order are sourced
from the eight headings in `staging/climax-sword-impact`. Cự Kiếm v25 uses
its own production assets and audio without changes.

`node scripts/bake-tram-ma-preview-sfx.mjs` rebuilds the single Web Audio
stem with FFmpeg from the staged Factory cues, procedural air shear and
phone-band transient harmonics. The contact is authored at sample 188800
at 48 kHz, followed by the existing 150 ms freeze. The 600 ms silent loop
gap is in the stem. The JSON receipt measures the **decoded MP3**, not
Safari output latency or speaker loudness.

This is a preview, not a downloadable skill bake. Atlas sums are decoded
texture estimates, not measured A15 residency.

The showcase uses an equivalent PCM WAV to avoid codec-dependent MP3 gapless padding.
If audio is blocked, fails to decode, or its clock stops, the picture still plays.

## Contact and ground-layer audit

Trảm Ma keeps the authored crater (B) and primary white tip cue. The
Climax-only baked pressure/smoke layer (C) and duplicate D accents are
not stacked with the preview's new single elliptical wave. The two side
bodies and their floor lightning trigger from the same projected wavefront
(about 59 ms and 157 ms after release in the eight staged headings).
Their shadows are outside the body flash filters. Dust, fissures, embers
and underfoot pulses are below all four actors. Recoil is showcase-only.

Run `npm run build` then `PREVIEW_IMPACT_AUDIT=1 npm run check:preview`
for the mobile eight-heading depth sweep (361 60 Hz samples per heading)
and the body-mask pixel audit (nine impact/recovery samples per heading).
The pixel audit compares the same render with the ground consequence root
enabled and disabled, on opaque body pixels only; intended flash and
weapon visibility stay unchanged between the two renders.

### Vang Nhẹ staging
The eight showcase directions use one identical, content-versioned mono
48 kHz/24-bit master. Contact and release are preview f118 and f122
(zero-based), and the exact loop period is 6.6 s including 600 ms of
silence. The showcase uses the cut's authored 133.33 ms hold; library
runtime defaults and Cự Kiếm are unchanged. The former five-beat recordings
are archived here but not loaded by the showcase.
`tram-ma-vang-nhe.json` records timing, edition digest and source rights.
This is a review stem, not a downloadable commercial pack or A15 certificate.

### VRAM repack
`python3 scripts/repack-atlas-pages.py staging/van-kiem-tram-ma/atlas.json` (Pillow) repacked
`van-kiem-metal-lightning-0.webp` from 1872x1444 to 1248x1629 (MaxRects, same 2 px gutter, no rotation)
and stored it as lossless WebP: every frame is byte-identical to the Factory page, trims and pivots are
unchanged. Decoded size (RGBA8, full mip chain) fell from 14,416,008 B to 10,840,088 B, which puts
the declared climax VRAM (climax sheets + this atlas) at 25,183,256 B, under the 26,000,000 B ceiling.
The ground-marks page is already 98.8% full and is kept.
