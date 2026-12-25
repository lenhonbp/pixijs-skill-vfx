# PixiJS Skill VFX

[![Showcase](https://img.shields.io/badge/Showcase-31_effects-d6b477?style=flat-square)](https://vfx.lenhon.dev/)
[![License: MIT](https://img.shields.io/badge/Runtime-MIT-83bfd6?style=flat-square)](LICENSE)

Two things live here:

- **[vfx.lenhon.dev](https://vfx.lenhon.dev/)** (`showcase/`): 31 wuxia skill effects for 2.5D games by Le Nhon Studio, filmed at 60 frames
  a second with sound. Below the film, each one can be played by hand in eight directions. The packs and the tools that
  make them are not part of this repository.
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

`showcase/clips.json` lists the effects: id, names, grade and seconds. `showcase/clips/` holds one poster (`ID.webp`) each. `showcase/build.mjs`
turns them into a static page with one address per effect. Films, packs and sounds come from the release that `showcase/release.json` names
([how they are hosted](docs/pack-hosting.md)).

Under the film is a stage (`showcase/src/stage.js`): a visitor picks one of eight directions, the public runtime plays the pack, and the one who is
hit steps back and takes the colour of fire, ice or poison. `showcase/packs.json` lists what the stage needs to know of each pack.

```sh
npm install
npm run build            # runtime/dist and showcase/dist
npm run check:showcase   # posters, pages, addresses, and that nothing else gets onto the page
npm run typecheck
npm run check:runtime    # browser test of the runtime and of the built page
```

Cloudflare Pages deploys `main` to [vfx.lenhon.dev](https://vfx.lenhon.dev/). `hub/` is [lenhon.dev](https://lenhon.dev).

## License

© 2026 Le Nhon Studio <contact@lenhon.dev>. The runtime, the page code and the public format examples are under the [MIT license](LICENSE).
The films, posters, packs and character artwork in `showcase/` are © 2026 Le Nhon Studio and not part of the MIT grant.
MIT grants on material published here earlier remain unchanged.
