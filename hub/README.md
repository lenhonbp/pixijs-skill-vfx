# lenhon.dev

The profile page of Le Nhon (Lê Nhơn on the Vietnamese page, Nhon Le in the structured data), technical founder of Le Nhon Studio, at
**lenhon.dev**: English at `/`, Vietnamese at `/vi/`. It is written for grant reviewers (cloud and web-platform programmes),
partners and studios: how the studio works (AI agents produce, automated gates verify, the founder signs off), the two
public libraries, **Iso Props** ([props.lenhon.dev](https://props.lenhon.dev)) and the **VFX Store**
([vfx.lenhon.dev](https://vfx.lenhon.dev)), the production line, the engineering standards with their evidence, and what
cloud compute would change. Those sites stand alone. The page does not embed them. The VFX card plays a short clip recorded
from the VFX Store's own preview of one skill instead (see Media). The two private repositories,
Isobaker (`iso-prop-tile-baker`) and `pixijs-vfx-factory`, are named and described but never linked. The page offers
evaluation committees read-only access to them on request, through Contact. The page links no
link-shortener address. The Showcase Runner button opens the VFX Store on the clip's skill and direction
(`HUB_SHOWCASE_RUNNER` can point it at another direct address).

Vite + TypeScript + Tailwind CSS v4. Both pages are rendered to plain HTML at build time, so the hero is in the first
response and paints without waiting for any script. The entry script (under 4 kB) only adds the mobile menu, the copy buttons,
the card light, the scroll reveal and the clip, which it loads and plays only while it is on screen and never with reduced
motion. Fonts are self-hosted and the page's own code calls no outside origin.

```sh
cd hub
npm ci
npm run dev       # http://localhost:5173 and /vi/
npm run build     # sync the Iso Props facts → typecheck → vite build → scripts/check-dist.mjs
```

From the repository root, `npm run check:hub` runs `hub/test/page.test.mjs` (no browser, no network).

## How the page is built

| File | Role |
| --- | --- |
| `index.html`, `vi/index.html` | Markers only (`<!--profile:en-->`, `<!--profile:vi-->`). A `pre` plugin in `vite.config.ts` replaces each with the rendered page |
| `src/content.ts` | Every word, in English and Vietnamese, from one function, so the two pages always carry the same sections and links |
| `src/facts.ts` | Every number, read at build time from the record it comes from. The build fails when a record cannot be read or contradicts itself |
| `src/page.ts` | The template: head (canonical, hreflang, Open Graph, Twitter, JSON-LD Person, Organization and ProfilePage), header, sections, footer |
| `src/main.ts`, `src/style.css` | Menu, copy buttons, card light, and the styles (design notes below) |
| `src/fonts.css` | Inter and JetBrains Mono, Latin, Latin Extended and Vietnamese subsets only |
| `src/site.config.ts` | Every outbound link and the contact address |

The sections, in order: hero (name and role, the free-and-private split and the headline figures), **Studio** (`#studio`:
the two AI agents, the human architect and the release rule), **Projects** (`#work`: the two live libraries, then the three
repositories, the public one linked and the two private ones not), **Pipeline** (`#pipeline`: the five gates with the error
codes their tools print), **Standards** (`#standards`: the zero-GC and memory measurements, then device frame pacing, audio
and the hybrid VFX design, each with its status), **Infrastructure** (`#infrastructure`: GPU compute, WebGPU, community
impact, and what a compute grant would produce), **Roadmap**, **About**, **Contact**.

### Where the numbers come from

This page is the studio's reference for its own figures: effect, pack and sample counts, the zero-GC and memory budgets and the
device results. Other pages follow it, not the reverse. None is typed into the copy. Each is read at build time from a file
that is the record of a release or a measurement, so a rebuild picks up a new release. The `lenhon-hub` Pages project rebuilds
on changes to `hub/` and to the files below that live in this repository. The Iso Props counts come from the live catalogue,
so after a Props release that adds packs, rebuild lenhon.dev (retry its latest production deployment) to refresh them.

| Figure | Source |
| --- | --- |
| VFX effects | `showcase/src/catalog-data.json` (free products) + `showcase/src/instanced-catalog.json` + `showcase/src/staged-catalog.json`, counted the way the VFX Store counts them |
| The clip's Zero-GC (badge and Standards row) | `benchmarks/zero-gc-van-kiem.md`, written by `npm run bench:van-kiem -- --out benchmarks/zero-gc-van-kiem.md`. `previewGc()` reads PASS or FAIL as recorded and refuses rows that disagree with the result |
| Runtime allocation (< 0.5 B/frame) | `benchmarks/zero-gc.md`, written by `npm run bench:zero-gc`. `zeroGc()` refuses a FAIL, a row over the gate or a row count that disagrees with the result line |
| Iso Props packs, samples, collections | `src/data/props-facts.json`, refreshed from `https://props.lenhon.dev/packs/catalog.json` by `scripts/sync-props-facts.mjs` before each build. Without the network the committed snapshot is used. `--fetch` makes a failed fetch an error |
| Atlas memory budget | `src/data/vram-check.json`, copied by hand from the Isobaker release check, because that repository is private. Update its date with the numbers |
| Device frame pacing, audio loudness and sync, hit-stop allocation | `src/data/factory-facts.json`, copied by hand from the private `pixijs-vfx-factory` repository (the commit and the source file of each figure are in the record). The device record keeps the first run (2 Dec 2026, failed, with its spikes) and the latest (7 Dec 2026, Studio Seal passed on Cự Kiếm and Vạn Kiếm Trảm Ma, reported by the founder). Until that run's JSON is in the factory repository, the page says so, prints no drift figure, and shows the iOS version as not recorded (`os: null`). `facts()` refuses a failed run without spikes at or over the gate, a pass without its skills and source, a true peak over its gate, and audio arrays of different lengths |

### Writing rules

- **Honest by construction**: every measurement states its method, the browser or device and the date. Lab results (headless
  Chromium) and device results (a named phone) carry different badges. The device frame-pacing result names the skills that
  passed, the date, the first failed run with its spikes, and where the report came from, and the effects not yet run on the
  phone are listed as not measured. Zero bytes per frame is claimed only for the hit-stop clock, the runtime as a
  whole is reported as its measured range. What is not measured yet is listed. The roadmap is labelled a plan, not a promise.
- **Only what the code does**: 8 view directions (not 16), the preflight checks the tools really run (footing, seams,
  supports, not watertightness), Web Audio clock scheduling and measured loudness (no audio buffer pool or named sync protocol
  is claimed). The tests reject those claims if they come back.
- **Licences as they are**: Iso Props is free under the Isobaker Asset License v1.0 and is not open source. The VFX effects and
  runtime are MIT. Isobaker and the VFX factory are private, labelled so, and never linked.
- **One way to count Iso Props**: "45 packs, 308+ samples across 7 collections", from one string in `content.ts`. Samples and
  collections are different counts and are never swapped.
- **Status is visible**: the VFX Store carries "In active development" and its target, zero-GC execution on PixiJS 7 and 8,
  next to what has been measured so far.
- **Figures read value first**: each figure is `<li><span class="fig">value</span> <span class="fig-label">label</span></li>`,
  so a screen reader and the copied text say "308+ samples", never a label from the next figure.
- **No semicolons** in the copy: write two sentences, or a colon. The tests read every string in `content.ts`.
- **Two languages, one shape**: a new string is added to both languages. Numbers and dates are formatted for the reader
  (`0.5` and `0,5`).

## Checks

`scripts/check-dist.mjs` gates the built `dist/` on both pages: head and social tags, hreflang, JSON-LD, section order and
unique ids, the skip link, the contact address and copy button, every measure carrying its method and source, licences named,
no link to either private repository, no semicolon in visible text, local references that exist, versioned media, the same
outbound links, figures and roadmap length in English and Vietnamese, the VFX status badge and target, the two private
repositories unlinked, five pipeline gates with their checks, device and lab standards kept apart with the not-yet-measured
callout, the GPU types under Infrastructure, no intro code or intro media, `og.jpg` at 1200 × 630 and under 300 kB, the
`_headers` CSP and cache rules, sitemap and robots, the VFX clip (muted, looping, inline, `preload="none"`, a poster, MP4
before WebM, its badge linked to Standards), no view-link.cx address, and size budgets: one JS chunk, entry JS 4 kB, CSS 64 kB
raw and 11 kB gzipped, the clip at most 400 kB per video file and 40 kB for its poster, no Cyrillic or Greek font files.

`test/page.test.mjs` renders both pages from the sources and holds the words and numbers to the rules above.

## Media

| File | Produced by |
| --- | --- |
| `public/media/props-street.webp` | A street scene from the Iso Props library (Isobaker Asset License v1.0) |
| `public/media/vfx-fire-dragon.webp` | A frame of Fire Dragon Crossing from the VFX Store (MIT), used by the social card |
| `public/media/vfx-van-kiem-tram-ma.{mp4,webm,webp}` | The VFX card's clip and its poster: Vạn Kiếm Trảm Ma as the VFX Store previews it at `/van-kiem-tram-ma/` (a preview, not a download), recorded by `node hub/scripts/vfx-preview.mjs`. The code is this repository's MIT runtime; the art is the studio's Factory handoff in `staging/` (see `staging/van-kiem-tram-ma/README.md`) |
| `public/og.jpg` | `node hub/scripts/og-card.mjs` from the repository root (Playwright, set `CHROMIUM_PATH` if the bundled browser is missing) |

Every `/media` URL carries `?v=<first 10 hex of the file's SHA-256>`, so the year-long cache can never serve an old image.

The clip is recorded, not drawn by hand. `vfx-preview.mjs` opens the built showcase (`showcase/dist`) on the skill's page in
headless Chromium, as vfx.lenhon.dev serves it, presses Replay with sound and loop off, pauses Playwright's fake clock (it
flows with real time until paused) and steps the page at 60 FPS, reading each frame back from the stage canvas. So the clip is the store's real output (camera, actors,
ribbon trails, the hit-stop) at full frame rate whatever the machine's speed. It keeps every second frame (30 FPS), runs to
the store's loop point, crops the 1000 × 580 stage to 1.6:1, and encodes H.264 and VP9 in two passes at the bitrate that fills
90% of the 400 kB media budget, with a WebP poster at the impact. The hit-stop the page states is measured: the skill is cast
again and stepped 1 ms at a time across the freeze. It writes `src/data/vfx-preview.json`: the page and catalogue it came
from, the commit, the measured hold and how many 60 FPS steps showed it, the aim and the heading, and every output file's
size and hash. It records at aim 45 (`--aim`, the store's `?aim=`) by default: the stage's canonical 45° yaw, where the caster,
the receiver and the two bystanders the ground wave throws all stand clear of one another (at 0 the near bystander stands right
in front of the receiver). `src/facts.ts` refuses to build when a file no longer matches its record, when
the skill is no longer a staged preview in `showcase/src/staged-catalog.json` under the same name, or when the device run does
not name it.

The badge is put together from those records: the chip from the device string, the frame rate from the device run, and
**Zero-GC only while `benchmarks/zero-gc-van-kiem.md` records a PASS**. That file is the run of the clip's own code
(`VanKiemTramMa`, written by `npm run bench:van-kiem -- --out benchmarks/zero-gc-van-kiem.md`), not the baked-pack rows of
`benchmarks/zero-gc.md`. Standards states its result either way. To record the clip again (from the repository root, after
`npm run build`):

```sh
node hub/scripts/vfx-preview.mjs --skill van-kiem-tram-ma --out vfx-van-kiem-tram-ma --aim 45
```

## Design and motion

Dark, quiet and fast: a near-black ground with a masked dot grid and two soft glows behind the hero, hairline borders, one
gold accent and Inter at tight tracking. There is no intro: the hero is the first thing on screen.

- **Cards** are translucent with one hairline. With a mouse, a soft light follows the pointer and the edge lights up. The light
  is one fixed-size layer moved with `transform` from `--mx` and `--my`, and the edge glow is painted once and only fades, so
  moving the pointer composites and never repaints the card. There is no `backdrop-filter` on hover. On touch screens none of
  this runs.
- **Buttons and badges** move by a few pixels or fade: transforms and opacity only. "Live", "In active development" and "Next"
  carry a small pulsing dot.
- **Scroll reveal.** Below the first screen, each block of a section (its heading, every card or list item, its notes) fades in
  and rises 14 px as it comes into view, once, with the hero's easing, up to five at a time 70 ms apart in reading order. Only
  `opacity` and the `translate` property move, so a card's own hover lift is untouched, and the script hands each block its own
  transitions back once it is in. Nothing on the first screen is ever hidden, and without the script, IntersectionObserver or
  with reduced motion nothing is. Print shows every block.
- **Reduced motion** (`prefers-reduced-motion`) turns every animation and transition off.
- **Copy buttons** use the Clipboard API with a textarea fallback, show "Copied" for 1.8 s and announce it in a polite live
  region. Every address is also a plain `mailto:` link.

### Performance, as measured

Measured on 8 Dec 2026 with a Playwright script against `wrangler pages dev` serving `dist/`, in headless Chromium 158 on a
Linux container (software rendering). These are lab numbers, not a real phone or laptop.

| Profile | FCP / LCP | CLS | Total blocking | Scroll frames over 20 ms |
| --- | --- | --- | --- | --- |
| Desktop, 1440 × 900 | 212 ms | 0 | 23 ms | 0 of 240 |
| iPhone 13 emulation, CPU slowed 4× | 376 ms | 0 | 182 ms | 0 of 240 |

The page transfers 167 kB on first load, most of it the two images below the fold. Moving the pointer across a card drops
a few frames in this headless browser, about as many as with every hover effect switched off.

## Deploy (Cloudflare Pages)

Project **`lenhon-hub`**, connected to this repository:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `hub` |
| Build command | `npm run build` |
| Build output | `dist` |
| Build watch paths | include `hub/*`, `showcase/src/catalog-data.json`, `showcase/src/instanced-catalog.json`, `showcase/src/staged-catalog.json`, `staging/*`, `benchmarks/zero-gc.md`, `benchmarks/zero-gc-van-kiem.md`, `brand/*` |

Other branches build a preview, which is how a change is reviewed before it reaches `main`. There is deliberately no
`wrangler.toml`, so dashboard environment variables stay in effect. `.node-version` pins Node 22 for the build image.

The build writes `dist/_headers`: a one-year immutable cache for `/assets` and `/media`, and a CSP that allows this site
plus Cloudflare Web Analytics, whose beacon the lenhon.dev zone injects into every HTML page (script from
`static.cloudflareinsights.com`, reports to `cloudflareinsights.com`, no cookies). `scripts/check-dist.mjs` fails on any other
outside origin. The VFX store allows the same two origins.
`public/_redirects` keeps the short links `/vfx`, `/props`, `/github` and `/docs`.

`HUB_CONTACT_EMAIL` overrides the contact address (default `contact@lenhon.dev`). The Showcase Runner button opens
`https://vfx.lenhon.dev/<skill>/?aim=<aim>` by default, the store page on the direction the clip was recorded in. `HUB_SHOWCASE_RUNNER` replaces it with another runner's own address, which the
button opens with `?skill=<skill>`. It must be the runner itself, never a link shortener (hub/test refuses view-link.cx).
