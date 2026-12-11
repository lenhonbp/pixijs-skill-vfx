// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Engine core: VramManager, one ledger of decoded GPU memory for the whole engine. It knows resources by index, their
// decoded size per quality tier, who pins them and when they were last used; it knows nothing about skills, packs or
// atlases. Skills (skill-factory/residency.ts), atlas packs, UI pages and anything else that decodes textures register
// here, so that every decode in the game is admitted against one budget: 45,000,000 B (Gate 2a) by default.
// docs/studio/engine-architecture.md section 2 is the design.
//
// Rules, in the order they apply:
//  1. Admission before decode. A resource's bytes are committed the moment its load starts. A load starts only if
//     committed + bytes < budget, so loads in flight at the same time can never overshoot together.
//  2. Room comes from idle resources only. To admit a request, the manager evicts resident resources that are not
//     pinned and were not used for `minIdleFrames` frames, lowest priority first, then least recently used. It never
//     evicts a resource whose priority is above the requester's, a pinned one, or one still loading.
//  3. Two-phase release. Evicting calls the resource's `detach` now (its owner stops drawing it: sprites swap to an
//     empty texture, runtimes are destroyed). The GPU texture is destroyed (`destroy`: unbind, delete) only
//     `releaseFrames` frames later (default 3, `GPU_FRAMES_IN_FLIGHT`), once the frames in flight that sampled it are
//     done, and its bytes stay committed until then. On WebKit a texture deleted while a submitted frame still
//     samples it is freed late; counting it until then keeps the real peak under the ledger. Three frames is an
//     assumption the A15 run checks (Web Inspector memory timeline).
//  4. Concurrency. Requests that do not fit wait in a queue, served by priority, then arrival order. A request that
//     cannot fit now while a smaller one behind it can lets the smaller one through (backfill), until it has waited
//     `starveFrames`; then nothing behind it is admitted, so evictions accumulate room for it.
//  5. Degrade. A resource may have lower-quality tiers (half-resolution pages: a quarter of the bytes). Policy
//     'degrade' takes the best tier that fits now; 'queue' waits for the tier asked for, and accepts a lower one after
//     `degradeAfterFrames`; 'refuse' never waits (REQ result BUSY: show it as not ready, like a cooldown).
//  6. A request that cannot fit even with every resource evicted (its smallest tier next to external reservations)
//     is refused for good: NEVER.
// Per frame: `frame()` reads pins and stamps integers in typed arrays; it allocates only when an event happens in it
// (a load starts, a delayed destroy runs), and those are load-time costs, excluded from the zero-GC gate by design.
import { GPU_FRAMES_IN_FLIGHT, VRAM_BUDGET_BYTES } from './budget.js';

/** Resource states (`state[i]`). RELEASING: detached, GPU texture not destroyed yet, bytes still committed. */
export const VR_UNLOADED = 0, VR_LOADING = 1, VR_RESIDENT = 2, VR_RELEASING = 3;
/** `request()` results. BUSY: policy 'refuse' and no room now (not queued). NEVER: can never fit. */
export const VRQ_RESIDENT = 0, VRQ_LOADING = 1, VRQ_WAITING = 2, VRQ_NEVER = 3, VRQ_BUSY = 4;
/** Full-budget policies (`policy[i]`). */
export const ON_FULL_QUEUE = 0, ON_FULL_DEGRADE = 1, ON_FULL_REFUSE = 2;
/** `ledger` columns. */
export const VL_COMMITTED = 0, VL_EXTERNAL = 1, VL_PEAK = 2, VL_FRAME = 3, VL_RELEASING = 4;
/** `counters` columns. */
export const VC_LOADS = 0, VC_EVICTIONS = 1, VC_NEVER = 2, VC_DEGRADED = 3, VC_BUSY = 4, VC_FAILED = 5, VC_DESTROYED = 6, VC_WAIT_FRAMES = 7;
/** Quality tiers per resource. */
export const MAX_TIERS = 4;

const FIT = 0, SOON = 1, NO = 2;

export class VramError extends Error {
  constructor(readonly code: string, message: string) { super(`${code}: ${message}`); this.name = 'VramError'; }
}

