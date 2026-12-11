// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// VRAM residency for factory skills: the skill-shaped view of the engine's VramManager (runtime/src/core/vram-manager.ts).
// A skill is one resource with one tier by default (its recipe's `vram.pages`, width × height × 4, × 4/3 with mips), or
// with the lower tiers the `tiers` hook returns (half-resolution sheets from Art, asset-handoff-spec.md section 3.4); its
// live casts pin it; a cast of a skill that is not resident is refused and the skill is wanted. Everything else (admission
// before decode, LRU eviction of idle skills after `minIdleFrames`, the two-phase release over `releaseFrames`, the
// queue) is the manager's, shared with any other module that decodes textures when a `manager` is passed in.
// docs/studio/skill-factory.md section 8 and docs/studio/engine-architecture.md section 2 have the design.
//
// Release order, per evicted skill: its runtime is destroyed at once (its sprites stop drawing the pages), and
// `loader.unload` (destroy the GPU textures) runs `releaseFrames` frames later, when the frames in flight that sampled
// them are done; the bytes count until then.
//
// Per frame: `frame()` copies live cast counts into the manager's pins and calls `VramManager.frame()` (no allocation,
// typed arrays only). Loads and unloads happen on events and allocate then, like any load.
//
// Degrade (engine-architecture.md section 2, rule 7): when the manager reports PRESSURE_CRITICAL (a skill has waited
// with no room and nothing evictable for `criticalAfterFrames`), (1) a waiting skill with a lower tier loads that tier,
// (2) a new request of a skill at or below the manager's `shedPriority` is refused (REQ_BUSY: show it as not ready, like
// a cooldown) instead of queued, and (3) every runtime gets `setDetail(level)`: factory skills draw every second
// particle until the level drops. (3) eases fill rate and CPU, not decoded bytes; (1) and (2) are what keep VRAM down.
import type { Texture } from 'pixi.js';
import { VP_LEVEL, VR_LOADING, VR_RELEASING, VR_RESIDENT, VR_UNLOADED, VRQ_BUSY, VRQ_LOADING, VRQ_NEVER, VRQ_RESIDENT, VRQ_WAITING, VramManager } from '../core/vram-manager.js';
import { RecipeError, VRAM_LIMIT_BYTES, type CompiledSkill } from './recipe.js';
import type { SkillRuntime } from './runtime.js';

/** What the residency needs of a spawned skill: its live cast count (a live cast pins it) and a way to destroy it. */
export interface ResidentRuntime {
  readonly live: number;
  destroy(): void;
  /** Optional: the manager's pressure level changed (PRESSURE_*); shed procedural detail at CRITICAL. Event time. */
  setDetail?(level: number): void;
}

/** Residency state of a skill (same values as the manager's VR_*). RELEASING: unloaded, bytes still counted. */
export const RES_UNLOADED = VR_UNLOADED, RES_LOADING = VR_LOADING, RES_RESIDENT = VR_RESIDENT, RES_RELEASING = VR_RELEASING;
/**
 * Result of `request()`: resident now, load started or still running, waiting for room, can never fit, refused for now
 * (PRESSURE_CRITICAL load shedding, or a skill registered with `onFull: 'refuse'`: not ready, like a cooldown).
 */
export const REQ_RESIDENT = VRQ_RESIDENT, REQ_LOADING = VRQ_LOADING, REQ_WAITING = VRQ_WAITING, REQ_NEVER = VRQ_NEVER, REQ_BUSY = VRQ_BUSY;

export interface ResidencyLoader {
  /**
   * Decodes this skill's pages, and only those, and returns its cells by frame name (e.g. `texturesFromAtlas`). Called
   * only after the skill's bytes are committed. Check the page sizes from the image headers before decoding
   * (`checkSheetBytes` in vfxb.ts): a page larger than the recipe declares would break the count.
   */
  load(skill: CompiledSkill, tier: number): Promise<Readonly<Record<string, Texture>>>;
  /** Frees what `load` decoded: GPU textures and any decoded copy, `releaseFrames` frames after the runtime was destroyed. */
  unload(skill: CompiledSkill, textures: Readonly<Record<string, Texture>>, tier: number): void;
}

