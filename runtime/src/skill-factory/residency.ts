// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// VRAM residency for factory skills: which skills have their pages decoded right now, so that chain casts never push the
// decoded RGBA8 total to 45,000,000 B (Gate 2a, the studio's A15 Safari jetsam ceiling). docs/studio/skill-factory.md
// section 8 has the design and the numbers.
//
// The rule is admission before decode. A skill's bytes (its recipe's `vram.pages`, width × height × 4, × 4/3 with mips)
// are counted the moment its load starts, not when it finishes, so two loads in flight can never overshoot together.
// A load starts only if `committed + bytes < limit`; to make room it unloads the least recently cast skills that have no
// live cast for `minIdleFrames` (default 30). A skill with a live cast, or one still loading, is never unloaded (its sprites hold the textures). The bytes
// of an unloaded skill stay counted for `releaseFrames` more frames (default 3): WebGL frees a deleted texture only once
// the frames in flight that use it are done, so its memory and a new decode must not overlap. When
// there is still no room the request waits and is retried as casts end; a skill that cannot fit even with every other
// skill unloaded is refused for good (REQ_NEVER). A cast of a skill that is not resident is refused, never waited on:
// the game shows it as not ready, the way it shows a cooldown. Decoding in a combat frame is a hitch on any device.
//
// Per frame: `frame()` only reads live counts and stamps integers (no allocation, typed arrays only). Loads and unloads
// happen on events (equip, a cast of a skill that is not resident, a cast ending while a request waits) and allocate
// then, like any load.
import type { Texture } from 'pixi.js';
import { RecipeError, VRAM_LIMIT_BYTES, type CompiledSkill } from './recipe.js';
import type { SkillRuntime } from './runtime.js';

/** What the residency needs of a spawned skill: its live cast count (a live cast pins it) and a way to destroy it. */
export interface ResidentRuntime { readonly live: number; destroy(): void }

/** Residency state of a skill. RELEASING: unloaded, bytes still counted until the GPU has surely let the pages go. */
export const RES_UNLOADED = 0, RES_LOADING = 1, RES_RESIDENT = 2, RES_RELEASING = 3;
/** Result of `request()`: resident now, load started or still running, waiting for room, can never fit. */
export const REQ_RESIDENT = 0, REQ_LOADING = 1, REQ_WAITING = 2, REQ_NEVER = 3;

export interface ResidencyLoader {
  /**
   * Decodes this skill's pages, and only those, and returns its cells by frame name (e.g. `texturesFromAtlas`). Called
   * only after the skill's bytes are committed. Check the page sizes from the image headers before decoding
   * (`checkSheetBytes` in vfxb.ts): a page larger than the recipe declares would break the count.
   */
  load(skill: CompiledSkill): Promise<Readonly<Record<string, Texture>>>;
  /** Frees what `load` decoded: GPU textures and any decoded copy. The skill's runtime is already destroyed. */
  unload(skill: CompiledSkill, textures: Readonly<Record<string, Texture>>): void;
}

export interface VramResidencyOptions<R extends ResidentRuntime = SkillRuntime> {
  loader: ResidencyLoader;
  /** Builds a skill's runtime once its textures are decoded, e.g. `(s, t) => factory.spawn(s.id, { ...options, textures: t })`. */
  spawn: (skill: CompiledSkill, textures: Readonly<Record<string, Texture>>) => R;
  /** Strict ceiling: committed bytes stay below it. Default 45,000,000 B (Gate 2a). */
  limitBytes?: number;
  /** Skills it can hold (fixed at construction; default 32). */
  capacity?: number;
  /** Frames an unloaded skill's bytes stay counted (GPU frames in flight; default 3, an assumption the A15 run checks). */
  releaseFrames?: number;
  /**
   * Frames a skill must have had no live cast before it may be unloaded (default 30, half a second at 60 FPS), so a
   * skill cast again and again is not unloaded in the one-frame gap between two casts.
   */
  minIdleFrames?: number;
  /** A skill's runtime appeared (resident) or went away (unloaded, `null`). Event time, not per frame. */
  onChange?: (index: number, runtime: R | null) => void;
  /** A load failed: the skill is unloaded again and its bytes are free. */
  onError?: (index: number, error: unknown) => void;
}

