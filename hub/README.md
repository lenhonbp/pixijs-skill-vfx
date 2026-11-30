# lenhon.dev Hub

Static landing page and Asset Explorer for **lenhon.dev**: it links the VFX store
([vfx.lenhon.dev](https://vfx.lenhon.dev), this repo's showcase) and **Iso Props (Powered by
Isobaker)** ([props.lenhon.dev](https://props.lenhon.dev)), with a card for every released
effect and prop pack.

Vite + vanilla TypeScript + Tailwind CSS v4. Every card is rendered into `index.html`
at build time from the specs snapshots, so the deployed page is plain HTML/CSS with a
~10 kB entry script for tabs, filters, hover previews, copy and downloads. Fonts are
self-hosted; nothing is loaded from third parties except packs from the R2 CDN.

```sh
cd hub
npm ci
npm run dev       # http://localhost:5173
npm run build     # typecheck → vite build → scripts/check-dist.mjs gate
```

## What the page does

- **Narrative** (top to bottom, gated by `check-dist`): **Hero** (value proposition, *Explore the showcase* and *Live demo*
  entry points, the architecture numbers: 60–120 FPS, ≤ 65 B/frame, < 45 MB A15 VRAM, and a live capture whose *Inspect live*
  button opens the same inspector as a card) → **Live showcase** (`#assets`; **Phố Cổ**, the featured Iso Props collection, is the first full-width item of the Iso Props tab, injected by `src/data/props-feature.ts`, and `/#pho-co` opens that tab on it) → **Technical deep-dive and feature matrix** (`#pipeline`: the
  pipeline log, the runtime snippet with a Copy button, VFX Skills compared with Iso Props, the docs) → **Architecture & spec
  proof** (`#proof`: Zero-GC, A15 Verified, one anchor) → footer. The showcase comes before any explanatory section, so a phone
  reaches the filter toolbar within about one screen (it used to sit 3,600 px down, below the philosophy and the featured collection).
- **Curated showcase**: the Hub shows a selection, not the catalogue: one effect per element (`FEATURED` in `src/data/catalog.ts`)
  and four prop packs, after Phố Cổ on the Iso Props tab. Each grid ends with a *Browse all* tile to its store, and the bar above the
  grid links to the whole collection of the open tab. Filtering, search and every download live on the stores (vfx.lenhon.dev,
  props.lenhon.dev), so the Hub never competes with them. An old `/#inspect/<id>` link to an asset the Hub does not show opens it on
  its store page.
- **Cards** are a glance: poster (with its element), name, the three standard performance badges (**A15 Verified** or **Desktop
  Tier**, **60–120 FPS**, **Zero-GC**, from the measured decoded VRAM: ≤ 45 MB is A15 Verified) and Test Live, which opens the asset
  on its store. Showcase posters are **pure VFX**: no character, caster or dummy is in any capture.
- **Quick inspector** (click a preview, or open `/#inspect/<id>`): play/pause, a frame scrubber,
  0.5× / 1.0× speed, Dark Studio / Iso Grid / Ground Scorch backdrops, a live HUD (VRAM,
  frame, time, bounds) and one link out, *Test Live & download*. It plays the straight (0°) cast of the pack that suits the screen;
  the other directions, the other pack and the Actor Dummy are the VFX Store's job. Effects play the released `.vfxb` from the R2 CDN through this repo's
  runtime (`../runtime/src`) on PixiJS 8.23, with the showcase's ground squash, impact layers
  and ground dissolve; hitstop and shake are off so the scrubber maps 1:1 to frames. A
  desktop/mobile switch loads either pack. Props turn their landmark prop through the eight
  facings of Isobaker's native 2× bake on a 2D canvas over a 1/√3 grid. PixiJS and the
  runtime load only when an effect is first inspected; the inspector frame loop swaps
  precomputed HUD strings and allocates nothing of its own.
- **What moved to the stores**: the eight cast directions, the desktop/mobile pack switch, the Actor Dummy and every download
  (`.vfxb`, JSON + WebP, prop ZIPs) are on vfx.lenhon.dev and props.lenhon.dev. The inspector engine (`src/preview/vfx-engine.ts`)
  still carries the direction and dummy machinery (it is what the Store's stage is built on, and `check-dist` still gates the
  target-post asset), but the Hub's quick inspector does not expose it.
- **First-load cameo** (`src/intro/`): on the first load of a browser session Bon, the dummy (about 43 px, as tall as the
  57 px header allows), plays a ~15 s visit in the header bar, at a walking pace. A small door rises out of the floor beside the
  logo, its leaf (hinged on the right) swings toward the viewer and light pours out of the doorway and onto the floor, with
  dust drifting up through it; the light breathes and flickers for as long as the door is open. The door stands at the back of
  the stage and Bon walks out of it along the packs' isometric ground, heading down-left toward the front: it fades in standing
  in the doorway and walks out past the leaf (Bon is drawn above the frame and the light, so nothing of the door is ever laid
  across its body), the light surges as it crosses the threshold, and it walks on until it is clear. It turns to the page and
  waves with a "Hello!" bubble, walks to the logo and points at it (a gold outline spreads out from the logo; the logo itself is softened by up to 2.4 px of blur and a little dimming from the moment Bon sets off for it, about 3 s, and snaps into focus as its hand reaches it; behind the lockup there is a hand-brushed ink swipe (a dense flat-brush stroke with a frayed head and tail of bristle tongues, loose slivers past its edges, dry slits and ragged flecks, generated once from a seeded script, not a geometric shape), static at rest and about 0.12 brighter for a second while Bon's hand is on the logo, with the wordmark at 8.3:1 or better and the gold ".dev" at 5.0:1 or better over its brightest pixel) with "Hi, I'm Bon. /
  Welcome to lenhon.dev", then walks back the same way and goes in through the doorway heading up-right with its back to the
  page; the door swings wide to take it, shuts and sinks into the floor. The bubbles hang under the header with a tail up to Bon.
  Every step is on the ground it covers: footsteps follow the distance walked, the body only moves in the direction it faces,
  and the stance foot never slides (tested). Bon has a ponytail tied with a gold band, a rope of constant length that
  sways on the clock, streams back as the chest leans, bounces with the steps and whips at a cast's release. It is one
  transparent canvas fixed to the top of the viewport, where the sticky header is (`pointer-events: none`, `aria-hidden`, no layout
  change; CLS is identical with and without it), so **it plays on, in place over the header, while the page is scrolled**. It
  never loads PixiJS: the same `stick-core.ts` figure is drawn with Canvas2D, so the whole cameo is a ~12 kB lazy chunk fetched
  only when it is about to play, and `check-dist` gates its size, that it is not in the entry and that it holds no Pixi code.
  *When*: once per browser session (`sessionStorage`, set when it starts, so a reload in the same tab does not repeat it);
  never with `prefers-reduced-motion`, Save-Data (and then the logo is never softened), a deep link (`#section`, `#inspect/...`), back/forward navigation or browser
  automation (`navigator.webdriver`); a tab opened in the background waits until it is looked at. *Ending it*: a click or tap,
  or Escape, ends it at once with a short fade, as does a change of the window's width or switching tab; scrolling (wheel,
  touch, keys) and a phone's address bar growing and shrinking do not. *On demand*: `/#hello` or the footer's "Replay intro"
  button play it again, wherever the page is scrolled (an explicit request, so also under reduced motion). The visit is data:
  `intro/script.ts` computes position, heading, footsteps, wave, point, face, door and bubbles as a pure function of the time
  from the logo's measured box (7 layouts from 320 to 1920 px are tested for continuity, for the walking pace, for moving only
  where it faces, for Bon only being in the doorway while the door is wide open, and for each bubble being typed in full:
  `npm run check:stick`), and `intro/door.ts` draws the door, light, dust, bubbles and highlight.
- **Tech Docs** in the nav jumps to the on-page `#pipeline` section (marked *Docs v1.4 · soon*)
  until docs.lenhon.dev is deployed; `/docs` and `/#docs` land there too.

## Responsive rules

Tested at 320, 360, 375, 390, 430 (phones), 844×390 (landscape phone), 768, 1024, 1280, 1440, 1920 and 2560 px.
No horizontal overflow at any of them; every image has intrinsic `width`/`height` (zero layout shift).

- **Breakpoints**: `sm` 640 (2 columns), `lg` 1024 (3), `xl` 1280 (4), `2xl` 1536 (5, the shell widens to 96 rem).
  The header switches to the full nav on a custom `desk` variant: ≥1280 px, or ≥1024 px with a mouse
  (`pointer: fine`), so a tablet in landscape keeps the menu button instead of a cramped nav row.
  Every grid is `grid-cols-1` first (`minmax(0, 1fr)`); an implicit `auto` column let a long install
  command widen the hero past the screen.
- **Touch** (`pointer: coarse`, tablets included): buttons, tabs, chips, the scrubber, menu links, footer
  links and the Copy / Pause buttons are ≥ 44 px (small controls get an invisible hit-area halo).
- **Type**: nothing below 11 px; the faint text colour meets WCAG AA (4.5:1) on every surface.
- **Phones** (≤ 639 px, and landscape phones): the asset grid turns into compact two-up tiles (poster with its element, name,
  tier badge). A tap anywhere on a tile opens the inspector, which carries the description, specs, Test Live and every download.
  The hidden card parts stay in the HTML. The page is ~8,900 px tall on a 375 px phone (the featured-collection groups and the
  proof cards are swipeable rows, the feature matrix stacks its columns, the hero is ~700 px with the install command left to
  the deep-dive's Copy button); the hero, filter toolbar and first tiles are all within the first 1.2 screens.
- **Landscape phones** get a two-column inspector (stage | controls) and a header that scrolls away.
- The mobile menu closes on a link, Escape, an outside tap and when the viewport becomes desktop-sized;
  a back-to-top button appears once the explorer has scrolled past the top.

## Deploy (Cloudflare Pages)

Project **`lenhon-hub`**, connected to this repository:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `hub` |
| Build command | `npm run build` |
| Build output | `dist` |
| Build watch paths | include `hub/*`, `showcase/public/packs-release.json`, `showcase/public/packs/free/index.json` |

Add `lenhon.dev` as its custom domain (the apex needs the zone on Cloudflare DNS).
Setting `hub/*` as an *exclude* watch path on the `vfx-store` project avoids rebuilding
the showcase for Hub-only changes. The build also reads `../runtime` and `../showcase/src/zip.ts`,
which Pages has because it clones the whole repository.

There is deliberately no `wrangler.toml`: Pages would treat it as the source of truth and
ignore dashboard environment variables such as `HUB_GUMROAD_URL`. `.node-version` pins
Node 22 for the build image (Vite 8 needs ≥ 22.12).

The build writes `dist/_headers`: a self-only CSP whose single outside origin is the R2 CDN
from the release pointer (`connect-src`), `blob:` images for the runtime's sheet decoding,
and a one-year `immutable` cache for `/assets` and `/media`. That is safe because neither is ever
referenced by a fixed name: Vite hashes `/assets` files (the two actor SVGs live there too), and every
`/media` URL carries `?v=<first 10 hex of the file's SHA-256>` computed at build time
(`catalog.ts#media`). A re-captured poster therefore gets a new URL and no browser or CDN can keep
showing the old one; `check-dist` fails the build if a media reference is unversioned or its hash
does not match the shipped file. `public/_redirects` adds `/vfx`, `/props`,
`/github` and `/docs` short links.

## Configuration

`src/site.config.ts` holds every outbound link. Two can be set as Pages environment
variables without a code change:

- `HUB_GUMROAD_URL`: Gumroad storefront. While empty, cards show no Gumroad button and the
  footer store card says **coming soon**. Per-asset product links go in `gumroadProducts`.
- `HUB_CONTACT`: contact link (default: the `mailto:` from this repo's package.json).

The VFX download and inspector URLs follow `showcase/public/packs-release.json`, so a factory
release PR moves them with the showcase. Outside this repository the committed
`src/data/release.json` snapshot is used. `HUB_PACKS_BASE` points a build at another copy of
the same release (for local browser tests against same-origin packs).

## Phố Cổ collection data

The Hub uses `https://props.lenhon.dev/packs/catalog.json` as the source of truth for the featured collection, direct gallery links, counts and real art. Cloudflare's Hub build checks it again before compiling the static page. A connectivity failure keeps the committed last-known-good snapshot; invalid metadata fails the build. No runtime cross-site fetch or automatic ZIP download. To refresh the offline snapshot explicitly, run `node hub/scripts/sync-props-feature.mjs --fetch` at the repo root and commit the verified output. The retired Hub starter-kit tile is not regenerated by the props card importer; its original destination and archive are untouched.

## Keeping up with a Free release

The Hub's numbers and pictures are snapshots of one Free release, and its download and inspector
links follow `showcase/public/packs-release.json`. After a factory release PR moves that pointer,
refresh the snapshot so the two agree (a stale snapshot is only a build warning, so it is easy to miss):

```sh
node skills/lenhon-vfx/scripts/fetch-packs.mjs --all --out showcase/public/packs/free
node hub/scripts/vfx-specs.mjs showcase/public/packs/free > hub/src/data/vfx-specs.json
# capture + frame the media (see the next section), then update src/data/release.json to the pointer
```

A rebake changes frame counts, so re-check each rebaked effect's poster frame: the ids go to
`vfx-media.py` as separate arguments (`python3 -I hub/scripts/vfx-media.py <frames> <out> id1 id2 … [reel]`),
and its `PEAK` table holds the chosen frame per effect (the 2026-11-28-7f72be2 rebake re-picked Sword Rain and Frost Nova).

Tiers follow from the new sizes automatically (the 2026-11-28-efdfd3a rebake moved Dragon Breath from
45.2 to 44.3 MB, i.e. from Desktop Tier into A15 Verified).

## Data and media (all generated)

| File | Produced by |
| --- | --- |
| `src/data/vfx-specs.json` | `node hub/scripts/vfx-specs.mjs showcase/public/packs/free`: decodes every desktop and mobile pack (FPS, frames, layers, sheets, decoded VRAM) |
| `public/media/vfx/<id>.webp` / `.mp4`, `reel.mp4` | `hub/scripts/capture-vfx.mjs` (deterministic 30 FPS frames of the showcase canvas, **pure VFX**: caster, dummy, shadows, stage floor and compass hidden, `#0d1117` background) → `hub/scripts/vfx-media.py` (frames each effect from where it actually draws; the poster frame for each effect is chosen by eye in its `PEAK` table, the moment the effect is fully formed) |
| `src/data/props-specs.json`, `public/media/props/*` | `python3 -I hub/scripts/props-media.py <iso-prop-tile-baker> hub` after `npm run pages:build` there (card art, hover strip, 2× inspector turntable, sprite sizes, 1/√3 projection check) |

The build warns when `showcase/public/packs/free/index.json` no longer matches the specs
snapshot, i.e. when a new release needs the media and specs regenerated. `check-dist`
fails the build if the target post asset is missing or not under 100 kB (or a caster asset or other stale actor asset ships), if a card's glance badges are not the standard three (tier, 60–120 FPS, Zero-GC) or its *Specs & downloads* lacks the engine, format and VRAM rows, if a tier badge disagrees with
the measured VRAM, if the sections are out of narrative order or the sticky toolbar is missing or lost its scroll-snap, if the CSP does not allow the pack CDN, or if the entry script grows past
20 kB.
