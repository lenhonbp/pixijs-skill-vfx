// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// The engine core's own per-frame path, with no skill on top: a FrameLoop runs a TimelinePool (plays start and end every
// frame: `casts` × 8 of them, staggered), an IntQueue of events and a FixedPool of records in its update phase, and a
// VramManager in its after-render phase. The manager holds 12 resources: 8 resident (the ones with live plays are
// pinned, pins set every frame from the play counts as a residency does, the others are touched with `use`), 1 wanted
// that cannot fit while they are pinned (22 MB next to 24 MB: it waits, then starves and holds the queue), and 3 never asked for. Steady state:
// no load, eviction or destroy happens in the window, so it measures the per-frame core path itself.
import { FixedPool, FrameLoop, IntQueue, PHASE_AFTER_RENDER, PHASE_UPDATE, TimelinePool, VR_RESIDENT, VramManager } from '../../src/core/index';
import type { GateScenario } from './types';

const RESIDENT = 8, WANTED = 8, TOTAL = 12;
let loop: FrameLoop | null = null, vram: VramManager | null = null;

const scenario: GateScenario = {
  name: 'engine-core',
  files: ['runtime/src/core/frame.ts', 'runtime/src/core/pools.ts', 'runtime/src/core/vram-manager.ts'],
  async setup(_host, casts) {
    const plays = casts * 8;
    const tl = new TimelinePool(plays + 8), events = new IntQueue(64);
    const records = new FixedPool(16, slot => ({ slot, value: 0 }));
    const owner = new Int32Array(plays + 8); // play slot → resource index
    const live = new Int32Array(TOTAL);
    const m = vram = new VramManager({ budgetBytes: 45_000_000, minIdleFrames: 1_000_000, starveFrames: 60 });
    for (let k = 0; k < TOTAL; k++) m.register({ name: 'res' + k, tiers: [k === WANTED ? 22_000_000 : 3_000_000], load() {}, destroy() {} });
    for (let k = 0; k < RESIDENT; k++) if (m.request(k) !== 0) throw Error('setup: resource did not load');
    const l = loop = new FrameLoop();
    let n = 0;
    l.add(PHASE_UPDATE, () => {
      // Plays end and restart: ended ones are released, then new ones begin, staggered by their slot.
      tl.releaseEnded();
      while (tl.liveCount < plays) {
        const s = tl.begin(300 + (n & 63) * 4), r = n % RESIDENT;
        if (s < 0) break;
        owner[s] = r; live[r]++; n++;
        if (!events.push(s)) events.clear();
      }
      tl.dt[0] = l.clock[0];
      tl.advance();
      for (let e = 0; e < tl.endedCount; e++) live[owner[tl.ended[e]]]--;
      while (events.size > 4) {
        const s = events.shift(), rec = records.acquire();
        if (rec >= 0) { records.items[rec].value = s; records.release(rec); }
      }
    });
    l.add(PHASE_AFTER_RENDER, () => {
      const pins = m.pins;
      for (let k = 0; k < RESIDENT; k++) { pins[k] = live[k] > 0 ? 1 : 0; if (pins[k] === 0) m.use(k); }
      m.want(WANTED);
      m.frame();
    });
    for (let k = 0; k < RESIDENT; k++) if (m.state[k] !== VR_RESIDENT) throw Error('setup: not resident');
    l.clock[0] = 1000 / 60;
    return { durationMs: 552 };
  },
  step(frames) {
    const l = loop!, m = vram!;
    for (let f = 0; f < frames; f++) { l.clock[0] = 1000 / 60; l.runFrame(); l.runAfterRender(); }
    if (m.state[WANTED] === VR_RESIDENT || m.counters[1] !== 0) throw Error('steady state broken: a load or an eviction happened');
  },
  teardown() { vram?.destroy(); loop?.stop(); vram = null; loop = null; },
  stats() {
    const m = vram!;
    return { vramCommittedBytes: m.committedBytes, vramPeakBytes: m.peakBytes, vramLoads: m.counters[0], vramEvictions: m.counters[1], vramWaiting: m.waitingRequests, vramLevel: m.level, vramCriticalFrames: m.counters[9] };
  },
};
export default scenario;
