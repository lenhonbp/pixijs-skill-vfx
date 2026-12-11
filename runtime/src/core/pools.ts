// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Engine core: fixed-capacity, allocation-free pools for per-frame code (moved from runtime/src/zero-gc.ts and extended).
// Every block has its capacity fixed at construction, takes doubles through typed arrays, and returns only small integers,
// so no double crosses a call that V8 may not inline (docs/zero-gc-pixi-helper.md, rules Z1-Z9).

/**
 * Fixed-capacity ring of `stride` doubles per sample (trail histories, motion samples). Write the new sample into `input`
 * and call `commit()`: no double crosses a call and nothing is shifted (O(1), no copyWithin). Read sample `i` (0 = newest)
 * through `offset(i)`, which returns an integer index into `data`: `ring.data[ring.offset(i) + column]`.
 */
export class TypedRing {
  readonly data: Float64Array;
  /** The sample `commit()` stores. */
  readonly input: Float64Array;
  readonly capacity: number;
  readonly stride: number;
  /** Samples held, at most `capacity`. */
  count = 0;
  private head = -1;
  constructor(capacity: number, stride: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isSafeInteger(stride) || stride < 1) throw RangeError('TypedRing capacity and stride must be positive integers');
    this.capacity = capacity; this.stride = stride;
    this.data = new Float64Array(capacity * stride); this.input = new Float64Array(stride);
  }
  commit(): void {
    /* zero-gc:begin TypedRing.commit */
    const h = this.head = this.head + 1 === this.capacity ? 0 : this.head + 1, d = this.data, s = this.stride, src = this.input, at = h * s;
    for (let c = 0; c < s; c++) d[at + c] = src[c];
    if (this.count < this.capacity) this.count++;
    /* zero-gc:end */
  }
  /** Index into `data` of sample `i`, newest first; `i` must be below `count`. */
  offset(i: number): number {
    let k = this.head - i;
    if (k < 0) k += this.capacity;
    return k * this.stride;
  }
  /** Keeps the newest `n` samples (expiry): no data moves. */
  truncate(n: number): void { if (n < this.count) this.count = n < 0 ? 0 : n; }
  clear(): void { this.count = 0; this.head = -1; }
}

/**
 * Integer handles over a fixed set of preallocated slots: `acquire()` returns a free slot index or -1 when all are in
 * use (the caller decides: skip, steal, or size the pool larger at construction). No object is made or released.
 */
export class IndexPool {
  readonly capacity: number;
  private readonly free: Int32Array;
  private readonly used: Uint8Array;
  private n: number;
  constructor(capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 0) throw RangeError('IndexPool capacity must be a non-negative integer');
    this.capacity = capacity; this.free = new Int32Array(capacity); this.used = new Uint8Array(capacity);
    for (let i = 0; i < capacity; i++) this.free[i] = capacity - 1 - i;
    this.n = capacity;
  }
  get available(): number { return this.n; }
  acquire(): number {
    if (this.n === 0) return -1;
    const slot = this.free[--this.n]; this.used[slot] = 1; return slot;
  }
  release(slot: number): void {
    if (slot < 0 || slot >= this.capacity || !this.used[slot]) throw RangeError(`IndexPool slot ${slot} is not in use`);
    this.used[slot] = 0; this.free[this.n++] = slot;
  }
  /**
   * Releases `slots[0 .. count)` in one call. For a per-frame pass: call it every frame, also with `count` 0, so V8
   * compiles the release with the frame. A `release(slot)` call that only runs when a play ends is too rare for TurboFan
   * to inline into the frame, so it stays a separate function that reaches its own optimizing compile late, mid-session
   * (seen in the gate as ~3.4 KB once, inside the measured window, in the skill factory's clock).
   */
  releaseSlots(slots: Int32Array, count: number): void {
    /* zero-gc:begin IndexPool.releaseSlots */
    const used = this.used, free = this.free, cap = this.capacity;
    for (let i = 0; i < count; i++) {
      const slot = slots[i];
      if (slot < 0 || slot >= cap || used[slot] !== 1) throw RangeError('IndexPool.releaseSlots: a slot is not in use');
      used[slot] = 0; free[this.n++] = slot;
    }
    /* zero-gc:end */
  }
  inUse(slot: number): boolean { return this.used[slot] === 1; }
  reset(): void { for (let i = 0; i < this.capacity; i++) { this.free[i] = this.capacity - 1 - i; this.used[i] = 0; } this.n = this.capacity; }
}

