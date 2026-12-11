// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// VramManager under churn, for the zero-GC gate and the telemetry runner: the eviction, queue, priority-pick, degrade,
// load-shedding and deferred-load paths running every frame, not only the steady state `engine-core` measures.
// Five skill packs of 20-25 MB (two with a quarter-size tier), one 2 MB priority-200 page, a 45,000,000 B ceiling: a
// player spams them in combos (a focus skill and an alternate, switching every 30-120 frames, 0-3 cast attempts a frame,
// `casts` scales the attempts). A cast of a resident pack pins it for 10-50 frames; a cast of one that is not resident
// asks for it (`request` or the cast path's `want`). Loads are deferred (rule 8): the "decoder" reports completion 1-4
// frames later through `finishLoad`, so no promise exists. Every frame `verify()` checks the ledger. The driver keeps its
// state in typed arrays and an integer xorshift, so what the gate attributes to runtime/src/core/vram-manager.ts is the
// manager's own work. Load-time costs of a real game (decoding images, promises) are not in this scenario by design.
import { VRV_OK, VR_RESIDENT, VramManager } from '../../src/core/index';
import type { GateScenario } from './types';

const PACKS = [20_000_000, 22_000_000, 23_500_000, 25_000_000, 21_000_000], N = PACKS.length, UI = N;
let m: VramManager | null = null, attempts = 1;
const S = new Int32Array(8); // [0] rng, [1] frame, [2] focus, [3] alternate, [4] switch at
const due = new Int32Array(N + 1), gen = new Int32Array(N + 1), liveUntil = new Int32Array(N + 1);

function rnd(n: number): number {
  let x = S[0];
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  S[0] = x;
  return (x & 0x7fffffff) % n;
}

const scenario: GateScenario = {
  name: 'vram-stress',
  files: ['runtime/src/core/vram-manager.ts'],
  async setup(_host, casts) {
    const v = m = new VramManager({ budgetBytes: 45_000_000, releaseFrames: 3, minIdleFrames: 8, criticalAfterFrames: 15, starveFrames: 60 });
    for (let k = 0; k <= N; k++) {
      const tiers = k === UI ? [2_000_000] : k % 2 === 1 ? [PACKS[k], PACKS[k] >> 2] : [PACKS[k]];
      v.register({
        name: k === UI ? 'ui' : 'skill' + k, tiers, priority: k === UI ? 200 : 128, deferred: true,
        load(_t, i) { due[i] = S[1] + 1 + rnd(4); gen[i] = v.generation(i); },
        destroy() {},
      });
    }
    S[0] = 0x2545f491; S[1] = 0; S[2] = 0; S[3] = 1; S[4] = 0;
    due.fill(-1); liveUntil.fill(0);
    attempts = casts < 3 ? 2 : casts < 8 ? 4 : 6;
    v.request(UI); liveUntil[UI] = 0x3fffffff; // the HUD page stays pinned
    return { durationMs: 2000 };
  },
  step(frames) {
    const v = m!, pins = v.pins, st = v.state;
    for (let f = 0; f < frames; f++) {
      const frame = ++S[1];
      if (frame >= S[4]) { S[2] = rnd(N); S[3] = rnd(N); S[4] = frame + 30 + rnd(90); }
      const n = rnd(attempts);
      for (let k = 0; k < n; k++) {
        const r = rnd(100), i = r < 55 ? S[2] : r < 80 ? S[3] : rnd(N);
        if (rnd(100) >= 30) continue;
        if (st[i] === VR_RESIDENT) { const end = frame + 10 + rnd(40); if (end > liveUntil[i]) liveUntil[i] = end; v.use(i); }
        else if (rnd(2) === 0) v.request(i, 0);
        else v.want(i);
      }
      for (let i = 0; i <= N; i++) {
        if (due[i] === frame) { due[i] = -1; v.finishLoad(i, gen[i]); }
        pins[i] = liveUntil[i] > frame && st[i] === VR_RESIDENT ? 1 : 0;
      }
      v.frame();
      if (v.verify() !== VRV_OK) throw Error('vram-stress: ledger inconsistent');
    }
  },
  teardown() { m?.destroy(); m = null; },
  stats() {
    const v = m!, c = v.counters;
    return {
      vramCommittedBytes: v.committedBytes, vramPeakBytes: v.peakBytes, vramLoads: c[0], vramEvictions: c[1], vramDegraded: c[3],
      vramBusy: c[4], vramShed: c[8], vramCriticalFrames: c[9], vramDestroyed: c[6], vramWaiting: v.waitingRequests, frames: S[1],
    };
  },
};
export default scenario;
