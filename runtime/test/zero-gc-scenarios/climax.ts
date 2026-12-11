// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Climax Sword Impact (runtime/src/climax.ts): N casts on the eight headings, staggered, each restarting when it ends.
import { Container, Sprite, Texture } from 'pixi.js';
import { ClimaxPlayback, climaxHeadingFile, decodeClimaxHeading } from '../../src/climax';
import { climaxTextures } from './atlas';
import type { GateScenario } from './types';

const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];
let plays: ClimaxPlayback[] = [], worlds: Container[] = [], clocks = new Float64Array(0);

const scenario: GateScenario = {
  name: 'climax',
  files: ['runtime/src/climax.ts'],
  async setup(host, casts) {
    const textures = await climaxTextures(host), cells = Object.keys(textures);
    for (let i = 0; i < casts; i++) {
      const heading = decodeClimaxHeading(await host.readJson('staging/climax-sword-impact/' + climaxHeadingFile(HEADINGS[i % 8])), cells);
      const world = new Container(), under = new Container(), actors = new Container(), over = new Container();
      world.scale.set(0.4); world.position.set(120 + (i % 4) * 230, 200 + (i >> 2) * 200); world.addChild(under, actors, over); host.stage.addChild(world);
      const targets = [0, 1, 2].map(t => { const s = new Sprite(Texture.WHITE); s.width = 40; s.height = 90; s.anchor.set(0.5, 1); s.position.set(-160 + t * 160, 60); actors.addChild(s); return s; });
      plays.push(new ClimaxPlayback({ textures, heading, impact: { x: 0, y: 0 }, under, over, targets, colorMatrixFilter: host.ColorMatrixFilter, onEvent: () => {} }));
      worlds.push(world);
    }
    clocks = Float64Array.from(plays, (p, i) => -i * 397);
    return { durationMs: plays[0].durationMs };
  },
  step(frames) {
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < plays.length; i++) {
        const p = plays[i], t = clocks[i];
        clocks[i] = t + 1000 / 60;
        if (t < 0) continue;
        p.now[0] = t;
        if (!p.advance()) { p.restart(); clocks[i] = 1000 / 60; p.now[0] = 0; p.advance(); }
      }
    }
  },
  teardown() { for (const p of plays) p.destroy(); for (const w of worlds) w.destroy({ children: true }); plays = []; worlds = []; },
};
export default scenario;