export interface VramResidencyOptions<R extends ResidentRuntime = SkillRuntime> {
  loader: ResidencyLoader;
  /** Builds a skill's runtime once its textures are decoded, e.g. `(s, t) => factory.spawn(s.id, { ...options, textures: t })`. */
  spawn: (skill: CompiledSkill, textures: Readonly<Record<string, Texture>>) => R;
  /**
   * The engine's shared manager, when other modules decode textures too: the skills then share its one budget.
   * Default: a manager of its own (`limitBytes`, `capacity`, `releaseFrames`, `minIdleFrames` apply to it only then).
   * With a shared manager, call `frame()` here instead of the manager's (it copies the pins, then runs the manager).
   */
  manager?: VramManager;
  /** Strict ceiling: committed bytes stay below it. Default 45,000,000 B (Gate 2a). */
  limitBytes?: number;
  /** Skills it can hold (fixed at construction; default 32). */
  capacity?: number;
  /** Frames between a skill's runtime destroyed and its textures destroyed (GPU frames in flight; default 3, an assumption the A15 run checks). */
  releaseFrames?: number;
  /**
   * Frames a skill must have had no live cast before it may be unloaded (default 30, half a second at 60 FPS), so a
   * skill cast again and again is not unloaded in the one-frame gap between two casts.
   */
  minIdleFrames?: number;
  /** Priority of the skills in a shared manager (0-255, default 128). */
  priority?: number;
  /**
   * Decoded bytes per quality tier of a skill, tier 0 first and equal to `skill.decodedBytes`, each next one smaller (up
   * to 4). Default: `[skill.decodedBytes]`, no lower tier. Return the reduced sheets' bytes once Art delivers them
   * (asset-handoff-spec.md section 3.4); `loader.load(skill, tier)` must then decode the sheets of that tier.
   */
  tiers?: (skill: CompiledSkill) => readonly number[];
  /** What a request does when there is no room (the manager's policy): 'queue' (default), 'degrade', 'refuse'. */
  onFull?: 'queue' | 'degrade' | 'refuse';
  /** 'queue' only: frames a skill waits before a lower tier is accepted (default -1: only at PRESSURE_CRITICAL). */
  degradeAfterFrames?: number;
  /** A skill's runtime appeared (resident) or went away (unloaded, `null`). Event time, not per frame. */
  onChange?: (index: number, runtime: R | null) => void;
  /** A load failed: the skill is unloaded again and its bytes are free. */
  onError?: (index: number, error: unknown) => void;
}

export class VramResidency<R extends ResidentRuntime = SkillRuntime> {
  readonly manager: VramManager;
  readonly limitBytes: number;
  readonly capacity: number;
  readonly skills: CompiledSkill[] = [];
  /** Skill id → index (load time). */
  readonly index: Record<string, number> = {};
  readonly runtimes: (R | null)[] = [];
  /** Skill index → manager resource index. */
  readonly slot: Int32Array;
  readonly releaseFrames: number;
  readonly minIdleFrames: number;
  private readonly textures: (Readonly<Record<string, Texture>> | null)[] = [];
  private readonly loader: ResidencyLoader;
  private readonly spawn: (skill: CompiledSkill, textures: Readonly<Record<string, Texture>>) => R;
  private readonly onChange?: (index: number, runtime: R | null) => void;
  private readonly onError?: (index: number, error: unknown) => void;
  private readonly priority: number;
  private readonly owned: boolean;
  private readonly tiersOf?: (skill: CompiledSkill) => readonly number[];
  private readonly onFull: 'queue' | 'degrade' | 'refuse';
  private readonly degradeAfterFrames: number;
  /** Pressure level last handed to the runtimes (`setDetail`). */
  private detailLevel = 0;

