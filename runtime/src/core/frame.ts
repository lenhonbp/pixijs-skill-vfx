// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Engine core: the frame. FramePasses (moved from runtime/src/zero-gc.ts) and FrameLoop, the engine's one per-frame entry.

/**
 * Runs a skill's per-frame passes from one call site. With several distinct targets that site is megamorphic, so V8's
 * TurboFan compiles each pass as its own function with its own inlining budget instead of inlining the small ones into
 * the caller, where Pixi setters that no longer fit would stay calls and box their arguments (measured in van-kiem.ts).
 * Build the list once at construction. Each pass reads its inputs from typed arrays, not arguments.
 * This is a V8 heuristic: JavaScriptCore (Safari) inlines differently, so the gate on the A15 is still the device run.
 */
export class FramePasses {
  private readonly list: (() => void)[] = [];
  add(pass: () => void): this { this.list.push(pass); return this; }
  run(): void { const list = this.list; for (let i = 0; i < list.length; i++) list[i](); }
  get size(): number { return this.list.length; }
}


/** FrameLoop phases, in the order they run each frame. */
export const PHASE_UPDATE = 0, PHASE_FLUSH = 1, PHASE_AFTER_RENDER = 2;
/** `FrameLoop.clock` columns. */
export const CLOCK_DT_MS = 0, CLOCK_TIME_MS = 1;

/**
 * The engine's per-frame entry: one call site per phase, the frame's elapsed time in a typed array (never a parameter),
 * and an integer frame counter every module shares (the VRAM manager's eviction delay counts these frames).
 *
 * - `update` passes advance clocks and write tables (skills, hosts);
 * - `flush` passes write tables into Pixi (`SpriteTable.flush`, mesh buffers);
 * - `afterRender` passes run once the renderer submitted the frame (`VramManager.frame`, telemetry).
 *
 * With Pixi's ticker: `loop.attach(app.ticker)` runs `runFrame` at UPDATE_PRIORITY.NORMAL and `runAfterRender` at
 * UTILITY (after Pixi's render at LOW). Or call `runFrame()` / render / `runAfterRender()` yourself. Writing `clock[0]`
 * and calling with no argument keeps the elapsed time out of a call, where V8 would box it when the call is not inlined.
 */
export class FrameLoop {
  /** [CLOCK_DT_MS] elapsed ms this frame (written before `runFrame`), [CLOCK_TIME_MS] total ms. */
  readonly clock = new Float64Array(2);
  /** [0] frames run. An Int32Array so it is never a heap number. */
  readonly frame = new Int32Array(1);
  /** Elapsed ms above this is clamped (a tab coming back from the background); default 100 ms. */
  maxDtMs = 100;
  readonly update = new FramePasses();
  readonly flush = new FramePasses();
  readonly afterRender = new FramePasses();
  private detach: (() => void) | null = null;

  /** Adds a pass to a phase (setup time). */
  add(phase: number, pass: () => void): this {
    (phase === PHASE_UPDATE ? this.update : phase === PHASE_FLUSH ? this.flush : this.afterRender).add(pass);
    return this;
  }
  /** Update and flush, reading `clock[CLOCK_DT_MS]`. */
  runFrame(): void {
    /* zero-gc:begin FrameLoop.runFrame */
    const c = this.clock;
    if (!(c[0] >= 0)) c[0] = 0; else if (c[0] > this.maxDtMs) c[0] = this.maxDtMs;
    c[1] += c[0];
    this.frame[0]++;
    this.update.run();
    this.flush.run();
    /* zero-gc:end */
  }
  runAfterRender(): void { this.afterRender.run(); }
  /**
   * Hooks the loop to a Pixi ticker (v7 or v8). The callback ignores its argument (Pixi 7 passes a double, Pixi 8 the
   * ticker) and copies `ticker.deltaMS` into `clock[0]`, then runs the frame.
   */
  attach(ticker: { add(fn: (...a: any[]) => void, ctx?: unknown, priority?: number): unknown; remove(fn: (...a: any[]) => void, ctx?: unknown): unknown; deltaMS: number }): void {
    if (this.detach) throw Error('FrameLoop is already attached');
    const c = this.clock;
    const before = () => { c[0] = ticker.deltaMS; this.runFrame(); };
    const after = () => { this.runAfterRender(); };
    ticker.add(before, null, 0); ticker.add(after, null, -50); // NORMAL; UTILITY runs after Pixi's render (LOW, -25)
    this.detach = () => { ticker.remove(before, null); ticker.remove(after, null); };
  }
  stop(): void { this.detach?.(); this.detach = null; }
}
