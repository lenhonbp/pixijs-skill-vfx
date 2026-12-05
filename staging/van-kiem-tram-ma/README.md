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
