# lenhon.dev

The profile page of Le Nhon (Lê Nhơn on the Vietnamese page) at **lenhon.dev**: English at `/`, Vietnamese at `/vi/`. It introduces the work for grant applications, partners and studios, and links out to the two public libraries,
**Iso Props** ([props.lenhon.dev](https://props.lenhon.dev)) and the **VFX Store** ([vfx.lenhon.dev](https://vfx.lenhon.dev)).
Those sites stand alone. The page does not embed or preview them, and Isobaker, the private baking pipeline, is described
but never linked.

Vite + TypeScript + Tailwind CSS v4. Both pages are rendered to plain HTML at build time, so the hero is in the first
response and paints without waiting for any script. The entry script (under 4 kB) only adds the mobile menu, the copy buttons
and the card light. Fonts are self-hosted and the page's own code calls no outside origin.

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
| `src/facts.ts` | Every number, read at build time from the record it comes from. The build fails when a record cannot be read |
| `src/page.ts` | The template: head (canonical, hreflang, Open Graph, Twitter, JSON-LD Person and ProfilePage), header, sections, footer |
| `src/main.ts`, `src/style.css` | Menu, copy buttons, card light, and the styles (design notes below) |
| `src/site.config.ts` | Every outbound link and the contact address |

The sections, in order: hero (with the free-and-private split and the headline figures), **Projects** (`#work`: the two free
libraries, then Isobaker as private tooling), **Impact**, **Benchmarks** (`#evidence`), **Roadmap**, **About**, **Contact**.

### Where the numbers come from

None is typed into the copy. Each is read from a file that is the record of a release or a measurement:

| Figure | Source |
| --- | --- |
| VFX effects | `showcase/src/catalog-data.json` (free products) + `showcase/src/instanced-catalog.json`, counted the way the VFX Store counts them |
| Runtime allocation (< 0.5 B/frame) | `benchmarks/zero-gc.md`, written by `npm run bench:zero-gc`. `zeroGc()` refuses a FAIL, a row over the gate or a row count that disagrees with the result line |
| Iso Props packs, samples, collections | `src/data/props-facts.json`, refreshed from `https://props.lenhon.dev/packs/catalog.json` by `scripts/sync-props-facts.mjs` before each build. Without the network the committed snapshot is used. `--fetch` makes a failed fetch an error |
| Atlas memory budget | `src/data/vram-check.json`, copied by hand from the Isobaker release check, because that repository is private. Update its date with the numbers |

### Writing rules

- **Honest by construction**: every measurement states its method, the browser or device and the date. Nothing is a phone
  measurement yet, and the page says so. The roadmap is labelled a plan, not a promise.
- **Licences as they are**: Iso Props is free under the Isobaker Asset License v1.0 and is not open source. The VFX effects and
  runtime are MIT. Isobaker is the studio's proprietary in-house pipeline, labelled "Private tooling", and is never linked.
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
no link to the private repository, no semicolon in visible text, local references that exist, versioned media, the same
outbound links, figures and roadmap length in English and Vietnamese, the VFX status badge and target, Isobaker as an
unlinked private card, no intro code or intro media, `og.jpg` at 1200 × 630 and under 300 kB, the `_headers` CSP and cache
rules, sitemap and robots, and size budgets: one JS chunk, entry JS 4 kB, CSS 60 kB raw and 11 kB gzipped.

`test/page.test.mjs` renders both pages from the sources and holds the words and numbers to the rules above.

## Media

| File | Produced by |
| --- | --- |
| `public/media/props-street.webp` | A street scene from the Iso Props library (Isobaker Asset License v1.0) |
| `public/media/vfx-fire-dragon.webp` | A frame of Fire Dragon Crossing from the VFX Store (MIT) |
| `public/og.jpg` | `node hub/scripts/og-card.mjs` from the repository root (Playwright, set `CHROMIUM_PATH` if the bundled browser is missing) |

Every `/media` URL carries `?v=<first 10 hex of the file's SHA-256>`, so the year-long cache can never serve an old image.

## Design and motion

Dark, quiet and fast: a near-black ground with a masked dot grid and two soft glows behind the hero, hairline borders, one
gold accent and Inter at tight tracking. There is no intro: the hero is the first thing on screen.

- **Cards** are translucent with one hairline. With a mouse, a soft light follows the pointer and the edge lights up. The light
  is one fixed-size layer moved with `transform` from `--mx` and `--my`, and the edge glow is painted once and only fades, so
  moving the pointer composites and never repaints the card. There is no `backdrop-filter` on hover. On touch screens none of
  this runs.
- **Buttons and badges** move by a few pixels or fade: transforms and opacity only. "Live", "In active development" and "Next"
  carry a small pulsing dot.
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
| Build watch paths | include `hub/*`, `showcase/src/catalog-data.json`, `showcase/src/instanced-catalog.json`, `benchmarks/zero-gc.md`, `brand/*` |

Other branches build a preview, which is how a change is reviewed before it reaches `main`. There is deliberately no
`wrangler.toml`, so dashboard environment variables stay in effect. `.node-version` pins Node 22 for the build image.

The build writes `dist/_headers`: a one-year immutable cache for `/assets` and `/media`, and a CSP that allows this site
plus Cloudflare Web Analytics, whose beacon the lenhon.dev zone injects into every HTML page (script from
`static.cloudflareinsights.com`, reports to `cloudflareinsights.com`, no cookies). `scripts/check-dist.mjs` fails on any other
outside origin. The VFX store allows the same two origins.
`public/_redirects` keeps the short links `/vfx`, `/props`, `/github` and `/docs`.

`HUB_CONTACT_EMAIL` overrides the contact address (default `contact@lenhon.dev`).
