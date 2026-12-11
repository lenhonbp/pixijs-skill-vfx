// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Van Kiem Tram Ma (runtime/src/van-kiem.ts + climax.ts): N casts on the eight headings, as runtime/test/bench-van-kiem.mjs.
// Flag `polish`: the store preview's path (orbitBehindActors), as showcase/src/tram-ma-preview.ts.
import { Container, Sprite, Texture } from 'pixi.js';
import { climaxHeadingFile, decodeClimaxHeading } from '../../src/climax';
import { VanKiemTramMa } from '../../src/van-kiem';
import { climaxTextures, vanKiemArt } from './atlas';
import type { GateScenario } from './types';

const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];
let casts: VanKiemTramMa[] = [], worlds: Container[] = [], clocks = new Float64Array(0);

const scenario: GateScenario = {
  name: 'van-kiem',
  files: ['runtime/src/van-kiem.ts', 'runtime/src/climax.ts'],
  async setup(host, n, flags) {
    const textures = await climaxTextures(host), art = await vanKiemArt(host), cells = Object.keys(textures);
    for (let i = 0; i < n; i++) {
      const heading = decodeClimaxHeading(await host.readJson('staging/climax-sword-impact/' + climaxHeadingFile(HEADINGS[i % 8])), cells);
      const world = new Container(), under = new Container(), actors = new Container(), over = new Container();
      world.position.set(130 + (i % 4) * 230, 330 + (i >> 2) * 200); world.addChild(under, actors, over); host.stage.addChild(world);
      const targets = [0, 1, 2].map(t => { const s = new Sprite(Texture.WHITE); s.width = 16; s.height = 36; s.anchor.set(0.5, 1); s.position.set((-160 + t * 160) * 0.4, 24); actors.addChild(s); return s; });
      const orbit = flags.polish ? actors.addChild(new Container()) : undefined;
      casts.push(new VanKiemTramMa({ textures, art, heading, impact: { x: 0, y: 0 }, under, over, scale: 0.4, targets, colorMatrixFilter: host.ColorMatrixFilter, orbitBehindActors: orbit }));
      worlds.push(world);
    }
    clocks = Float64Array.from(casts, (c, i) => -i * 397);
    return { durationMs: casts[0].durationMs };
  },
  step(frames) {
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < casts.length; i++) {
        const fx = casts[i], t = clocks[i];
        clocks[i] = t + 1000 / 60;
        if (t < 0) continue;
        if (!fx.update(t)) { fx.restart(); clocks[i] = 1000 / 60; fx.update(0); }
      }
    }
  },
  teardown() { for (const c of casts) c.destroy(); for (const w of worlds) w.destroy({ children: true }); casts = []; worlds = []; },
};
export default scenario;