/** TimelinePool slot states. */
export const SLOT_FREE = 0, SLOT_LIVE = 1, SLOT_ENDED = 2;

/**
 * Cast clocks for many concurrent plays of one skill, as parallel typed arrays (struct of arrays). A play is an integer slot:
 * `spawn()` reads its duration and speed from `input` and returns the slot (or -1 when full); `advance()` adds `dt[0]`
 * times each live slot's speed and marks slots whose time reached their duration as ended. The live slots are
 * `live[0 .. liveCount)`; the ones that ended during the last `advance()` are `ended[0 .. endedCount)`, still live until
 * `release(slot)` (draw their last frame, then release). Iterate with integer loops: there is no iterator or callback.
 */
export class TimelinePool {
  readonly capacity: number;
  /** Cast time in ms per slot. */
  readonly time: Float64Array;
  readonly duration: Float64Array;
  readonly speed: Float64Array;
  readonly state: Uint8Array;
  /** `spawn()` input: duration ms, speed. */
  readonly input = new Float64Array(2);
  /** `advance()` input: elapsed ms. */
  readonly dt = new Float64Array(1);
  readonly live: Int32Array;
  liveCount = 0;
  readonly ended: Int32Array;
  endedCount = 0;
  private readonly pool: IndexPool;
  /** Position of each slot in `live`, for O(1) removal. */
  private readonly at: Int32Array;
  constructor(capacity: number) {
    this.capacity = capacity; this.pool = new IndexPool(capacity);
    this.time = new Float64Array(capacity); this.duration = new Float64Array(capacity); this.speed = new Float64Array(capacity);
    this.state = new Uint8Array(capacity); this.live = new Int32Array(capacity); this.ended = new Int32Array(capacity); this.at = new Int32Array(capacity);
  }
  spawn(): number {
    const d = this.input[0], sp = this.input[1];
    if (!(d > 0) || !(sp > 0)) throw RangeError('TimelinePool.spawn needs a positive duration and speed in input');
    // Reads two doubles: from a rarely called (interpreted) path, prefer begin(), which reads none.
    const slot = this.pool.acquire();
    if (slot < 0) return -1;
    this.time[slot] = 0; this.duration[slot] = d; this.speed[slot] = sp; this.state[slot] = SLOT_LIVE;
    this.at[slot] = this.liveCount; this.live[this.liveCount++] = slot;
    return slot;
  }
  /**
   * Starts a play like `spawn()` with speed 1 and the given duration, but reads no double: for a rarely called path
   * (a cast), which runs in the interpreter. There, every double read out of a Float64Array (`spawn()` reads two from
   * `input`) is a new heap number once the load's inline cache is generic: measured as 48 B per cast in the skill factory
   * with V8's background compiler on (gate `--chromium-like`). `duration` must be an integer that fits a small integer
   * (|d| < 2^30); set the real duration from optimized code before the next `advance()` if it is not known yet.
   */
  begin(duration: number): number {
    const slot = this.pool.acquire();
    if (slot < 0) return -1;
    this.time[slot] = 0; this.duration[slot] = duration; this.speed[slot] = 1; this.state[slot] = SLOT_LIVE;
    this.at[slot] = this.liveCount; this.live[this.liveCount++] = slot;
    return slot;
  }
  advance(): void {
    /* zero-gc:begin TimelinePool.advance */
    const dt = this.dt[0], t = this.time, d = this.duration, sp = this.speed, st = this.state, live = this.live;
    this.endedCount = 0;
    for (let k = 0; k < this.liveCount; k++) {
      const s = live[k];
      if (st[s] !== SLOT_LIVE) continue;
      const next = t[s] + dt * sp[s];
      if (next >= d[s]) { t[s] = d[s]; st[s] = SLOT_ENDED; this.ended[this.endedCount++] = s; } else t[s] = next;
    }
    /* zero-gc:end */
  }
  release(slot: number): void {
    if (this.state[slot] === SLOT_FREE) throw RangeError(`TimelinePool slot ${slot} is not live`);
    const k = this.at[slot], last = this.live[--this.liveCount];
    this.live[k] = last; this.at[last] = k; this.state[slot] = SLOT_FREE;
    this.pool.release(slot);
  }
  /**
   * Releases every slot that ended on the last `advance()` (`ended[0 .. endedCount)`) and clears that list. Call it once
   * per frame before `advance()`, every frame, also when nothing ended: the release then compiles with the frame instead
   * of tiering up on its own later (see `IndexPool.releaseSlots`). Equivalent to `release(ended[e])` for each entry.
   */
  releaseEnded(): void {
    /* zero-gc:begin TimelinePool.releaseEnded */
    const ended = this.ended, st = this.state, at = this.at, live = this.live, n = this.endedCount;
    let kept = 0;
    for (let e = 0; e < n; e++) {
      const slot = ended[e];
      if (st[slot] === SLOT_FREE) continue; // released by hand since the advance
      const k = at[slot], last = live[--this.liveCount];
      live[k] = last; at[last] = k; st[slot] = SLOT_FREE;
      ended[kept++] = slot;
    }
    this.pool.releaseSlots(ended, kept);
    this.endedCount = 0;
    /* zero-gc:end */
  }
}


