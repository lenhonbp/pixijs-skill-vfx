# Showcase migration: retain the current releases until each replacement passes

The public showcase is a preview and download catalog, not the Factory and not an A15 performance harness. Preserve each legacy ID, deep link and current downloadable release until the replacement passes.

- Cự Kiếm: eight native Instanced LVFX directions. The preview actors are not part of the download. Keep authored f90/3000 ms body contact separate from f120/4000 ms impact, and freeze f120 for 120 ms without deferring the mastered impact cue. Place artwork at the native 221 px ground range so the sword contact is not rescaled relative to the preview rig. Release `2026-12-04-cu-kiem-43e34a69` is off-anchor and needs a Factory rebake; the runtime and showcase must not offset it. It was baked from `staging-crown-phone-v1/raw`, whose rows are scaled 0.9 about the viewport centre (480, 270) while its caster/target anchors and `swordTipX/Y` are not: every row lands `0.1 × (viewportCenter − anchor)` off its feet, so the seal and orbit sit off the caster and the f120 Greatsword tip misses the target by (−10.2, −11.9) px at 0°. Its studio raw v2 rows also carry no actor band, so the adapter writes band 0 and all 16 FRONT orbit blades/tracers (`stream.ts` ORBIT_FRONT/TAIL_FRONT) draw behind the actors. Re-export the staging raw at the verified-6s scale (or invert the 0.9 scale about the viewport centre), carry the FRONT/SKY band per row into `actorBand`, then rebake, publish and point the catalog at the new release; the `cu-kiem` contract in `runtime/test/instanced.test.mjs` then becomes a hard test.
- Legacy release: 28 skills, 256 direction/tier files. Of these, 25 use five authored directional bakes (displayed in eight aim directions with mirroring), and three use one bake. Do not claim eight native art directions for the legacy catalog.
- Upgrade order: finish Kim Quang Trảm, then Kiếm Vũ and Kim Chung; then migrate projectile/channel and heavy area attacks; then controls, buffs, debuffs and remaining variants. Keep unrelated releases untouched.
- For each replacement: review its own choreography and contact anchors, confirm the eight views on desktop and mobile layouts, and test in a fresh app with the exact published SDK or clearly label its source-only format. Verify lossless anchor metadata, downloaded container hashes and budgets, and separately report physical A15 data if measured. Confirm target camera shake and audio are not duplicated by both the pack and the demo.
- The Instanced LVFX v3 showcase is not proof of compatibility with the npm 2.2.0 reader. Do not advertise a package-manager example until an exact published version can import both instanced symbols and play the download. A browser-generated ZIP adds a README to the release payload and is not byte-identical to the Factory upload ZIP. Keep the commercial multi-engine package separate from both.

## Factory intake receipt · 2026-12-04

Compared with Factory main `0fdbb4c5a4949f614140731a6839946ebd5d15fd`.
Keep the Factory source, Worker benchmark and private staging separate from this
public Pixi reader. The raw/commercial archive is also a separate product.

1. Confirm LVFX container header v1 and Instanced manifest v3 / LVQT v2. These
   version numbers are independent. Never load an unknown manifest version as v3.
2. Verify exact release hashes, all eight native directions, read order
   `viewport → local`, and the immutable audio metadata. Use the authored clock,
   not frame index multiplied by an assumed frame interval.
3. Check mobile transport ≤1,500,000 bytes per pack and decoded RGBA8
   <45,000,000 bytes per direction. Use the track and the Factory receipt to check
   local accent area strictly below 8,358 px². Fullscreen and total
   compositing costs have separate scope; this is not a whole-frame overdraw cap.
4. Keep visual contact, gameplay damage, frozen picture and audio separate:
   one main hit, one mastered stem, and either a baked hold or a runtime hold.
   Do not reuse private staging's measured audio offset as a universal browser constant.
5. Run `npm run check:instanced` (or pass `INSTANCED_DIR` pointing at the exact
   downloaded release), `npm run typecheck` and `npm run build`. Test a clean
   tarball install and compare the exported API to the npm dist-tag before
   changing install instructions. A local tarball does not count as a publish.
