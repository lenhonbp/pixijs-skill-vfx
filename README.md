# PixiJS Skill VFX

[![Showcase](https://img.shields.io/badge/Showcase-31_effects-d6b477?style=flat-square)](https://vfx.lenhon.dev/)
[![License: MIT](https://img.shields.io/badge/Runtime-MIT-83bfd6?style=flat-square)](LICENSE)

Two things live here:

- **[vfx.lenhon.dev](https://vfx.lenhon.dev/)** (`showcase/`): 31 wuxia skill effects for 2.5D games by Le Nhon Studio, filmed at 60 frames
  a second with sound. Every effect can be downloaded as a pack. The tools that make them are not part of this repository.
- **[`@lenhonbp/pixijs-vfx-runtime`](runtime/README.md)** (`runtime/`): a small atlas player for PixiJS 7 and 8, MIT, without dependencies.
  It plays baked `.vfxb` packs with actor tracks, cues, hit-stop, shake, impact tiers and colour ramps from pooled objects.

[Showcase](https://vfx.lenhon.dev/) · [Runtime docs](runtime/README.md) · [Pack format](docs/pack-format.md) · [Pack hosting](docs/pack-hosting.md) · [Le Nhon Studio](https://lenhon.dev)

## The runtime

```sh
npm install @lenhonbp/pixijs-vfx-runtime
```

```ts
import { VfxPlayer } from '@lenhonbp/pixijs-vfx-runtime';
const vfx = await VfxPlayer.create(app, { packs: ['vfx/my-skill.vfxb'] });
vfx.play('my-skill', { from: caster, to: target });
```

npm serves 2.2.0. The source here is 3.0.0 and has not been released: it takes packs baked for a floor seen from 30 degrees, half as deep
as wide (a 64 x 32 tile).

## The showcase

`showcase/clips.json` lists the effects: id, names, grade and seconds. `showcase/packs.json` says how large each pack is and which directions it has.
`showcase/build.mjs` turns them into a static page with one address per effect and a page for the pack licence. Films, packs and sounds come from the
release that `showcase/release.json` names ([how they are hosted](docs/pack-hosting.md)).

One film plays at a time and is fetched when it is to play. Everywhere else are still pictures, made from the films by
`node scripts/make-pictures.mjs FILMS`: `showcase/pictures.json` says at which second, and which part of the frame goes on the shelf.
`node scripts/make-share-pictures.mjs` then draws what a shared link shows.

```sh
npm install
npm run build            # runtime/dist and showcase/dist
npm run check:showcase   # pictures, pages, addresses, and that nothing else gets onto the page
npm run typecheck
npm run check:runtime    # browser test of the runtime and of the built page
```

Cloudflare Pages deploys `main` to [vfx.lenhon.dev](https://vfx.lenhon.dev/). `hub/` is [lenhon.dev](https://lenhon.dev).

## License

© 2026 Le Nhon Studio <contact@lenhon.dev>. The runtime, the page code and the public format examples are under the [MIT license](LICENSE).
The films, pictures, packs and character artwork in `showcase/` are © 2026 Le Nhon Studio and not part of the MIT grant.
MIT grants on material published here earlier remain unchanged.