export class VramResidency<R extends ResidentRuntime = SkillRuntime> {
  readonly limitBytes: number;
  readonly capacity: number;
  readonly skills: CompiledSkill[] = [];
  /** Skill id → index (load time). */
  readonly index: Record<string, number> = {};
  readonly runtimes: (R | null)[] = [];
  /** Per skill: RES_* state, decoded bytes, frame of the last live cast, waiting flag. Integers only (bytes < 2^31). */
  readonly state: Uint8Array;
  readonly bytes: Int32Array;
  readonly lastUse: Int32Array;
  readonly waiting: Uint8Array;
  /** Frame at which a RELEASING skill's bytes stop counting. */
  readonly releaseAt: Int32Array;
  readonly releaseFrames: number;
  readonly minIdleFrames: number;
  /** [0] bytes of skills loading or resident, [1] external reservations, [2] highest [0] + [1] ever, [3] frame count. */
  readonly ledger = new Int32Array(4);
  /** Loads started, unloads done, requests refused for good (counters for telemetry and tests). */
  readonly counters = new Int32Array(3);
  private readonly textures: (Readonly<Record<string, Texture>> | null)[] = [];
  private readonly external = new Map<string, number>();
  private readonly loader: ResidencyLoader;
  private readonly spawn: (skill: CompiledSkill, textures: Readonly<Record<string, Texture>>) => R;
  private readonly onChange?: (index: number, runtime: R | null) => void;
  private readonly onError?: (index: number, error: unknown) => void;
  private waitingCount = 0;
  /** 1 when room may have opened or a new skill is wanted: `frame()` retries the waiting requests once. */
  private freed = 0;
  private destroyed = false;

  constructor(options: VramResidencyOptions<R>) {
    this.limitBytes = options.limitBytes ?? VRAM_LIMIT_BYTES;
    if (!Number.isSafeInteger(this.limitBytes) || this.limitBytes <= 0 || this.limitBytes > 0x7fffffff) throw RangeError('limitBytes must be a positive integer below 2^31');
    this.capacity = options.capacity ?? 32;
    this.state = new Uint8Array(this.capacity); this.bytes = new Int32Array(this.capacity);
    this.lastUse = new Int32Array(this.capacity); this.waiting = new Uint8Array(this.capacity); this.releaseAt = new Int32Array(this.capacity);
    this.releaseFrames = options.releaseFrames ?? 3;
    if (!Number.isSafeInteger(this.releaseFrames) || this.releaseFrames < 0) throw RangeError('releaseFrames must be a non-negative integer');
    this.minIdleFrames = options.minIdleFrames ?? 30;
    if (!Number.isSafeInteger(this.minIdleFrames) || this.minIdleFrames < 0) throw RangeError('minIdleFrames must be a non-negative integer');
    this.loader = options.loader; this.spawn = options.spawn;
    this.onChange = options.onChange; this.onError = options.onError;
  }

  /** Bytes counted now: skills loading or resident plus external reservations. Always below `limitBytes`. */
  get committedBytes(): number { return this.ledger[0] + this.ledger[1]; }
  /** Highest `committedBytes` so far. */
  get peakBytes(): number { return this.ledger[2]; }

  /** Load time: adds a compiled skill (unloaded). Throws SKF-120 when it could never fit, even alone. */
  add(skill: CompiledSkill): number {
    if (skill.id in this.index) throw new RecipeError('SKF-111', `skill ${skill.id} is already in the residency`);
    if (this.skills.length >= this.capacity) throw new RecipeError('SKF-123', `residency holds at most ${this.capacity} skills`);
    if (!(skill.decodedBytes < this.limitBytes)) throw new RecipeError('SKF-120', `skill ${skill.id} decodes to ${skill.decodedBytes} B, not below ${this.limitBytes} B`);
    const i = this.skills.length;
    this.skills.push(skill); this.runtimes.push(null); this.textures.push(null); this.index[skill.id] = i;
    this.bytes[i] = skill.decodedBytes; this.state[i] = RES_UNLOADED;
    return i;
  }