  constructor(options: VramResidencyOptions<R>) {
    this.capacity = options.capacity ?? 32;
    this.owned = !options.manager;
    this.manager = options.manager ?? new VramManager({
      budgetBytes: options.limitBytes ?? VRAM_LIMIT_BYTES, capacity: this.capacity,
      releaseFrames: options.releaseFrames, minIdleFrames: options.minIdleFrames,
    });
    this.limitBytes = this.manager.budgetBytes;
    this.releaseFrames = this.manager.releaseFrames; this.minIdleFrames = this.manager.minIdleFrames;
    this.slot = new Int32Array(this.capacity).fill(-1);
    this.priority = options.priority ?? 128;
    this.loader = options.loader; this.spawn = options.spawn;
    this.onChange = options.onChange; this.onError = options.onError;
    this.tiersOf = options.tiers; this.onFull = options.onFull ?? 'queue'; this.degradeAfterFrames = options.degradeAfterFrames ?? -1;
  }

  /** The manager's pressure level (PRESSURE_*) as of its last frame. */
  get level(): number { return this.manager.pressure[VP_LEVEL]; }
  /** Tier skill `i` is loaded at (valid while loading, resident or releasing). */
  tierOf(i: number): number { return this.manager.tier[this.slot[i]]; }

  /** Per skill: RES_* state (the manager's, by skill index when the manager is its own). */
  get state(): Uint8Array { return this.owned ? this.manager.state : this.view(this.manager.state); }
  /** Frame of the last live cast, per skill (own manager). */
  get lastUse(): Int32Array { return this.manager.lastUse; }
  /** [0] skill bytes loading, resident or releasing, [1] external reservations, [2] peak, [3] frames (the manager's ledger). */
  get ledger(): Int32Array { return this.manager.ledger; }
  /** Loads started, unloads done, requests refused for good (the manager's counters 0-2). */
  get counters(): Int32Array { return this.manager.counters; }
  /** Bytes counted now: everything in the manager. Always below `limitBytes`. */
  get committedBytes(): number { return this.manager.committedBytes; }
  get peakBytes(): number { return this.manager.peakBytes; }
  /** Decoded bytes of skill `i` (from its recipe). */
  bytesOf(i: number): number { return this.skills[i].decodedBytes; }

  /** Load time: adds a compiled skill (unloaded). Throws SKF-120 when it could never fit, even alone. */
  add(skill: CompiledSkill): number {
    if (skill.id in this.index) throw new RecipeError('SKF-111', `skill ${skill.id} is already in the residency`);
    if (this.skills.length >= this.capacity) throw new RecipeError('SKF-123', `residency holds at most ${this.capacity} skills`);
    if (!(skill.decodedBytes < this.limitBytes)) throw new RecipeError('SKF-120', `skill ${skill.id} decodes to ${skill.decodedBytes} B, not below ${this.limitBytes} B`);
    const tiers = this.tiersOf ? this.tiersOf(skill) : [skill.decodedBytes];
    if (!tiers || tiers.length < 1 || tiers[0] !== skill.decodedBytes) throw new RecipeError('SKF-125', `skill ${skill.id}: tiers must start with its decoded bytes ${skill.decodedBytes}`);
    const i = this.skills.length;
    this.skills.push(skill); this.runtimes.push(null); this.textures.push(null); this.index[skill.id] = i;
    let r: number;
    try {
      r = this.manager.register({
        name: `skill:${skill.id}`, tiers, priority: this.priority, onFull: this.onFull, degradeAfterFrames: this.degradeAfterFrames,
        load: tier => this.loader.load(skill, tier).then(textures => {
          if (this.manager.state[this.slot[i]] !== VR_LOADING) { this.loader.unload(skill, textures, tier); return; }
          let rt: R;
          try { rt = this.spawn(skill, textures); } catch (e) { this.loader.unload(skill, textures, tier); throw e; }
          this.textures[i] = textures; this.runtimes[i] = rt;
          if (this.detailLevel !== 0) rt.setDetail?.(this.detailLevel);
          this.onChange?.(i, rt);
        }),
        detach: () => {
          const rt = this.runtimes[i];
          this.runtimes[i] = null;
          if (rt) { rt.destroy(); this.onChange?.(i, null); }
        },
        destroy: tier => {
          const rt = this.runtimes[i], tex = this.textures[i];
          this.runtimes[i] = null; this.textures[i] = null;
          if (rt) { rt.destroy(); this.onChange?.(i, null); } // a load that finished after the manager was destroyed
          if (tex) this.loader.unload(skill, tex, tier);
        },
        onError: e => this.onError?.(i, e),
      });
    } catch (e) {
      // A bad tier list (VRM-101 / VRM-103): undo the skill's entry so the residency stays in step with the manager.
      this.skills.pop(); this.runtimes.pop(); this.textures.pop(); delete this.index[skill.id];
      throw new RecipeError('SKF-125', `skill ${skill.id}: ${(e as Error).message}`);
    }
    if (this.owned && r !== i) throw Error('VramResidency: own manager out of step');
    this.slot[i] = r;
    return i;
  }

