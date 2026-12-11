// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Gate scenario for any `lenhon-skill/1` recipe played by the skill factory (runtime/src/skill-factory). The five xianxia
// scenarios next to this folder are one line each. Dot's bakes do not exist yet: every cell name is mapped, at setup, to a
// staged Climax / Van Kiem cell (deterministic by name), so the gate measures the factory's JS with real Pixi textures.
// The allocation figure is the factory's; the art, and therefore the GPU cost, is a placeholder.
import { Container, Sprite, type Texture } from 'pixi.js';
import { IN_CASTER_X, IN_CASTER_Y, IN_CONTACT_MS, IN_SEED, IN_TARGET_X, IN_TARGET_Y, IN_WHIFF, SkillRuntime, compileRecipe } from '../../../src/skill-factory/index';
import { climaxTextures, vanKiemArt } from '../atlas';
import type { GateHost, GateScenario } from '../types';

/** Gated sources: everything the factory runs per frame and per cast (the gate adds runtime/src/zero-gc.ts). */
export const FACTORY_FILES = ['runtime/src/skill-factory/state.ts', 'runtime/src/skill-factory/runtime.ts', 'runtime/src/skill-factory/recipe.ts'];

/** 16 pre-built caster/target pairs (x, y, x, y: all 8 headings, varied distance), so a harness allocates nothing per cast. */
export function castPairs(): Float64Array {
  const pairs = new Float64Array(16 * 4);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 4 + (i >> 3) * 0.2, d = 180 + (i * 37) % 160, cx = 300 + (i * 53) % 360, cy = 260 + (i * 41) % 200;
    pairs[i * 4] = cx; pairs[i * 4 + 1] = cy; pairs[i * 4 + 2] = cx + Math.cos(a) * d; pairs[i * 4 + 3] = cy + Math.sin(a) * d * 0.57735;
  }
  return pairs;
}

/** Placeholder art: each cell name maps (FNV-1a hash) to one staged Climax / Van Kiem cell, the same one every run. */
export async function placeholderCells(host: GateHost): Promise<(name: string) => Texture> {
  const pool: Texture[] = [];
  const art = { ...(await climaxTextures(host)), ...(await vanKiemArt(host)) };
  for (const k of Object.keys(art).sort()) pool.push(art[k]);
  return (n: string) => { let h = 2166136261; for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n.charCodeAt(i), 16777619); return pool[(h >>> 0) % pool.length]; };
}

export function skillScenario(name: string, recipePath: string): GateScenario {
  let rt: SkillRuntime | null = null, root: Container | null = null, target = 0, next = 0, whiffEvery = 0;
  const pairs = castPairs();
  function cast(): void {
    const r = rt!, o = next * 4, inp = r.input;
    inp[IN_CASTER_X] = pairs[o]; inp[IN_CASTER_Y] = pairs[o + 1]; inp[IN_TARGET_X] = pairs[o + 2]; inp[IN_TARGET_Y] = pairs[o + 3];
    inp[IN_CONTACT_MS] = NaN; inp[IN_WHIFF] = whiffEvery > 0 && next % whiffEvery === 0 ? 1 : 0; inp[IN_SEED] = next * 101;
    r.cast(); next = (next + 1) & 15;
  }
  return {
    name,
    files: FACTORY_FILES,
    async setup(host, casts, flags) {
      const recipe = await host.readJson(recipePath);
      recipe.casts = Math.max(recipe.casts, casts);
      const skill = compileRecipe(recipe);
      const resolve = await placeholderCells(host);
      root = host.stage.addChild(new Container());
      const layers: [Container, Container, Container] = [root.addChild(new Container()), root.addChild(new Container()), root.addChild(new Container())];
      rt = new SkillRuntime(skill, { layers, textures: {}, resolve, scale: 0.75, Sprite });
      rt.viewport[0] = 480; rt.viewport[1] = 360; rt.viewport[2] = 960; rt.viewport[3] = 720;
      target = casts; next = 0; whiffEvery = flags.whiff ? 3 : 0;
      for (let i = 0; i < casts; i++) { cast(); rt.dt[0] = skill.castMs / casts; rt.advance(); }
      return { durationMs: skill.castMs };
    },
    step(frames) {
      const r = rt!;
      for (let f = 0; f < frames; f++) {
        while (r.live < target) cast();
        r.dt[0] = 1000 / 60; r.advance();
      }
    },
    teardown() { rt?.destroy(); root?.destroy({ children: true }); rt = null; root = null; },
  };
}
