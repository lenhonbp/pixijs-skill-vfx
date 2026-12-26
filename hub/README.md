# lenhon.dev

The front page of Le Nhon Studio: its skill effects and isometric props for 2.5D games, shown working. English at `/`, Vietnamese at
`/vi/`. It leads to [vfx.lenhon.dev](https://vfx.lenhon.dev) and [props.lenhon.dev](https://props.lenhon.dev), where the files are.

```sh
cd hub
npm ci
npm run dev       # http://localhost:5173 and /vi/
npm run build     # refresh the prop counts, typecheck, vite build, scripts/check-dist.mjs
```

From the repository root, `npm run check:hub` runs `hub/test/page.test.mjs` (no browser, no network).

## How it is built

Vite and TypeScript, no framework. Both pages are plain HTML at build time and complete without the script.

| File | Role |
| --- | --- |
| `src/content.ts` | Every word, English and Vietnamese, from one function |
| `src/facts.ts` | Every number, read from the file that records it. The build fails when it cannot be read |
| `src/page.ts` | The markup, one template for both languages |
| `src/main.ts` | The five films, the strike moment by moment, the copy buttons |
| `src/hall.ts` | The building that can be turned, lit and opened (WebGL, loaded when it comes near). Without WebGL the still picture stays |
| `src/style.css`, `src/fonts.css` | The look; Inter and JetBrains Mono (SIL OFL 1.1), Latin and Vietnamese only |
| `src/site.config.ts` | Every address it links to |

| Number | Source |
| --- | --- |
| Effects, their length and directions | `showcase/clips.json`, `showcase/packs.json` |
| Packs and items of props | `src/data/props-facts.json`, refreshed from the live library before each build; offline the committed snapshot is used |
| Address of the pack licence | `showcase/release.json` |

## Rules for the words

Say what a visitor can check. A measurement names the released version it was made with, its date and its method. The effect packs, the props and the player have three
different licences and are never lumped together: only the player is open source. The two libraries are made for different camera angles, and
the page says so. No semicolons and no dashes in the copy, and a new string goes into both languages.

## Pictures and film

All of it is the studio's own work, © 2026 Le Nhon Studio, and not under the MIT license of the code. `public/media/`:

| File | What it is |
| --- | --- |
| `showpieces/ID-1600.mp4`, `showpieces/ID-960.mp4` | The five showpieces, 6 to 9 s, 60 frames a second, with sound: one for computers, one for phones. Films only: no pack, no download, no licence |
| `showpieces/ID-1600.webp`, `-960.webp`, `-tile.webp` | Their stills, for the player and for the row below it |
| `wall/ID.webp` | The posters in `showcase/clips/`, cropped |
| `strike.webp` | 40 pictures of White Tiger Rends the Earth, 0.1 s apart, 8 by 5 |
| `layer-*.webp` | One moment of White Lotus Closing Light, layer by layer, from its pack |
| `eight-ways.webp` | Phoenix Descent at one moment in all eight directions, from its packs |
| `city-*.webp`, `lineup.webp` | Props from the library |
| `hall-*.webp` | Guild Hall from the Hoi An Quarter pack: colour with and without roof, surface, and depth, shadow and roof in one; 4 by 2 views |

Every `/media` address carries `?v=` and the first ten hex digits of the file's SHA-256, so a cache never serves an old file. A new file goes up
one deployment before the page that shows it, so no visitor asks for it too early. `404.html` answers for what is missing.

## Deploy

Cloudflare Pages project `lenhon-hub`: branch `main`, root `hub`, command `npm run build`, output `dist`. Watch paths: `hub/*`,
`showcase/clips.json`, `showcase/clips/*`, `showcase/packs.json`, `showcase/release.json`. The build writes `dist/_headers`: a year of
cache for `/assets`, four hours for `/media`, and a policy that allows this site and Cloudflare Web Analytics. `HUB_CONTACT_EMAIL` overrides the
contact address. `public/_redirects` keeps the short links `/vfx`, `/props`, `/github` and `/docs`.
