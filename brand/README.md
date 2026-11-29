# lenhon.dev brand kit

One source for the look shared by **lenhon.dev** (`hub/`), **vfx.lenhon.dev** (`showcase/`) and **props.lenhon.dev**
(the Isobaker repo, `lenhonbp/iso-prop-tile-baker`).

| File | What it is |
|---|---|
| `tokens.css` | Raw tokens (`--lh-*`: surfaces, text, accents, Inter / JetBrains Mono stacks, radius, 56px chrome height, frame and gutter), the network strip `.eco`, the shared footer `.lh-footer` and the `.lh-btn` button primitives. |
| `chrome.mjs` | Markup for the strip (`eco('hub' \| 'vfx' \| 'props')`) and the footer (`footer({...})`). Import it from TypeScript (types in `chrome.d.mts`) or Node. |
| `fonts.css`, `fonts/` | Self-hosted variable Inter and JetBrains Mono (latin + vietnamese, SIL OFL 1.1) for sites that do not bundle `@fontsource-variable` (props). Hub and showcase import the `@fontsource` packages instead. |

## Rules

- Type: Inter for text and headings (semibold, tight tracking), JetBrains Mono for labels, numbers and the wordmark. No serif.
- Chrome: the `.eco` strip on top, then a 56px header, then the page. Footer is `footer()`; every footer links back to lenhon.dev. **lenhon.dev itself has no strip**: its own sticky header already carries the same links (VFX Store, Iso Props, GitHub), so a strip above it would be a second header saying the same thing (and would push the sticky header, and the first-load cameo that lives in it, off the top of the page).
- Colour: gold `--lh-gold` is the network brand colour; the strip marks VFX with a gold dot and Props with a cyan dot. Text never goes dimmer than `--lh-faint` (AA on ink).
- A site sets `--lh-frame` and `--lh-gutter` so the strip lines up with its own content column (hub does this in `hub/src/style.css`).

## Using it

```sh
# Hub and showcase import ../../brand/tokens.css and ../../brand/chrome.mjs directly.
npm run sync:brand -- ../iso-prop-tile-baker/demo/brand            # copy into the Isobaker repo
node scripts/sync-brand.mjs --check ../iso-prop-tile-baker/demo/brand   # verify the copy
```

Edit only `brand/` here; the Isobaker copy is overwritten by the sync.