export interface VramResourceSpec {
  /** Unique name (diagnostics, `indexOf`). */
  name: string;
  /**
   * Decoded bytes per quality tier: tier 0 is full quality, each next one strictly smaller (e.g. half-resolution pages:
   * a quarter). One entry: no degrade. Each must be a positive integer below the budget. Read page sizes from the image
   * headers before decoding (`imageHeaderSize` in skill-factory/vfxb.ts): a page larger than declared breaks the count.
   */
  tiers: readonly number[];
  /** 0-255, default 128. Served first when waiting; a request never evicts a resource of higher priority. */
  priority?: number;
  /** What a request does when there is no room: 'queue' (default), 'degrade', 'refuse'. */
  onFull?: 'queue' | 'degrade' | 'refuse';
  /** 'queue' only: frames a request waits before a lower tier is accepted. Default -1: never. */
  degradeAfterFrames?: number;
  /**
   * Decodes tier `tier`. Called only once its bytes are committed. Return a promise (resident when it resolves, freed
   * when it rejects) or nothing (resident now).
   */
  load(tier: number, index: number): PromiseLike<unknown> | void;
  /** The owner stops drawing the resource, now (evict). Optional. */
  detach?(tier: number, index: number): void;
  /** Destroys the GPU textures (unbind, delete), `releaseFrames` frames after `detach`. */
  destroy(tier: number, index: number): void;
  /** A load finished: resident at `tier`. */
  onReady?(tier: number, index: number): void;
  /** A load failed: the resource is unloaded again and its bytes are free. */
  onError?(error: unknown, index: number): void;
}

export interface VramManagerOptions {
  /** Strict ceiling: committed bytes stay below it. Default 45,000,000 B (Gate 2a). Integer below 2^31. */
  budgetBytes?: number;
  /** Resources it can hold (fixed at construction; default 64). */
  capacity?: number;
  /** Frames between `detach` and `destroy` (GPU frames in flight; default 3). */
  releaseFrames?: number;
  /** Frames a resource must be unused and unpinned before it may be evicted (default 30, half a second at 60 FPS). */
  minIdleFrames?: number;
  /** Frames a waiting request lets smaller ones pass before it blocks the queue for itself (default 60). */
  starveFrames?: number;
  /** External reservations that may be releasing at once (default 32). */
  externalCapacity?: number;
}

export class VramManager {
  readonly budgetBytes: number;
  readonly capacity: number;
  readonly releaseFrames: number;
  readonly minIdleFrames: number;
  readonly starveFrames: number;
  readonly names: string[] = [];
  readonly index: Record<string, number> = {};
  /** Per resource (integers only, all typed arrays): */
  readonly state: Uint8Array;
  /** Tier committed now (valid while LOADING, RESIDENT, RELEASING). */
  readonly tier: Uint8Array;
  /** Bytes committed now (0 while UNLOADED). */
  readonly bytes: Int32Array;
  /** Pin count: writers may set it directly each frame (e.g. live casts) or use `pin` / `unpin`. Pinned: never evicted. */
  readonly pins: Int32Array;
  /** Frame of last use (pinned frames and `use()` stamp it): the LRU clock. */
  readonly lastUse: Int32Array;
  /** Waiting flag, the tier asked for, the frame and order it started waiting. */
  readonly waiting: Uint8Array;
  readonly wantTier: Uint8Array;
  readonly waitSince: Int32Array;
  readonly waitSeq: Int32Array;
  readonly priority: Uint8Array;
  readonly policy: Uint8Array;
  readonly degradeAfter: Int32Array;
  /** Frame at which a RELEASING resource is destroyed. */
  readonly releaseAt: Int32Array;
  /** Tier sizes, MAX_TIERS per resource (0 past the last tier), and the count. */
  readonly tierBytes: Int32Array;
  readonly tierCount: Uint8Array;
  /** [VL_COMMITTED] resource bytes loading, resident or releasing; [VL_EXTERNAL] reservations; [VL_PEAK] highest total;
   * [VL_FRAME] frames run; [VL_RELEASING] bytes on their way out (resources and reservations). */
  readonly ledger = new Int32Array(5);
  /** VC_* counters, for telemetry and tests. */
  readonly counters = new Int32Array(8);
  private readonly specs: VramResourceSpec[] = [];
  private readonly gen: Int32Array;
  private readonly tried: Uint8Array;
  private readonly external = new Map<string, number>();
  private readonly extBytes: Int32Array;
  private readonly extAt: Int32Array;
  private extCount = 0;
  private waitingCount = 0;
  private seq = 0;
  /** A request that waited `starveFrames`: nothing of its priority or lower is admitted before it. -1: none. */
  private blockedBy = -1;
  /** 1 when room may have opened or a request became eligible: `frame()` serves the queue once. */
  private freed = 0;
  private destroyed = false;

