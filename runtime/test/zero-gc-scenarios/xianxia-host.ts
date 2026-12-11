// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// The scene template (runtime/examples/xianxia-skill-host.ts) hosting two factory skills at once: Hư Không Phá and
// Kim Cang Hộ Thể (a loadout under 45,000,000 B decoded), `casts` concurrent casts of each, queued cast requests, the
// shared shake and freeze, and every audio cue sent to a counting sink. Placeholder cells as in lib/skill-factory.ts.
// Flag `whiff`: every third cast of each skill whiffs.
import { Container, Sprite } from 'pixi.js';
import { REQ_SKILL, REQ_STRIDE, XianxiaSkillHost, type CueSink } from '../../examples/xianxia-skill-host';
import { IN_CASTER_X, IN_CASTER_Y, IN_CONTACT_MS, IN_SEED, IN_STRIDE, IN_TARGET_X, IN_TARGET_Y, IN_WHIFF, type SkillRecipe } from '../../src/skill-factory/index';
import { FACTORY_FILES, castPairs, placeholderCells } from './lib/skill-factory';
import type { GateScenario } from './types';

const LOADOUT = ['runtime/recipes/xianxia/hu-khong-pha.skill.json', 'runtime/recipes/xianxia/kim-cang-ho-the.skill.json'];

/** Counts triggers and keeps the last time, so the scheduling work is not optimized away. */
class CountingSink implements CueSink {
  readonly stats = new Float64Array(2);
  triggerFrom(soundId: number, times: Float64Array, k: number): void { this.stats[0] += 1; this.stats[1] = times[k] + soundId; }
}

let host: XianxiaSkillHost | null = null, root: Container | null = null, target = 0, whiffEvery = 0;
const pairs = castPairs(), next = new Int32Array(LOADOUT.length);

const scenario: GateScenario = {
  name: 'xianxia-host',
  files: [...FACTORY_FILES, 'runtime/examples/xianxia-skill-host.ts'],
  async setup(gate, casts, flags) {
    const recipes: SkillRecipe[] = [];
    for (const path of LOADOUT) { const r = await gate.readJson(path); r.casts = Math.max(r.casts, casts); recipes.push(r); }
    const resolve = await placeholderCells(gate);
    root = gate.stage.addChild(new Container());
    const layers: [Container, Container, Container] = [root.addChild(new Container()), root.addChild(new Container()), root.addChild(new Container())];
    const sounds: Record<string, number> = {};
    let id = 0;
    for (const r of recipes) for (const c of r.audio?.cues ?? []) sounds[c.id] = id++;
    host = new XianxiaSkillHost(32);
    host.load(recipes, { layers, textures: {}, resolve, Sprite, webkit: true, scale: 0.75, sounds, sink: new CountingSink() });
    target = casts; whiffEvery = flags.whiff ? 3 : 0; next.fill(0);
    host.clock[0] = 1000 / 60; host.clock[1] = 0;
    let longest = 0;
    for (const rt of host.runtimes) longest = Math.max(longest, rt!.skill.castMs);
    return { durationMs: longest };
  },
  step(frames) {
    const h = host!, req = h.request, rts = h.runtimes;
    for (let f = 0; f < frames; f++) {
      for (let r = 0; r < rts.length; r++) {
        for (let need = target - rts[r]!.live; need > 0 && h.requestCount < h.queueCapacity; need--) {
          const o = h.requestCount * REQ_STRIDE, p = (next[r] & 15) * 4, n = next[r];
          for (let c = 0; c < IN_STRIDE; c++) req[o + 1 + c] = 0;
          req[o + REQ_SKILL] = r;
          req[o + 1 + IN_CASTER_X] = pairs[p]; req[o + 1 + IN_CASTER_Y] = pairs[p + 1];
          req[o + 1 + IN_TARGET_X] = pairs[p + 2]; req[o + 1 + IN_TARGET_Y] = pairs[p + 3];
          req[o + 1 + IN_CONTACT_MS] = NaN; req[o + 1 + IN_WHIFF] = whiffEvery > 0 && n % whiffEvery === 0 ? 1 : 0; req[o + 1 + IN_SEED] = n * 101 + r;
          h.requestCount++; next[r] = n + 1;
        }
      }
      h.frame();
      h.clock[1] += h.clock[0] / 1000;
    }
  },
  teardown() { host?.destroy(); root?.destroy({ children: true }); host = null; root = null; },
};
export default scenario;
