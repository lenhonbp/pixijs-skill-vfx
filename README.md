# PixiJS Skill VFX

[![Live demo](https://img.shields.io/badge/Live_demo-Cast_a_spell-d6b477?style=flat-square)](https://vfx.lenhon.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-83bfd6?style=flat-square)](LICENSE)

**High-performance, zero-GC skill VFX runtime for PixiJS v7 and v8 (WebGL backend),
engineered for high-cadence mobile H5 gaming and resource-constrained environments.**

**Free runtime. Instant magic.** 10 ready-to-play modern & Next-Gen skills.
A lightweight, zero-runtime-dependency VFX runtime with a responsive,
interactive showcase. Commercial use welcome.

[Try the live collection →](https://vfx.lenhon.dev/) · [Lenhon.dev hub](https://lenhon.dev) · [Runtime docs](runtime/README.md) · [Pack format](docs/pack-format.md) · [Isometric map contract](docs/iso-map-contract.md)

## Quick start

```ts
import { VfxPlayer } from '@lenhonbp/pixijs-vfx-runtime';
const vfx = await VfxPlayer.create(app, { packs: ['vfx/my-skill.vfxb'] });
vfx.play('my-skill', { from: caster, to: target });
```

```sh
npm install @lenhonbp/pixijs-vfx-runtime
```

Get packs from the showcase's **Download kit (.zip)** / **Desktop pack** buttons
or from hosted releases (see [docs/pack-hosting.md](docs/pack-hosting.md)), and
serve them from your app's public directory.

## Use it from an AI coding agent

[`skills/lenhon-vfx`](skills/lenhon-vfx/SKILL.md) is an agent skill (Claude Code,
Codex and other `SKILL.md`-compatible agents) that wires the free packs into an
existing PixiJS project: it installs the runtime, downloads the chosen packs and
writes the integration. It plays baked effects only; it does not author new ones.

```sh
npx skills add lenhonbp/pixijs-skill-vfx   # or copy skills/lenhon-vfx into your agent's skills folder
```

Then ask your agent, for example: *"add Lenhon's Giant Sword VFX to my PixiJS
game, played from the hero to the enemy"*.

## Built for your game

- **v3.0.0 zero-GC architecture** — event pooling (`reuseEvents: true`) and handle
  recycling (`recycleHandles: true`) are on by default, so steady-state playback hands
  out one shared event object per type and reuses pooled handles instead of allocating.
  Measured baked playback in the main render loop stays at 0.000–0.293 B/frame of runtime
  allocation across 30 runs, under the studio's < 0.5 B/frame gate
  ([benchmarks/zero-gc.md](benchmarks/zero-gc.md)). Passing `false` for either option
  restores the 2.x behaviour and gives up that guarantee.
- **PixiJS v7 and v8** — the same browser smoke tests run against Pixi 7.4.3 and
  Pixi 8.23.0 in CI. GPU shader extras (colour ramps, `FlowTrail`,
  `GroundDissolveFilter`) need Pixi 8 on WebGL; elsewhere ramps fall back to tinted
  sprites, the dissolve to the baked fade, and `FlowTrail.supported(app)` reports
  false. WebGPU is on the roadmap (experimental, not covered by tests yet).
- **10 active free skills** — Instanced LVFX v3 (`cu-kiem`), 5 Next-Gen 4-phase
  skills (`hoa-long-pha-thien`, `loi-than-giang-the-nextgen`, `bang-phong-kiem-vu`,
  `kim-chung-tran-ma`, `phong-loi-than-kich`), and 4 staged / V23 SkillSpec v2
  previews (`van-kiem-tram-ma`, `loi-than-giang-the`, `han-bang-kiem-tran`,
  `xich-viem-doat-menh`). The 28 first-generation legacy packs have been retired
  (see [docs/storefront-catalog.md](docs/storefront-catalog.md#retired-legacy-vfx-28-items)).
- **Actor tracks** — `handle.pose('caster')` / `handle.pose('target')` provide
  interpolated movement, lift, visibility and facing. Dashes and flight move
  the showcase's stick-figure caster, with grounded shadows and hit reactions.
- **Ordered, independently scaled layers** — crisp details and additive glow,
  with per-skill quality presets and selective 60 FPS. Most casts use up to three
  ordered layers; Stone Skin preserves its exact five-layer draw order.
- **Desktop and mobile packs** — the showcase lazy-loads only the selected
  skill, and releases the previous pack.
- **Gameplay feedback** — pooling, cue events, optional screen shake and
  hit-stop. The showcase adds sound hints, looping and a cast synchronized to each pack's release cue.
- **Measured zero-GC** — 50-100 concurrent skills at 60 and 120 FPS stay under
  100 B/frame of runtime allocation with no major GC; `npm run bench` gates it
  and writes [benchmarks/latest.md](benchmarks/latest.md). `npm run bench:zero-gc`
  holds baked playback (1 and 10 live casts per pack) to < 0.5 B/frame and writes
  [benchmarks/zero-gc.md](benchmarks/zero-gc.md). That budget assumes the player's defaults
  `reuseEvents: true` and `recycleHandles: true`; turning either off allocates per event or per
  `play()` and breaks it (see [runtime/README.md](runtime/README.md#allocation-and-pooling)). Instanced packs (Cự Kiếm) are
  measured apart, with `--instanced cu-kiem --out benchmarks/zero-gc-instanced.md`:
  [benchmarks/zero-gc-instanced.md](benchmarks/zero-gc-instanced.md) records one live
  cast under the gate in all eight directions and ten live casts not yet under it
  (most of what they allocate is in `InstancedPlayback.place()`).
- **Stick-figure demo caster** — a procedural 3D skeleton (`showcase/src/stick-core.ts`, drawn
  with Pixi sprites in `stick.ts` or with Canvas2D in `stick-canvas.ts`, no
  sprite sheet) turned to any of the eight ground directions and projected with the packs'
  isometric camera. Its pose is a function of the playback clock and the pack's `windup`
  and `release` cues (thrust, slam, open, point or lunge, by skill category), so it lands
  each cast on the effect's own beat; the casting hand follows the pack's `hand_r` anchor,
  and a face (eyes, brows, mouth) and a swinging ponytail with a gold tie (which tells front from back) take the mood of the
  skill's category: a glare and a shout for attacks, a steady channel, a roar for area blasts,
  a laugh for buffs, a smirk for control and a sneer for curses. lenhon.dev's inspector uses
  the same figure, and its landing page greets a first-time visitor with a short cameo of it,
  small enough to live in the header bar and named Bon (a door rises beside the logo and swings open, Bon walks out of it at
  a walking pace, says hello, introduces the site and goes back in; about 15 s, and it keeps playing while the page scrolls).
- **English + Vietnamese** names, searchable collection, shareable skill links,
  copyable integration snippets and per-skill desktop/mobile pack downloads.

Only baked assets are distributed: no procedural authoring factory or baker
implementation is included. The runtime and showcase remain MIT.

The showcase pairs a searchable effect library with a live stage. Preview all
eight cast directions against Stage, Dark, Light or Alpha backgrounds, then
download the complete effect kit or copy its integration code. On phones the
effects sit in a three-row rail that scrolls sideways right under the stage, so
browsing and playback share one screen, and the technical details open in a sheet.

## Collection loading

Active instanced and Next-Gen bundles load directly from their immutable CDN
URLs declared in `showcase/src/instanced-catalog.json` and
`showcase/src/next-gen-catalog.json`; staged previews load same-origin assets
from `fx/`. You only need the packs selected for your game; the showcase loads
the selected skill and direction on demand.

## Current collection and future releases

**All 10 effects in the current collection are Free.** The current priority is a
polished, useful showcase for those effects. Premium VFX will be developed later;
there are no Premium product listings, trailers, prices or checkout links in the
production catalog.

The catalog keeps support for future Premium releases in its data model and
isolated test fixtures. Those fixtures do not represent announced products and
are not included in the deployed page.

See [storefront catalog maintenance](docs/storefront-catalog.md) for product data,
release requirements and the boundary between public previews and paid delivery.

## Run the showcase locally

```sh
npm install
npm run dev:showcase
# Production: npm run build
# Browser smoke (build first): npm run check:runtime
# Types: npm run typecheck
# Catalog: npm run check:catalog
```

The live showcase is deployed on Cloudflare Pages at [https://vfx.lenhon.dev/](https://vfx.lenhon.dev/),
and the Lenhon.dev hub is at [https://lenhon.dev](https://lenhon.dev). This repository does not deploy to GitHub Pages.

## License

© 2026 Le Nhon Studio <contact@lenhon.dev> · [MIT license](LICENSE).
The runtime, showcase code, Free collection and public format examples are MIT
licensed. Keep the copyright and license notice when redistributing runtime code.
Character artwork (c) 2026 lenhonbp; excluded from the MIT licence.
Any future Premium release will state its customer terms separately. Existing
MIT grants on previously published material remain unchanged.
