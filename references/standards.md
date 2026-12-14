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

## Anti-Formulaic Wind-up / Telegraph Monotony Standard

These rules apply to every skill's telegraph and wind-up, including caster- and target-centered effects:
- FORBID default concentric rotating magic circles or decals beneath a caster's or target's feet during telegraph/wind-up. Do not reuse an identical spinning-circle treatment across skills.
- Telegraphs must communicate the skill's specific motion, element, and threat direction. Prefer varied, authored cues such as energy compressing directly onto the weapon; high-frequency weapon vibration or distortion; screen-to-center implosion vectors; localized shadow compression; directional air pressure; or physical ground freezing/scorching that follows directional vectors. These are alternatives to generic circles, not a new one-template checklist.
- Target lock-on must not use a generic ground circle beneath an enemy. Show directional pinning instead, such as blade barbs, shadow tendrils, or air compression aligned with the attack.
- Make the tell legible at gameplay scale and consistent with the attack's actual direction and impact area.

## Anti-AI-Texture & Crack Geometry Standard

- FORBID generic organic, AI-diffusion-style cracks with soft, airbrushed glow edges. Environmental decals must not rely on blurry gradient glows; use crisp alpha edges and high contrast.
- Cracks must have material-specific geometry and breakup:
  - Ice / crystalline: hard geometric polygonal shards; sharp 60°/120° faceted fracture lines; razor-sharp alpha clipping with a strict threshold; and distinct refraction-highlight rims.
  - Earth / stone: layered, stepped-depth fractures with visible physical rubble displacement.
  - Lightning / plasma: jagged scorch tears with micro-fissures and high-contrast carbonized edges.
- Keep fracture silhouettes decisive and readable. Do not substitute blurred glow, soft diffusion, or a generic branching texture for the material's physical structure.
