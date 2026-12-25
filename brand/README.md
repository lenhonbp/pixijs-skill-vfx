# lenhon.dev brand kit

One source for the look shared by **lenhon.dev** (`hub/`), **vfx.lenhon.dev** (`showcase/`) and **props.lenhon.dev**
(the Isobaker repo, `lenhonbp/iso-prop-tile-baker`).

| File | What it is |
|---|---|
| `tokens.css` | Raw tokens (`--lh-*`: surfaces, text, accents, Inter / JetBrains Mono stacks, radius, 56px chrome height, frame and gutter), the shared footer `.lh-footer` and the `.lh-btn` button primitives. |
| `chrome.mjs` | Markup for the footer (`footer({...})`) and the `maker` record it credits. Import it from TypeScript (types in `chrome.d.mts`) or Node. |
| `fonts.css`, `fonts/` | Self-hosted variable Inter and JetBrains Mono (latin + vietnamese, SIL OFL 1.1) for sites that do not bundle `@fontsource-variable` (props and the showcase). The hub imports the `@fontsource` packages instead. |

## Rules

- Type: Inter for text and headings (semibold, tight tracking), JetBrains Mono for labels, numbers and the wordmark. No serif.
- Each product site stands alone. There is no cross-site strip, and vfx.lenhon.dev and props.lenhon.dev do not link to each other: someone who arrives at props.lenhon.dev sees an asset library, not a network of sites. The page starts with the site's own 56px header. lenhon.dev is the maker's profile and the one place that presents both as projects.
- Footer is `footer()`. Its last link is the maker credit, "A project by Le Nhon" (pass `credit` for another language: Vietnamese pages write the name with diacritics, "Một dự án của Lê Nhơn"), pointing to lenhon.dev, which introduces the person and the projects. That is the only shared link.
- Colour: gold `--lh-gold` is the brand colour every site keeps for brand moments. Text never goes dimmer than `--lh-faint` (AA on ink).
- A site may set `--lh-frame` and `--lh-gutter` to match its own content column.

## Using it

```sh
# The hub imports ../../brand/tokens.css and ../../brand/chrome.mjs; showcase/build.mjs reads them too.
npm run sync:brand -- ../iso-prop-tile-baker/demo/brand            # copy into the Isobaker repo
node scripts/sync-brand.mjs --check ../iso-prop-tile-baker/demo/brand   # verify the copy
```

Edit only `brand/` here; the Isobaker copy is overwritten by the sync.