  constructor(options: VramManagerOptions = {}) {
    const budget = this.budgetBytes = options.budgetBytes ?? VRAM_BUDGET_BYTES;
    if (!Number.isSafeInteger(budget) || budget <= 0 || budget > 0x7fffffff) throw new VramError('VRM-100', 'budgetBytes must be a positive integer below 2^31');
    const c = this.capacity = options.capacity ?? 64;
    if (!Number.isSafeInteger(c) || c < 1) throw new VramError('VRM-100', 'capacity must be a positive integer');
    this.releaseFrames = nonNegative(options.releaseFrames ?? GPU_FRAMES_IN_FLIGHT, 'releaseFrames');
    this.minIdleFrames = nonNegative(options.minIdleFrames ?? 30, 'minIdleFrames');
    this.starveFrames = nonNegative(options.starveFrames ?? 60, 'starveFrames');
    const e = nonNegative(options.externalCapacity ?? 32, 'externalCapacity');
    this.state = new Uint8Array(c); this.tier = new Uint8Array(c); this.bytes = new Int32Array(c); this.pins = new Int32Array(c);
    this.lastUse = new Int32Array(c); this.waiting = new Uint8Array(c); this.wantTier = new Uint8Array(c);
    this.waitSince = new Int32Array(c); this.waitSeq = new Int32Array(c); this.priority = new Uint8Array(c);
    this.policy = new Uint8Array(c); this.degradeAfter = new Int32Array(c); this.releaseAt = new Int32Array(c);
    this.tierBytes = new Int32Array(c * MAX_TIERS); this.tierCount = new Uint8Array(c);
    this.gen = new Int32Array(c); this.tried = new Uint8Array(c);
    this.extBytes = new Int32Array(e); this.extAt = new Int32Array(e);
  }

  /** Resources registered. */
  get count(): number { return this.names.length; }
  /** Bytes counted now (resources loading, resident or releasing, plus reservations). Always below `budgetBytes`. */
  get committedBytes(): number { return this.ledger[VL_COMMITTED] + this.ledger[VL_EXTERNAL]; }
  get peakBytes(): number { return this.ledger[VL_PEAK]; }
  /** Bytes a new load could use now without evicting anything. */
  get freeBytes(): number { return this.budgetBytes - 1 - this.committedBytes; }
  /** Requests waiting for room. */
  get waitingRequests(): number { return this.waitingCount; }
  indexOf(name: string): number { const i = this.index[name]; return i === undefined ? -1 : i; }

