// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Contract between a skill's allocation scenario and the zero-GC gate (runtime/test/zero-gc-gate.mjs).
import type { Container, Texture } from 'pixi.js';

/** What the gate gives a scenario. The same scenario runs in Node V8 (fast gate) and headless Chromium (browser gate). */
export interface GateHost {
  /** Reads a repository file (path from the repository root) as JSON. */
  readJson(path: string): Promise<any>;
  /** A texture for an atlas page (path from the repository root). Node: a GPU-less source of the page's size. */
  page(path: string): Promise<Texture>;
  /** Root container the scenario draws into (rendered every frame in the browser host). */
  stage: Container;
  /** A stand-in for Pixi's ColorMatrixFilter (Node has no GL): has `matrix`, `enabled`, `alpha`. */
  ColorMatrixFilter: new () => any;
}

/** One skill's steady-state workload: the gate measures what `files` allocate while `step` runs. */
export interface GateScenario {
  name: string;
  /** Repository paths of the skill's runtime sources whose allocations count against the 0.5 B/frame budget.
   * The gate always adds runtime/src/zero-gc.ts and the engine core modules in the bundle (runtime/src/core/*.ts). */
  files: string[];
  /** Builds `casts` concurrent plays. Called again (after `teardown`) for each cast count. Allocation here is not gated. */
  setup(host: GateHost, casts: number, flags: Record<string, boolean>): Promise<{ durationMs: number }>;
  /** Advances `frames` display frames at 60 FPS. Steady state: casts that end restart in place. Must allocate nothing itself. */
  step(frames: number): void;
  teardown(): void;
  /**
   * Optional numbers the telemetry runner (runtime/test/telemetry.mjs) adds to its row after the window, e.g. the VRAM
   * ledger: `vramCommittedBytes`, `vramPeakBytes` (checked against 45,000,000 B with --gate), loads, evictions. Not per frame.
   */
  stats?(): Record<string, number>;
}
