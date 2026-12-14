# Studio VFX Standards

## StudioVFXArtDirectionStandard (Loi Than Giang The PR #141)

### Visual direction
- Grand Xianxia with high light contrast.
- Impact peak luma > 100 and radiant highlight area > 18%.
- Dense energy particles, residual aura, and tangible impact compression/game feel.

### Standard atlas and sound
- High-resolution atlas (e.g. 2048x1024).
- Zero alpha-clipping errors after WebP roundtrip.
- Micro-atlas debris and SFX synchronized to the transient/impact.

### Technical discipline
- VRAM climax < 26 MB.
- Runtime Zero-GC: <0.5 B/frame overall and 0 B/frame engine hot-path.
- A15 audio sync offset: 19.44 ms.

## Anti-Monotony / Diversity in Pacing & Visual Language

Skills must never suffer from “one-template syndrome” (bệnh 1 kiểu). Choose pacing that expresses the fantasy and gameplay role, and make the structure legible:
- Single-strike heavy burst (e.g. Loi Than Giang The).
- Multi-phase barrage/orbital/barrage (e.g. Van Kiem Tram Ma).

Do not homogenize every skill into one timing pattern. Every element must have its own authored texture, trail-ribbon style and motion, impact-spark behavior, ground decal/residue, and sound profile. Distinction must go beyond palette: never ship the same plasma explosion merely recolored. Document those design choices for each skill to support review.