  /** Load time: adds a resource (unloaded). Throws VRM-101..103 when its tiers are invalid, VRM-104 when full. */
  register(spec: VramResourceSpec): number {
    if (this.destroyed) throw new VramError('VRM-109', 'manager is destroyed');
    if (spec.name in this.index) throw new VramError('VRM-102', `resource ${spec.name} is already registered`);
    if (this.names.length >= this.capacity) throw new VramError('VRM-104', `manager holds at most ${this.capacity} resources`);
    const t = spec.tiers;
    if (!t || t.length < 1 || t.length > MAX_TIERS) throw new VramError('VRM-101', `${spec.name}: 1 to ${MAX_TIERS} tiers`);
    for (let k = 0; k < t.length; k++) {
      if (!Number.isSafeInteger(t[k]) || t[k] <= 0) throw new VramError('VRM-101', `${spec.name}: tier ${k} must be a positive integer of bytes`);
      if (k > 0 && !(t[k] < t[k - 1])) throw new VramError('VRM-101', `${spec.name}: each tier must be smaller than the one before`);
      if (!(t[k] < this.budgetBytes)) throw new VramError('VRM-103', `${spec.name}: tier ${k} decodes to ${t[k]} B, not below ${this.budgetBytes} B`);
    }
    const pr = spec.priority ?? 128;
    if (!Number.isSafeInteger(pr) || pr < 0 || pr > 255) throw new VramError('VRM-101', `${spec.name}: priority must be an integer 0-255`);
    const i = this.names.length;
    this.names.push(spec.name); this.specs.push(spec); this.index[spec.name] = i;
    for (let k = 0; k < t.length; k++) this.tierBytes[i * MAX_TIERS + k] = t[k];
    this.tierCount[i] = t.length; this.priority[i] = pr;
    this.policy[i] = spec.onFull === 'degrade' ? ON_FULL_DEGRADE : spec.onFull === 'refuse' ? ON_FULL_REFUSE : ON_FULL_QUEUE;
    this.degradeAfter[i] = spec.degradeAfterFrames ?? -1;
    this.state[i] = VR_UNLOADED; this.lastUse[i] = this.ledger[VL_FRAME];
    return i;
  }

  /** Bytes of tier `k` of resource `i`. */
  tierSize(i: number, k: number): number { return this.tierBytes[i * MAX_TIERS + k]; }

  /**
   * Asks for resource `i` at tier `tier` (0: best). Starts its load if it fits now, after evicting idle resources;
   * otherwise applies its policy. A resource already resident (at any tier) answers RESIDENT: to change its tier,
   * `evict` it and request again once it is unloaded.
   */
  request(i: number, tier = 0): number {
    const st = this.state[i];
    if (st === VR_RESIDENT) return VRQ_RESIDENT;
    if (st === VR_LOADING) return VRQ_LOADING;
    const last = this.tierCount[i] - 1;
    if (tier < 0) tier = 0; else if (tier > last) tier = last;
    // Can never fit: its smallest allowed tier next to the reservations, with every resource evicted.
    const floor = this.policy[i] === ON_FULL_QUEUE && this.degradeAfter[i] < 0 ? tier : last;
    if (!(this.tierBytes[i * MAX_TIERS + floor] + this.ledger[VL_EXTERNAL] < this.budgetBytes)) {
      this.clearWaiting(i); this.counters[VC_NEVER]++;
      return VRQ_NEVER;
    }
    if (st === VR_RELEASING) return this.enqueue(i, tier); // load again once its old textures are gone
    // A starved request of the same or higher priority holds the room it is gathering: nobody jumps it (rule 4).
    const b = this.blockedBy, jumps = b >= 0 && b !== i && this.priority[b] >= this.priority[i];
    if (!jumps && this.admit(i, tier, this.policy[i] === ON_FULL_DEGRADE)) {
      this.clearWaiting(i);
      return this.state[i] === VR_RESIDENT ? VRQ_RESIDENT : VRQ_LOADING;
    }
    if (this.policy[i] === ON_FULL_REFUSE) { this.counters[VC_BUSY]++; return VRQ_BUSY; }
    return this.enqueue(i, tier);
  }

  /**
   * Marks `i` wanted at tier 0 without trying now: `frame()` serves it. Allocation-free; for a per-frame path that finds
   * a resource missing (a cast of a skill that is not resident). Ignored for 'refuse' resources.
   */
  want(i: number): void {
    const st = this.state[i];
    if (this.waiting[i] === 0 && this.policy[i] !== ON_FULL_REFUSE && (st === VR_UNLOADED || st === VR_RELEASING)) {
      this.waiting[i] = 1; this.wantTier[i] = 0; this.waitSince[i] = this.ledger[VL_FRAME]; this.waitSeq[i] = ++this.seq;
      this.waitingCount++; this.freed = 1;
    }
  }
  /** Stops waiting for `i`. */
  cancel(i: number): void { this.clearWaiting(i); }

