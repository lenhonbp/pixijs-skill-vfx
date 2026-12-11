// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Template: how a game scene hosts factory skills (runtime/src/skill-factory, docs/studio/skill-factory.md). Copy it into
// the game as is; no per-skill code. Not part of the published runtime.
//
//  - load(): register recipes, spawn one SkillRuntime per skill, map cue ids to sound ids, check the VRAM loadout.
//  - Casts are queued as typed-array rows (`request`) and started inside frame(), so the doubles of a cast are copied by
//    optimized code (a cold cast function would box them, docs/studio/skill-factory.md section 3 rule 5).
//  - frame(): one advance per skill, the strongest shake, the freeze count, and the audio cues scheduled this frame.
// Gated by runtime/test/zero-gc-scenarios/xianxia-host.ts (all five skills in one host).
import type { Container, Sprite, Texture } from 'pixi.js';
import { IN_STRIDE, RecipeError, SkillFactory, VRAM_LIMIT_BYTES, type SkillRecipe, type SkillRuntime } from '../src/skill-factory/index.js';

/** Where scheduled cues go: `SfxVoices` (runtime/src/sfx-pool.ts) fits, or any sink with the same `trigger`. */
export interface CueSink { trigger(soundId: number, atSeconds: number): void }

export interface XianxiaHostOptions {
  /** Ground_Decal (under actors), Actor_Socket (y-sorted with actors), Screen_FX (camera space). */
  layers: readonly [Container, Container, Container];
  /** Every cell of every recipe (Dot's packed cells, e.g. from `texturesFromAtlas`). A missing one throws SKF-110. */
  textures: Readonly<Record<string, Texture>>;
  /** Missing-cell fallback (previews and tests only). */
  resolve?: (name: string) => Texture | undefined;
  Sprite: new (texture?: Texture) => Sprite;
  /** `isWebKitAudioClock()`: adds the 19.44 ms A15 offset once, in the runtime. Never add it again in the sink. */
  webkit: boolean;
  scale?: number;
  /** Sound index of each cue id (`SfxBufferPool.ids`); a cue without a sound is skipped. */
  sounds?: Readonly<Record<string, number>>;
  sink?: CueSink | null;
}

/** Request row: skill index, then the runtime's IN_* input columns. */
export const REQ_SKILL = 0, REQ_STRIDE = 1 + IN_STRIDE;

export class XianxiaSkillHost {
  readonly factory = new SkillFactory();
  readonly runtimes: SkillRuntime[] = [];
  /** Skill id → index into `runtimes` (read at load, never per frame). */
  readonly index: Record<string, number> = {};
  /** Write before frame(): [0] frame time ms, [1] audio-clock time (s) at which this frame is presented. */
  readonly clock = new Float64Array(2);
  /** After frame(): camera offset of the strongest live cast (no stacking, HR-3.9). */
  readonly shake = new Float64Array(2);
  /** After frame(): casts in their hit-stop; freeze the actors while > 0. */
  frozen = 0;
  /** Casts refused last frame because the skill's slots were all live (HR-3.14: the game decides). */
  refused = 0;
  /** Cast requests: write a row at `requestCount * REQ_STRIDE`, then increment `requestCount`. */
  readonly request: Float64Array;
  requestCount = 0;
  private readonly cueSound: Int32Array[] = [];
  private sink: CueSink | null = null;

  /** `queueCapacity`: cast requests a frame can hold (fixed). */
  constructor(readonly queueCapacity = 16) {
    this.request = new Float64Array(queueCapacity * REQ_STRIDE);
  }

  /** Load time: compiles and spawns every recipe. Throws when the loadout's decoded VRAM is not below 45,000,000 B. */
  load(recipes: readonly SkillRecipe[], options: XianxiaHostOptions): void {
    for (const r of recipes) this.factory.register(r);
    if (!(this.factory.residentBytes < VRAM_LIMIT_BYTES))
      throw new RecipeError('SKF-114', `loadout ${this.factory.ids.join(', ')} decodes to ${this.factory.residentBytes} B, not below ${VRAM_LIMIT_BYTES} B (Gate 2a)`);
    this.sink = options.sink ?? null;
    for (const id of this.factory.ids) {
      const rt = this.factory.spawn(id, { layers: options.layers, textures: options.textures, resolve: options.resolve, Sprite: options.Sprite, webkit: options.webkit, scale: options.scale });
      const map = new Int32Array(rt.skill.cueIds.length).fill(-1);
      rt.skill.cueIds.forEach((cue, i) => { const s = options.sounds?.[cue]; if (s !== undefined) map[i] = s; });
      this.index[id] = this.runtimes.length;
      this.runtimes.push(rt);
      this.cueSound.push(map);
    }
  }

  /** One frame. Reads `clock`, the queued requests; writes `shake`, `frozen`, `refused`; schedules cues on the sink. */
  frame(): void {
    /* zero-gc:begin XianxiaSkillHost.frame */
    const rts = this.runtimes, req = this.request, dt = this.clock[0];
    // 1. Start queued casts: copy each row into its runtime's input (optimized code, no boxing) and cast.
    let refused = 0;
    for (let q = 0; q < this.requestCount; q++) {
      const o = q * REQ_STRIDE, rt = rts[req[o + REQ_SKILL] | 0], inp = rt.input;
      for (let c = 0; c < IN_STRIDE; c++) inp[c] = req[o + 1 + c];
      if (rt.cast() < 0) refused++;
    }
    this.requestCount = 0; this.refused = refused;
    // 2. Advance every skill; keep the strongest shake and count frozen casts.
    const origin = this.clock[1] - dt / 1000, sink = this.sink;
    let frozen = 0, best = 0, sx = 0, sy = 0;
    for (let r = 0; r < rts.length; r++) {
      const rt = rts[r];
      rt.dt[0] = dt;
      rt.advance();
      frozen += rt.frozenCount;
      const x = rt.shake[0], y = rt.shake[1], m = x * x + y * y;
      if (m > best) { best = m; sx = x; sy = y; }
      // 3. Cues of the casts set up this frame: trigger times are from the cast origin and already hold the anchor and,
      // on WebKit, the 19.44 ms offset. A skipped cue (whiff) is NaN.
      const n = rt.cueSlotCount;
      if (n === 0 || sink === null) continue;
      const cues = rt.cues, slots = rt.cueSlots, sound = this.cueSound[r], nc = sound.length;
      for (let j = 0; j < n; j++) {
        const base = slots[j] * nc;
        for (let i = 0; i < nc; i++) {
          const at = cues[(base + i) * 2 + 1];
          if (sound[i] >= 0 && at === at) sink.trigger(sound[i], origin + at / 1000);
        }
      }
    }
    this.frozen = frozen; this.shake[0] = sx; this.shake[1] = sy;
    /* zero-gc:end */
  }

  destroy(): void {
    for (const rt of this.runtimes) rt.destroy();
    this.runtimes.length = 0;
  }
}
