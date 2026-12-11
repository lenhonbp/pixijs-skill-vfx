// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// The ZeroGCPixiHelper integration sample (runtime/examples/sword-qi-burst.ts): N casts kept live, a new one started the
// frame one ends, from pre-built ground points and headings (so the harness allocates nothing itself).
import { Container, Sprite } from 'pixi.js';
import { QI_DURATION_MS, SwordQiBurst } from '../../examples/sword-qi-burst';
import { climaxTextures } from './atlas';
import type { GateScenario } from './types';

let burst: SwordQiBurst | null = null, world: Container | null = null, target = 0, next = 0;
const points = new Float64Array(16 * 3);

const scenario: GateScenario = {
  name: 'sword-qi',
  files: ['runtime/examples/sword-qi-burst.ts'],
  async setup(host, casts) {
    const t = await climaxTextures(host);
    world = host.stage.addChild(new Container());
    burst = new SwordQiBurst({ shards: [t['A-028'], t['A-033'], t['A-039'], t['A-040']], dust: t['C-074'], dot: t['A-055'], parent: world, capacity: casts, scale: 0.5, Sprite });
    for (let i = 0; i < 16; i++) { points[i * 3] = 100 + (i * 53) % 700; points[i * 3 + 1] = 120 + (i * 37) % 400; points[i * 3 + 2] = (i * 2.399) % (Math.PI * 2); }
    target = casts; next = 0;
    // Stagger: advance each new cast part-way so the live casts do not all end on the same frame.
    for (let i = 0; i < casts; i++) { cast(); burst.dt[0] = QI_DURATION_MS / casts; burst.advance(); }
    return { durationMs: QI_DURATION_MS };
  },
  step(frames) {
    const b = burst!;
    for (let f = 0; f < frames; f++) {
      while (b.live < target) cast();
      b.dt[0] = 1000 / 60; b.advance();
    }
  },
  teardown() { burst?.destroy(); world?.destroy({ children: true }); burst = null; world = null; },
};
function cast() {
  const b = burst!, o = next * 3;
  b.input[0] = points[o]; b.input[1] = points[o + 1]; b.input[2] = points[o + 2];
  b.cast(); next = (next + 1) & 15;
}
export default scenario;