  pin(i: number): void { this.pins[i]++; this.lastUse[i] = this.ledger[VL_FRAME]; }
  unpin(i: number): void { if (this.pins[i] > 0 && --this.pins[i] === 0) this.lastUse[i] = this.ledger[VL_FRAME]; }
  /** Stamps `i` as used this frame (LRU) without pinning it. */
  use(i: number): void { this.lastUse[i] = this.ledger[VL_FRAME]; }

  /** Evicts `i` now (two-phase: detach now, destroy after `releaseFrames`). Refused (false) while it loads or is pinned. */
  evict(i: number): boolean {
    const st = this.state[i];
    if (st === VR_LOADING) return false;
    if (st !== VR_RESIDENT) return true;
    if (this.pins[i] > 0) return false;
    this.unloadAt(i);
    return true;
  }

  /**
   * Counts pages decoded outside the manager (another player's pack, UI atlases) before they decode. True: counted,
   * decode them now. False: nothing is counted yet (room is releasing or held); try again on a later frame.
   */
  reserve(name: string, bytes: number): boolean {
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw new VramError('VRM-105', 'reserve: bytes must be a non-negative integer');
    if (this.external.has(name)) throw new VramError('VRM-105', `reservation ${name} already exists`);
    if (!(bytes < this.budgetBytes)) throw new VramError('VRM-105', `reservation ${name} of ${bytes} B can never fit below ${this.budgetBytes} B`);
    if (this.makeRoom(bytes, -1, 255) !== FIT) return false;
    this.external.set(name, bytes); this.ledger[VL_EXTERNAL] += bytes; this.note();
    return true;
  }
  /**
   * Ends a reservation once its pages are destroyed. Its bytes stay counted `releaseFrames` more frames (GPU frames in
   * flight), like an evicted resource's.
   */
  unreserve(name: string): void {
    const b = this.external.get(name);
    if (b === undefined) return;
    this.external.delete(name);
    if (this.releaseFrames === 0 || this.extCount === this.extBytes.length) { this.ledger[VL_EXTERNAL] -= b; this.freed = 1; return; }
    this.extBytes[this.extCount] = b; this.extAt[this.extCount] = this.ledger[VL_FRAME] + this.releaseFrames; this.extCount++;
    this.ledger[VL_RELEASING] += b;
  }
  get reservations(): number { return this.external.size; }

  /**
   * Once per presented frame, after the renderer submitted it (FrameLoop's afterRender phase): advances the frame clock,
   * destroys resources whose release delay ran out, stamps pinned resources as used, and serves the queue when room
   * may have opened. Allocation-free unless a load starts or a destroy runs.
   */
  frame(): void {
    /* zero-gc:begin VramManager.frame */
    const n = this.names.length, st = this.state, pins = this.pins, use = this.lastUse, L = this.ledger, tick = ++L[VL_FRAME];
    // A resource last used at frame u may be evicted from frame u + minIdleFrames on; with 0, from the next frame (its
    // last use may have been stamped after the previous frame() ran).
    const idleAt = this.minIdleFrames > 0 ? this.minIdleFrames : 1;
    for (let i = 0; i < n; i++) {
      const s = st[i];
      if (s === VR_RELEASING) { if (tick >= this.releaseAt[i]) this.destroyAt(i); continue; }
      if (s === VR_RESIDENT) {
        if (pins[i] > 0) use[i] = tick;
        else if (use[i] === tick - idleAt) this.freed = 1; // idle long enough from now on: room may open
      } else if (this.waiting[i] === 1) {
        this.counters[VC_WAIT_FRAMES]++;
        const w = tick - this.waitSince[i];
        if (w === this.degradeAfter[i] || w === this.starveFrames) this.freed = 1; // a lower tier, or the queue, opens
      }
    }
    if (this.extCount > 0) {
      let k = 0;
      for (let e = 0; e < this.extCount; e++) {
        if (tick >= this.extAt[e]) { L[VL_EXTERNAL] -= this.extBytes[e]; L[VL_RELEASING] -= this.extBytes[e]; this.freed = 1; }
        else { this.extBytes[k] = this.extBytes[e]; this.extAt[k] = this.extAt[e]; k++; }
      }
      this.extCount = k;
    }
    if (this.waitingCount > 0 && this.freed === 1) { this.freed = 0; this.serve(); } else this.freed = 0;
    /* zero-gc:end */
  }