  /**
   * Counts pages that are not factory skills (another pack, e.g. Van Kiem's ~25.6 MB, UI atlases) before they decode.
   * Returns true when counted: decode them now. False: nothing is counted yet, because idle skills were just unloaded and
   * are still releasing, or live casts hold the room; call again on a later frame and do not decode until it is true.
   */
  reserve(name: string, bytes: number): boolean {
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw RangeError('reserve: bytes must be a non-negative integer');
    if (this.external.has(name)) throw new RecipeError('SKF-121', `reservation ${name} already exists`);
    if (!(bytes < this.limitBytes)) throw new RecipeError('SKF-121', `reservation ${name} of ${bytes} B can never fit below ${this.limitBytes} B`);
    if (!this.makeRoom(bytes, -1)) return false;
    this.external.set(name, bytes); this.ledger[1] += bytes; this.note();
    return true;
  }

  /** Drops an external reservation (after its pages are destroyed). Waiting requests are retried on the next frame. */
  unreserve(name: string): void {
    const b = this.external.get(name);
    if (b === undefined) return;
    this.external.delete(name); this.ledger[1] -= b; this.freed = 1;
  }

  /** Marks a skill wanted, without allocating: `frame()` requests it. For the cast path of a skill that is not resident. */
  want(i: number): void {
    const st = this.state[i];
    if (this.waiting[i] === 0 && (st === RES_UNLOADED || st === RES_RELEASING)) { this.waiting[i] = 1; this.waitingCount++; this.freed = 1; }
  }

  /**
   * Asks for a skill to be resident (equip screen, preload, or a refused cast). Starts its load if it fits now, after
   * unloading idle skills (least recently cast first); otherwise it waits and is retried as casts end.
   */
  request(i: number): number {
    const st = this.state[i];
    if (st === RES_RESIDENT) return REQ_RESIDENT;
    if (st === RES_LOADING) return REQ_LOADING;
    if (st === RES_RELEASING) { this.want(i); return REQ_WAITING; } // reload once its old pages are gone
    const need = this.bytes[i];
    if (!(need + this.ledger[1] < this.limitBytes)) {
      this.clearWaiting(i); this.counters[2]++;
      return REQ_NEVER; // cannot fit next to the external reservations even with every skill unloaded
    }
    if (!this.makeRoom(need, i)) { this.want(i); return REQ_WAITING; }
    this.clearWaiting(i);
    this.startLoad(i);
    return REQ_LOADING;
  }

  /** Unloads a skill now. Refused (false) while it loads or has a live cast. */
  evict(i: number): boolean {
    if (this.state[i] !== RES_RESIDENT) return this.state[i] !== RES_LOADING;
    const rt = this.runtimes[i];
    if (rt !== null && rt.live > 0) return false;
    this.unloadAt(i);
    return true;
  }

  /**
   * Per frame, after the skills advanced: stamps the skills with live casts (the LRU clock) and retries waiting requests
   * when room may have opened. Allocation-free unless a load starts.
   */
  frame(): void {
    /* zero-gc:begin VramResidency.frame */
    const n = this.skills.length, st = this.state, rts = this.runtimes, use = this.lastUse, tick = ++this.ledger[3];
    for (let i = 0; i < n; i++) {
      if (st[i] === RES_RELEASING) {
        if (tick >= this.releaseAt[i]) { st[i] = RES_UNLOADED; this.ledger[0] -= this.bytes[i]; this.freed = 1; }
        continue;
      }
      if (st[i] !== RES_RESIDENT) continue;
      const rt = rts[i];
      if (rt !== null && rt.live > 0) use[i] = tick; // still pinned
      else if (use[i] === tick - this.minIdleFrames) this.freed = 1; // idle long enough from now on: room may open
    }
    if (this.waitingCount > 0 && this.freed === 1) {
      this.freed = 0;
      for (let i = 0; i < n && this.waitingCount > 0; i++) if (this.waiting[i] === 1) this.request(i);
    } else this.freed = 0;
    /* zero-gc:end */
  }

