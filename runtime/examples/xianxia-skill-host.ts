// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Template: how a game scene hosts factory skills (runtime/src/skill-factory, docs/studio/skill-factory.md). Copy it into
// the game as is; no per-skill code. Not part of the published runtime.
//
//  - load(): register recipes, spawn one SkillRuntime per skill, map cue ids to sound ids, check the VRAM loadout.
//  - loadResident(): the same skills under a VramResidency instead, for a loadout larger than 45,000,000 B decoded:
//    only some skills are resident at once, a cast of one that is not is refused (`notReady`) and its load is asked
//    for; idle skills are unloaded to make room (docs/studio/skill-factory.md section 8).
//  - Casts are queued as typed-array rows (`request`) and started inside frame(), so the doubles of a cast are copied by
//    optimized code (a cold cast function would box them, docs/studio/skill-factory.md section 3 rule 5).
//  - frame(): one advance per skill, the strongest shake, the freeze count, and the audio cues scheduled this frame.
// Gated by runtime/test/zero-gc-scenarios/xianxia-host.ts (all five skills in one host).
import type { Container, Sprite, Texture } from 'pixi.js';
import { IN_STRIDE, RecipeError, SkillFactory, VRAM_LIMIT_BYTES, VramResidency, type ResidencyLoader, type SkillRecipe, type SkillRuntime } from '../src/skill-factory/index.js';

/**
 * Where scheduled cues go: `SfxVoices` (runtime/src/sfx-pool.ts) fits, or any sink with the same `triggerFrom`. The time
 * (s, audio clock) is `times[k]`, not a parameter: a computed double passed to a call V8 does not inline is a new heap
 * number per cue (measured: 0.7-2.3 B/frame in XianxiaSkillHost.frame, zero-GC gate primed at 3 casts).
 */
export interface CueSink { triggerFrom(soundId: number, times: Float64Array, k: number): void }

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

export interface XianxiaResidentOptions extends Omit<XianxiaHostOptions, 'textures'> {
  /** Decodes one skill's pages when the residency admits it, and frees them when it unloads the skill. */
  loader: ResidencyLoader;
  /** Pages counted outside the factory, by name, before they decode (e.g. `{ 'van-kiem': bytes }`). */
  reserve?: Readonly<Record<string, number>>;
  /** Frames an unloaded skill's bytes stay counted (default 3). */
  releaseFrames?: number;
}

export class XianxiaSkillHost {
  readonly factory = new SkillFactory();
  /** One per skill; `null` while a skill is not resident (loadResident only). */
  readonly runtimes: (SkillRuntime | null)[] = [];
  /** Set by loadResident(): which skills are decoded now. */
  residency: VramResidency | null = null;
  /** Casts refused last frame because their skill was not resident; its load was asked for. */
  notReady = 0;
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
  /** The cue time handed to the sink (`times[0]`). */
  private readonly cueTime = new Float64Array(1);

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

  /**
   * Load time: every recipe under a VRAM residency (strictly below 45,000,000 B decoded at any moment, external packs
   * included). No skill is decoded yet: call `preload(ids)` from the equip screen; casts of other skills load on demand.
   */
  loadResident(recipes: readonly SkillRecipe[], options: XianxiaResidentOptions): void {
    for (const r of recipes) this.factory.register(r);
    this.sink = options.sink ?? null;
    const res = this.residency = new VramResidency({
      loader: options.loader, releaseFrames: options.releaseFrames, capacity: Math.max(1, recipes.length),
      spawn: (skill, textures) => this.factory.spawn(skill.id, { layers: options.layers, textures, resolve: options.resolve, Sprite: options.Sprite, webkit: options.webkit, scale: options.scale }),
      onChange: (i, rt) => { this.runtimes[i] = rt; },
    });
    for (const [name, bytes] of Object.entries(options.reserve ?? {}))
      if (!res.reserve(name, bytes)) throw new RecipeError('SKF-121', `cannot reserve ${bytes} B for ${name}`);
    for (const id of this.factory.ids) {
      const skill = this.factory.get(id), i = res.add(skill);
      const map = new Int32Array(skill.cueIds.length).fill(-1);
      skill.cueIds.forEach((cue, k) => { const s = options.sounds?.[cue]; if (s !== undefined) map[k] = s; });
      this.index[id] = i; this.runtimes[i] = null; this.cueSound[i] = map;
    }
  }

  /** Equip screen: asks for these skills to be resident, in order. Returns each REQ_* result (residency.ts). */
  preload(ids: readonly string[]): number[] {
    const res = this.residency;
    if (!res) throw new RecipeError('SKF-112', 'preload needs loadResident()');
    return ids.map(id => res.request(this.index[id]));
  }

  /** One frame. Reads `clock`, the queued requests; writes `shake`, `frozen`, `refused`; schedules cues on the sink. */
  frame(): void {
    /* zero-gc:begin XianxiaSkillHost.frame */
    const rts = this.runtimes, req = this.request, dt = this.clock[0], res = this.residency;
    // 1. Start queued casts: copy each row into its runtime's input (optimized code, no boxing) and cast. A skill that is
    // not resident refuses the cast and is asked for (a flag; the residency starts the load in its frame()).
    let refused = 0, notReady = 0;
    for (let q = 0; q < this.requestCount; q++) {
      const o = q * REQ_STRIDE, k = req[o + REQ_SKILL] | 0, rt = rts[k];
      if (rt === null) { notReady++; if (res !== null) res.want(k); continue; }
      const inp = rt.input;
      for (let c = 0; c < IN_STRIDE; c++) inp[c] = req[o + 1 + c];
      if (rt.cast() < 0) refused++;
    }
    this.requestCount = 0; this.refused = refused; this.notReady = notReady;
    // 2. Advance every skill; keep the strongest shake and count frozen casts.
    const origin = this.clock[1] - dt / 1000, sink = this.sink;
    let frozen = 0, best = 0, sx = 0, sy = 0;
    for (let r = 0; r < rts.length; r++) {
      const rt = rts[r];
      if (rt === null) continue;
      rt.dt[0] = dt;
      rt.advance();
      frozen += rt.frozenCount;
      const x = rt.shake[0], y = rt.shake[1], m = x * x + y * y;
      if (m > best) { best = m; sx = x; sy = y; }
      // 3. Cues of the casts set up this frame: trigger times are from the cast origin and already hold the anchor and,
      // on WebKit, the 19.44 ms offset. A skipped cue (whiff) is NaN.
      const n = rt.cueSlotCount;
      if (n === 0 || sink === null) continue;
      const cues = rt.cues, slots = rt.cueSlots, sound = this.cueSound[r], nc = sound.length, ct = this.cueTime;
      for (let j = 0; j < n; j++) {
        const base = slots[j] * nc;
        for (let i = 0; i < nc; i++) {
          const at = cues[(base + i) * 2 + 1];
          if (sound[i] >= 0 && at === at) { ct[0] = origin + at / 1000; sink.triggerFrom(sound[i], ct, 0); }
        }
      }
    }
    this.frozen = frozen; this.shake[0] = sx; this.shake[1] = sy;
    // 4. Residency: stamp the skills with live casts; retry waiting loads when a cast ended (allocates only on a load).
    if (res !== null) res.frame();
    /* zero-gc:end */
  }

  destroy(): void {
    if (this.residency) { this.residency.destroy(); this.residency = null; }
    for (const rt of this.runtimes) rt?.destroy();
    this.runtimes.length = 0;
  }
}