/**
 * Fixed-capacity FIFO of integers (event queues, request lists). `push` returns false when full instead of growing.
 * Integers only: a value that does not fit an Int32 is truncated, as in any Int32Array.
 */
export class IntQueue {
  readonly capacity: number;
  readonly data: Int32Array;
  private head = 0;
  private n = 0;
  constructor(capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw RangeError('IntQueue capacity must be a positive integer');
    this.capacity = capacity; this.data = new Int32Array(capacity);
  }
  get size(): number { return this.n; }
  push(v: number): boolean {
    if (this.n === this.capacity) return false;
    let at = this.head + this.n; if (at >= this.capacity) at -= this.capacity;
    this.data[at] = v; this.n++;
    return true;
  }
  /** Removes and returns the oldest value; -1 when empty (push only non-negative values if -1 must mean empty). */
  shift(): number {
    if (this.n === 0) return -1;
    const v = this.data[this.head];
    this.head = this.head + 1 === this.capacity ? 0 : this.head + 1; this.n--;
    return v;
  }
  /** Value `i` from the oldest (0) without removing it. */
  at(i: number): number { let k = this.head + i; if (k >= this.capacity) k -= this.capacity; return this.data[k]; }
  clear(): void { this.head = 0; this.n = 0; }
}

/**
 * A fixed set of objects built once at construction, handed out by integer slot. Unlike a growing pool, `acquire()`
 * never makes an object: it returns -1 when all are in use, and the caller decides (skip, steal, or size it larger).
 * Use it for records that need object fields (Pixi objects, filters); keep numeric state in typed arrays beside it.
 */
export class FixedPool<T> {
  readonly items: readonly T[];
  readonly slots: IndexPool;
  constructor(capacity: number, make: (slot: number) => T) {
    this.slots = new IndexPool(capacity);
    const items: T[] = [];
    for (let i = 0; i < capacity; i++) items.push(make(i));
    this.items = items;
  }
  get capacity(): number { return this.slots.capacity; }
  get available(): number { return this.slots.available; }
  acquire(): number { return this.slots.acquire(); }
  release(slot: number): void { this.slots.release(slot); }
  /** Calls `each` on every item (teardown). Not per frame. */
  drain(each: (item: T, slot: number) => void): void { for (let i = 0; i < this.items.length; i++) each(this.items[i], i); this.slots.reset(); }
}
