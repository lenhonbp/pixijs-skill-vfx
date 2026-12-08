# lenhon.dev

The profile page of Le Nhon, Technical Artist & Graphics Engineer, at **lenhon.dev**: English at `/`, Vietnamese at
`/vi/`. It introduces the work for grant applications, partners and studios, and links out to the two public libraries,
**Iso Props** ([props.lenhon.dev](https://props.lenhon.dev)) and the **VFX Store** ([vfx.lenhon.dev](https://vfx.lenhon.dev)).
Those sites stand alone. The page does not embed or preview them, and Isobaker, the private baking pipeline, is described
but never linked.

Vite + TypeScript + Tailwind CSS v4. Both pages are rendered to plain HTML at build time. The entry script (under 6 kB) only
adds the mobile menu, the copy-address button and the first-load cameo. Fonts are self-hosted and the page calls no outside
origin.

```sh
cd hub
npm ci
npm run dev       # http://localhost:5173 and /vi/
npm run build     # sync the Iso Props facts → typecheck → vite build → scripts/check-dist.mjs
```

From the repository root, `npm run check:hub` runs `hub/test/page.test.mjs` (no browser, no network) and `npm run check:stick`
runs the cameo's tests.

## How the page is built

| File | Role |
| --- | --- |
| `index.html`, `vi/index.html` | Markers only (`<!--profile:en-->`, `<!--profile:vi-->`). A `pre` plugin in `vite.config.ts` replaces each with the rendered page |
| `src/content.ts` | Every word, in English and Vietnamese, from one function, so the two pages always carry the same sections and links |
| `src/facts.ts` | Every number, read at build time from the record it comes from. The build fails when a record cannot be read |
| `src/page.ts` | The template: head (canonical, hreflang, Open Graph, Twitter, JSON-LD Person and ProfilePage), header, sections, footer |
| `src/main.ts`, `src/style.css` | Menu, copy button, cameo gate, and the styles |
| `src/intro/` | The first-load cameo (below) |
| `src/site.config.ts` | Every outbound link and the contact address |

The sections, in order: hero, **Projects** (`#work`), **Impact**, **Evidence**, **Roadmap**, **About**, **Support & contact**.

### Where the numbers come from

None is typed into the copy. Each is read from a file that is the record of a release or a measurement:

| Figure | Source |
| --- | --- |
| VFX effects | `showcase/src/catalog-data.json` (free products) + `showcase/src/instanced-catalog.json`, counted the way the VFX Store counts them |
| Runtime allocation (< 0.5 B/frame) | `benchmarks/zero-gc.md`, written by `npm run bench:zero-gc`. `zeroGc()` refuses a FAIL, a row over the gate or a row count that disagrees with the result line |
| Iso Props packs, models, collections | `src/data/props-facts.json`, refreshed from `https://props.lenhon.dev/packs/catalog.json` by `scripts/sync-props-facts.mjs` before each build. Without the network the committed snapshot is used. `--fetch` makes a failed fetch an error |
| Atlas memory budget | `src/data/vram-check.json`, copied by hand from the Isobaker release check, because that repository is private. Update its date with the numbers |

### Writing rules

- **Honest by construction**: every measurement states its method, the browser or device and the date. Nothing is a phone
  measurement yet, and the page says so. The roadmap is labelled a plan, not a promise.
- **Licences as they are**: Iso Props is free under the Isobaker Asset License v1.0 and is not open source. The VFX effects and
  runtime are MIT. Isobaker is private.
- **No semicolons** in the copy: write two sentences, or a colon. The tests read every string in `content.ts`.
- **Two languages, one shape**: a new string is added to both languages. Numbers and dates are formatted for the reader
  (`0.5` and `0,5`).

## Checks

`scripts/check-dist.mjs` gates the built `dist/` on both pages: head and social tags, hreflang, JSON-LD, section order and
unique ids, the skip link, the contact address and copy button, every measure carrying its method and source, licences named,
no link to the private repository, no semicolon in visible text, local references that exist, versioned media, the same
outbound links, figures and roadmap length in English and Vietnamese, `og.jpg` at 1200 × 630 and under 300 kB, the
`_headers` CSP and cache rules, sitemap and robots, and size budgets (entry JS 6 kB, cameo chunk 26 kB, CSS 45 kB).

`test/page.test.mjs` renders both pages from the sources and holds the words and numbers to the rules above.

## Media

| File | Produced by |
| --- | --- |
| `public/media/props-street.webp` | A street scene from the Iso Props library (Isobaker Asset License v1.0) |
| `public/media/vfx-fire-dragon.webp` | A frame of Fire Dragon Crossing from the VFX Store (MIT) |
| `public/og.jpg` | `node hub/scripts/og-card.mjs` from the repository root (Playwright, set `CHROMIUM_PATH` if the bundled browser is missing) |
| `public/logo-ink-v2*.webp` | The ink swipe behind the logo, desktop and mobile sizes |

Every `/media` URL carries `?v=<first 10 hex of the file's SHA-256>`, so the year-long cache can never serve an old image.

## First-load cameo

`src/intro/` plays a short visit in the header on the first load of a browser session: Bon, the stick figure from the VFX
Store (`showcase/src/stick-core.ts`, drawn with Canvas2D, no PixiJS), steps out of a door beside the logo, waves, points at the
logo with a bubble ("Hi, I'm Nhơn. Welcome to lenhon.dev") and walks back. It is a lazy chunk fetched only when it plays, on
a fixed canvas with `pointer-events: none` and `aria-hidden`, so it changes no layout.

It never plays with `prefers-reduced-motion`, Save-Data, a deep link, back/forward navigation or browser automation. A click,
Escape, a width change or a tab switch ends it. `/#hello` and the footer's replay button play it again. The visit is a pure
function of time, tested at seven widths by `npm run check:stick`.

## Deploy (Cloudflare Pages)

Project **`lenhon-hub`**, connected to this repository:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `hub` |
| Build command | `npm run build` |
| Build output | `dist` |
| Build watch paths | include `hub/*`, `showcase/src/catalog-data.json`, `showcase/src/instanced-catalog.json`, `showcase/src/stick-core.ts`, `benchmarks/zero-gc.md`, `brand/*` |

Other branches build a preview, which is how a change is reviewed before it reaches `main`. There is deliberately no
`wrangler.toml`, so dashboard environment variables stay in effect. `.node-version` pins Node 22 for the build image.

The build writes `dist/_headers` (a self-only CSP and a one-year immutable cache for `/assets` and `/media`).
`public/_redirects` keeps the short links `/vfx`, `/props`, `/github` and `/docs`.

`HUB_CONTACT_EMAIL` overrides the contact address (default `contact@lenhon.dev`).