  /** Detaches and destroys everything now (scene exit). Pending loads are destroyed when they finish. */
  destroy(): void {
    for (let i = 0; i < this.names.length; i++) {
      this.clearWaiting(i);
      if (this.state[i] === VR_RESIDENT) { this.pins[i] = 0; this.unloadAt(i); }
      if (this.state[i] === VR_RELEASING) this.destroyAt(i);
    }
    for (let e = 0; e < this.extCount; e++) { this.ledger[VL_EXTERNAL] -= this.extBytes[e]; this.ledger[VL_RELEASING] -= this.extBytes[e]; }
    this.extCount = 0;
    this.destroyed = true;
  }

  // ---------- internals ----------

  /** Queue order: higher priority first, then earlier arrival. Serves until the queue is empty or blocked (rule 4). */
  private serve(): void {
    const n = this.names.length, tried = this.tried, tick = this.ledger[VL_FRAME];
    for (let i = 0; i < n; i++) tried[i] = 0;
    this.blockedBy = -1;
    for (;;) {
      let pick = -1;
      for (let i = 0; i < n; i++) {
        if (this.waiting[i] === 0 || tried[i] === 1) continue;
        if (pick < 0 || this.priority[i] > this.priority[pick] || (this.priority[i] === this.priority[pick] && this.waitSeq[i] < this.waitSeq[pick])) pick = i;
      }
      if (pick < 0) return;
      tried[pick] = 1;
      if (this.state[pick] === VR_RELEASING) { if (tick - this.waitSince[pick] >= this.starveFrames) { this.blockedBy = pick; return; } continue; }
      const t = this.wantTier[pick], pol = this.policy[pick], w = tick - this.waitSince[pick];
      const lower = pol === ON_FULL_DEGRADE || (pol === ON_FULL_QUEUE && this.degradeAfter[pick] >= 0 && w >= this.degradeAfter[pick]);
      if (this.admit(pick, t, lower)) { this.clearWaiting(pick); continue; }
      if (w >= this.starveFrames) { this.blockedBy = pick; return; } // starved: hold the room for it, admit nothing behind it
    }
  }

  /** Starts the load of the best tier from `tier` (down to the last when `lower`) that fits now. */
  private admit(i: number, tier: number, lower: boolean): boolean {
    const last = lower ? this.tierCount[i] - 1 : tier, pr = this.priority[i];
    for (let k = tier; k <= last; k++) {
      const r = this.makeRoom(this.tierBytes[i * MAX_TIERS + k], i, pr);
      if (r === FIT) { if (k > tier) this.counters[VC_DEGRADED]++; this.startLoad(i, k); return true; }
      if (r === SOON) return false; // this tier fits once the releasing bytes are gone: wait for it rather than degrade
    }
    return false;
  }

  private enqueue(i: number, tier: number): number {
    if (this.waiting[i] === 0) {
      this.waiting[i] = 1; this.waitSince[i] = this.ledger[VL_FRAME]; this.waitSeq[i] = ++this.seq; this.waitingCount++;
    }
    this.wantTier[i] = tier;
    return VRQ_WAITING;
  }

  /**
   * Evicts idle resources (unpinned, unused for minIdleFrames, priority not above `pr`), lowest priority then least
   * recently used first, until `need` more bytes fit strictly below the budget. FIT: fits now. SOON: fits once the
   * releasing bytes are destroyed. NO: cannot make room now.
   */
  private makeRoom(need: number, except: number, pr: number): number {
    const L = this.ledger, budget = this.budgetBytes;
    for (;;) {
      const committed = L[VL_COMMITTED] + L[VL_EXTERNAL];
      if (committed + need < budget) return FIT;
      if (committed - L[VL_RELEASING] + need < budget) return SOON;
      const idleBefore = L[VL_FRAME] - this.minIdleFrames;
      let pick = -1;
      for (let i = 0; i < this.names.length; i++) {
        if (i === except || this.state[i] !== VR_RESIDENT || this.pins[i] > 0 || this.lastUse[i] > idleBefore || this.priority[i] > pr) continue;
        if (pick < 0 || this.priority[i] < this.priority[pick] || (this.priority[i] === this.priority[pick] && this.lastUse[i] < this.lastUse[pick])) pick = i;
      }
      if (pick < 0) return NO;
      this.unloadAt(pick);
    }
  }

