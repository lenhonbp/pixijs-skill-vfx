// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// The scene template under a VRAM residency (runtime/src/skill-factory/residency.ts): all five xianxia skills loaded
// with `loadResident`, Hư Không Phá and Kim Cang Hộ Thể preloaded (resident), `casts` concurrent casts of each, and every
// frame one cast request for Lôi Kiếm Trảm, which cannot fit beside them while they have live casts: it is refused
// (`notReady`), stays wanted, and the residency checks it each frame. Steady state: no load starts in the window, so
// the window measures the per-frame path (host frame, residency frame, the refused cast). Placeholder cells as in
// lib/skill-factory.ts; the loader decodes nothing. Flag `whiff`: every third cast of each skill whiffs.
import { Container, Sprite } from 'pixi.js';
import { REQ_SKILL, REQ_STRIDE, XianxiaSkillHost, type CueSink } from '../../examples/xianxia-skill-host';
import { IN_CASTER_X, IN_CASTER_Y, IN_CONTACT_MS, IN_SEED, IN_STRIDE, IN_TARGET_X, IN_TARGET_Y, IN_WHIFF, RES_RESIDENT, type SkillRecipe } from '../../src/skill-factory/index';
import { FACTORY_FILES, castPairs, placeholderCells } from './lib/skill-factory';
import type { GateScenario } from './types';

const ALL = ['bang-phong-tuyet-vuc', 'hoa-phuong-lieu-nguyen', 'hu-khong-pha', 'kim-cang-ho-the', 'loi-kiem-tram'];
const RESIDENT = ['hu-khong-pha', 'kim-cang-ho-the'], WANTED = 'loi-kiem-tram';

class CountingSink implements CueSink {
  readonly stats = new Float64Array(2);
  triggerFrom(soundId: number, times: Float64Array, k: number): void { this.stats[0] += 1; this.stats[1] = times[k] + soundId; }
}

let host: XianxiaSkillHost | null = null, root: Container | null = null, target = 0, whiffEvery = 0, wanted = 0;
const pairs = castPairs(), live = new Int32Array(RESIDENT.length), next = new Int32Array(RESIDENT.length);

const scenario: GateScenario = {
  name: 'xianxia-host-residency',
  files: [...FACTORY_FILES, 'runtime/src/skill-factory/residency.ts', 'runtime/examples/xianxia-skill-host.ts'],
  async setup(gate, casts, flags) {
    const recipes: SkillRecipe[] = [];
    for (const id of ALL) { const r = await gate.readJson(`runtime/recipes/xianxia/${id}.skill.json`); r.casts = Math.max(r.casts, casts); recipes.push(r); }
    const resolve = await placeholderCells(gate);
    root = gate.stage.addChild(new Container());
    const layers: [Container, Container, Container] = [root.addChild(new Container()), root.addChild(new Container()), root.addChild(new Container())];
    const sounds: Record<string, number> = {};
    let id = 0;
    for (const r of recipes) for (const c of r.audio?.cues ?? []) sounds[c.id] = id++;
    const h = host = new XianxiaSkillHost(32);
    h.loadResident(recipes, { layers, resolve, Sprite, webkit: true, scale: 0.75, sounds, sink: new CountingSink(),
      loader: { load: async () => ({}), unload() {} } });
    h.preload(RESIDENT);
    for (let i = 0; i < 100 && RESIDENT.some(s => h.residency!.state[h.index[s]] !== RES_RESIDENT); i++) await new Promise(r => setTimeout(r, 0));
    for (let k = 0; k < RESIDENT.length; k++) { live[k] = h.index[RESIDENT[k]]; if (h.runtimes[live[k]] === null) throw Error(`${RESIDENT[k]} did not load`); }
    wanted = h.index[WANTED];
    target = casts; whiffEvery = flags.whiff ? 3 : 0; next.fill(0);
    h.clock[0] = 1000 / 60; h.clock[1] = 0;
    let longest = 0;
    for (const k of live) longest = Math.max(longest, h.runtimes[k]!.skill.castMs);
    return { durationMs: longest };
  },
  step(frames) {
    const h = host!, req = h.request, rts = h.runtimes;
    for (let f = 0; f < frames; f++) {
      for (let k = 0; k < live.length; k++) {
        const r = live[k];
        for (let need = target - rts[r]!.live; need > 0 && h.requestCount < h.queueCapacity - 1; need--) {
          const o = h.requestCount * REQ_STRIDE, p = (next[k] & 15) * 4, n = next[k];
          for (let c = 0; c < IN_STRIDE; c++) req[o + 1 + c] = 0;
          req[o + REQ_SKILL] = r;
          req[o + 1 + IN_CASTER_X] = pairs[p]; req[o + 1 + IN_CASTER_Y] = pairs[p + 1];
          req[o + 1 + IN_TARGET_X] = pairs[p + 2]; req[o + 1 + IN_TARGET_Y] = pairs[p + 3];
          req[o + 1 + IN_CONTACT_MS] = NaN; req[o + 1 + IN_WHIFF] = whiffEvery > 0 && n % whiffEvery === 0 ? 1 : 0; req[o + 1 + IN_SEED] = n * 101 + r;
          h.requestCount++; next[k] = n + 1;
        }
      }
      // The player keeps pressing Lôi Kiếm Trảm: refused while it is not resident.
      const o = h.requestCount * REQ_STRIDE;
      for (let c = 0; c < IN_STRIDE; c++) req[o + 1 + c] = 0;
      req[o + REQ_SKILL] = wanted; h.requestCount++;
      h.frame();
      h.clock[1] += h.clock[0] / 1000;
    }
    if (rts[wanted] !== null) throw Error('steady state broken: the wanted skill loaded during the window');
  },
  teardown() { host?.destroy(); root?.destroy({ children: true }); host = null; root = null; },
  stats() {
    const m = host!.residency!.manager;
    return { vramCommittedBytes: m.committedBytes, vramPeakBytes: m.peakBytes, vramLoads: m.counters[0], vramEvictions: m.counters[1], vramWaiting: m.waitingRequests, vramLevel: m.level, vramCriticalFrames: m.counters[9] };
  },
};
export default scenario;