  /** Unloads everything (scene exit). */
  destroy(): void {
    for (let i = 0; i < this.skills.length; i++) {
      if (this.state[i] === RES_RESIDENT) this.unloadAt(i);
      if (this.state[i] === RES_RELEASING) { this.state[i] = RES_UNLOADED; this.ledger[0] -= this.bytes[i]; }
    }
    this.destroyed = true;
  }

  /**
   * Unloads idle skills, least recently cast first, until `need` more bytes fit strictly below the limit once the
   * releasing ones are gone. True only when they fit now; false while the room is still releasing or is held.
   */
  private makeRoom(need: number, except: number): boolean {
    for (;;) {
      const committed = this.ledger[0] + this.ledger[1];
      if (committed + need < this.limitBytes) return true;
      let releasing = 0;
      for (let i = 0; i < this.skills.length; i++) if (this.state[i] === RES_RELEASING) releasing += this.bytes[i];
      if (committed - releasing + need < this.limitBytes) return false; // enough is on its way out: wait for it
      let pick = -1, oldest = 0x7fffffff;
      const idleBefore = this.ledger[3] - this.minIdleFrames;
      for (let i = 0; i < this.skills.length; i++) {
        if (i === except || this.state[i] !== RES_RESIDENT) continue;
        const rt = this.runtimes[i];
        if ((rt !== null && rt.live > 0) || this.lastUse[i] > idleBefore) continue; // pinned, or cast too recently
        if (this.lastUse[i] < oldest) { oldest = this.lastUse[i]; pick = i; }
      }
      if (pick < 0) return false;
      this.unloadAt(pick);
    }
  }

  private startLoad(i: number): void {
    const skill = this.skills[i];
    this.state[i] = RES_LOADING; this.ledger[0] += this.bytes[i]; this.counters[0]++; this.note();
    this.lastUse[i] = this.ledger[3];
    let p: Promise<Readonly<Record<string, Texture>>>;
    try { p = this.loader.load(skill); } catch (e) { this.loadFailed(i, e); return; }
    p.then(textures => {
      if (this.destroyed || this.state[i] !== RES_LOADING) { this.loader.unload(skill, textures); return; }
      let rt: R;
      try { rt = this.spawn(skill, textures); }
      catch (e) { this.loader.unload(skill, textures); this.loadFailed(i, e); return; }
      this.textures[i] = textures; this.runtimes[i] = rt; this.state[i] = RES_RESIDENT; this.lastUse[i] = this.ledger[3];
      this.onChange?.(i, rt);
    }, e => this.loadFailed(i, e));
  }

  private loadFailed(i: number, e: unknown): void {
    if (this.state[i] === RES_LOADING) { this.state[i] = RES_UNLOADED; this.ledger[0] -= this.bytes[i]; this.freed = 1; }
    this.onError?.(i, e);
  }

  private unloadAt(i: number): void {
    const rt = this.runtimes[i], tex = this.textures[i];
    this.runtimes[i] = null; this.textures[i] = null; this.state[i] = RES_UNLOADED;
    rt?.destroy();
    if (tex) this.loader.unload(this.skills[i], tex);
    this.counters[1]++;
    if (this.releaseFrames === 0) { this.ledger[0] -= this.bytes[i]; this.freed = 1; }
    else { this.state[i] = RES_RELEASING; this.releaseAt[i] = this.ledger[3] + this.releaseFrames; }
    this.onChange?.(i, null);
  }

  private clearWaiting(i: number): void { if (this.waiting[i] === 1) { this.waiting[i] = 0; this.waitingCount--; } }

  private note(): void {
    const c = this.ledger[0] + this.ledger[1];
    if (!(c < this.limitBytes)) throw new RecipeError('SKF-122', `residency committed ${c} B, not below ${this.limitBytes} B (bug)`);
    if (c > this.ledger[2]) this.ledger[2] = c;
  }
}