  private startLoad(i: number, k: number): void {
    const b = this.tierBytes[i * MAX_TIERS + k];
    this.state[i] = VR_LOADING; this.tier[i] = k; this.bytes[i] = b;
    this.ledger[VL_COMMITTED] += b; this.counters[VC_LOADS]++; this.note();
    this.lastUse[i] = this.ledger[VL_FRAME];
    const g = ++this.gen[i], spec = this.specs[i];
    let p: PromiseLike<unknown> | void;
    try { p = spec.load(k, i); } catch (e) { this.loadFailed(i, g, e); return; }
    if (p && typeof (p as PromiseLike<unknown>).then === 'function') (p as PromiseLike<unknown>).then(() => this.loaded(i, g), e => this.loadFailed(i, g, e));
    else this.loaded(i, g);
  }

  private loaded(i: number, g: number): void {
    if (this.gen[i] !== g || this.state[i] !== VR_LOADING) return;
    if (this.destroyed) { this.state[i] = VR_UNLOADED; this.ledger[VL_COMMITTED] -= this.bytes[i]; this.bytes[i] = 0; this.specs[i].destroy(this.tier[i], i); return; }
    this.state[i] = VR_RESIDENT; this.lastUse[i] = this.ledger[VL_FRAME];
    this.specs[i].onReady?.(this.tier[i], i);
  }

  private loadFailed(i: number, g: number, e: unknown): void {
    if (this.gen[i] === g && this.state[i] === VR_LOADING) {
      this.state[i] = VR_UNLOADED; this.ledger[VL_COMMITTED] -= this.bytes[i]; this.bytes[i] = 0; this.freed = 1;
      this.counters[VC_FAILED]++;
    }
    this.specs[i].onError?.(e, i);
  }

  /** Phase 1 of a release: the owner detaches now; the textures are destroyed `releaseFrames` frames later. */
  private unloadAt(i: number): void {
    this.state[i] = VR_RELEASING; this.counters[VC_EVICTIONS]++;
    this.releaseAt[i] = this.ledger[VL_FRAME] + this.releaseFrames;
    this.ledger[VL_RELEASING] += this.bytes[i];
    this.specs[i].detach?.(this.tier[i], i);
    if (this.releaseFrames === 0 && this.state[i] === VR_RELEASING) this.destroyAt(i);
  }

  /** Phase 2: destroy the GPU textures and free the bytes. */
  private destroyAt(i: number): void {
    const b = this.bytes[i];
    this.state[i] = VR_UNLOADED; this.bytes[i] = 0;
    this.ledger[VL_COMMITTED] -= b; this.ledger[VL_RELEASING] -= b; this.freed = 1; this.counters[VC_DESTROYED]++;
    this.specs[i].destroy(this.tier[i], i);
  }

  private clearWaiting(i: number): void {
    if (this.waiting[i] === 1) { this.waiting[i] = 0; this.waitingCount--; }
    if (this.blockedBy === i) { this.blockedBy = -1; this.freed = 1; }
  }

  private note(): void {
    const c = this.ledger[VL_COMMITTED] + this.ledger[VL_EXTERNAL];
    if (!(c < this.budgetBytes)) throw new VramError('VRM-199', `committed ${c} B, not below ${this.budgetBytes} B (bug)`);
    if (c > this.ledger[VL_PEAK]) this.ledger[VL_PEAK] = c;
  }
}

function nonNegative(v: number, name: string): number {
  if (!Number.isSafeInteger(v) || v < 0) throw new VramError('VRM-100', `${name} must be a non-negative integer`);
  return v;
}