  /** Counts pages that are not factory skills (another pack, e.g. Van Kiem's ~25.6 MB, UI atlases) before they decode. */
  reserve(name: string, bytes: number): boolean {
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw RangeError('reserve: bytes must be a non-negative integer');
    if (!(bytes < this.limitBytes)) throw new RecipeError('SKF-121', `reservation ${name} of ${bytes} B can never fit below ${this.limitBytes} B`);
    this.syncPins();
    try { return this.manager.reserve(name, bytes); }
    catch (e) { throw new RecipeError('SKF-121', (e as Error).message); }
  }

  /** Drops an external reservation (after its pages are destroyed); its bytes count `releaseFrames` more frames. */
  unreserve(name: string): void { this.manager.unreserve(name); }

  /** Marks a skill wanted, without allocating: `frame()` requests it. For the cast path of a skill that is not resident. */
  want(i: number): void { this.manager.want(this.slot[i]); }

  /** Asks for a skill to be resident (equip screen, preload, or a refused cast). Returns REQ_* (REQ_BUSY: shed at CRITICAL). */
  request(i: number): number {
    this.syncPins();
    return this.manager.request(this.slot[i]);
  }

  /** Unloads a skill now. Refused (false) while it loads or has a live cast. */
  evict(i: number): boolean { this.syncPins(); return this.manager.evict(this.slot[i]); }

  /** Per frame, after the skills advanced: live casts pin their skill, then the manager runs its frame. */
  frame(): void {
    /* zero-gc:begin VramResidency.frame */
    this.syncPins();
    this.manager.frame();
    if (this.manager.pressure[VP_LEVEL] !== this.detailLevel) this.applyDetail(); // event time: the level changed
    /* zero-gc:end */
  }

  /** Hands the new pressure level to every runtime (`setDetail`). Runs when the level changes, not per frame. */
  private applyDetail(): void {
    const lvl = this.detailLevel = this.manager.pressure[VP_LEVEL], rts = this.runtimes;
    for (let i = 0; i < rts.length; i++) { const rt = rts[i]; if (rt !== null && rt.setDetail) rt.setDetail(lvl); }
  }

  /** Unloads everything (scene exit): the whole manager when it is its own, else this residency's skills. */
  destroy(): void {
    if (this.owned) { this.manager.destroy(); return; }
    const m = this.manager;
    for (let i = 0; i < this.skills.length; i++) { m.pins[this.slot[i]] = 0; m.cancel(this.slot[i]); m.evict(this.slot[i]); }
  }

  /** Live cast counts → pins (a live cast holds its skill's textures). */
  private syncPins(): void {
    const rts = this.runtimes, pins = this.manager.pins, slot = this.slot;
    for (let i = 0; i < rts.length; i++) { const rt = rts[i]; pins[slot[i]] = rt !== null && rt.live > 0 ? 1 : 0; }
  }

  private view(a: Uint8Array): Uint8Array {
    const out = new Uint8Array(this.skills.length);
    for (let i = 0; i < out.length; i++) out[i] = a[this.slot[i]];
    return out;
  }
}
