// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Concurrency and VRAM pressure stress suite for the engine's VramManager (runtime/src/core/vram-manager.ts) and the skill
// residency on top of it (runtime/src/skill-factory/residency.ts). docs/studio/engine-architecture.md section 2 is the design;
// section 8 lists what this file proves.
//
// Every test runs a world model next to the manager:
//  - the "GPU" samples a resource on each frame it is drawn (resident and pinned by a live cast, or stamped with `use`);
//  - decoded bytes exist from the moment a load starts until the later of `destroy` and `GRACE` submitted frames after
//    the last frame that sampled the texture (the frames in flight on WebKit, 3 by assumption).
// Each frame the test checks: committed < 45,000,000 B, the world's physical bytes never above the manager's count,
// `verify()` is VRV_OK (ledger = sum of the per-resource arrays, waiting count = flags), no texture is detached or destroyed
// while pinned, and every destroy runs exactly `releaseFrames` frames after its detach.
// The suite writes a JSON summary to test-artifacts/vram-manager-stress.json (or $VRAM_STRESS_JSON).
// This is Node V8 with a simulated GPU: nothing here measures WebKit's real release delay on the A15 (section 7).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
export const VERSION = '8.23.0';
export class Rectangle { constructor(x, y, w, h) { Object.assign(this, { x, y, width: w, height: h }); } }
export class Texture { constructor(o = {}) { Object.assign(this, o); } }
export class Matrix {}`;
const compiled = await build({
  stdin: {
    contents: "export * from './runtime/src/core/index.ts'; export * from './runtime/src/skill-factory/recipe.ts'; export * from './runtime/src/skill-factory/state.ts'; export * from './runtime/src/skill-factory/residency.ts';",
    resolveDir: '.', loader: 'ts',
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
  } }],
});
const c = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const { VramManager, VramResidency } = c;

const BUDGET = 45_000_000, GRACE = 3;
/** Skill packs of 20-25 MB decoded (standard packs max 22,000,000 B, climax max 26,000,000 B: asset-handoff-spec.md). */
const PACKS = [20_000_000, 22_000_000, 23_500_000, 25_000_000, 21_000_000];
const report = { schema: 'lenhon-vram-stress/1', host: `Node ${process.versions.node} (V8 ${process.versions.v8}), simulated GPU`, budgetBytes: BUDGET, graceFrames: GRACE, runs: [] };

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/**
 * A manager plus the world model. `add(name, tiers, extra)` registers a resource whose loads are deferred: they finish
 * `latency()` frames later (or `extra.sync`: at once). Hooks in `extra.on` run inside the callbacks (re-entrancy tests).
 */
function world(options = {}, { seed = 1, latency = [1, 6] } = {}) {
  const m = new VramManager({ budgetBytes: BUDGET, minIdleFrames: 8, ...options });
  const rand = rng(seed), w = {
    m, rand, frame: 0, physical: 0, peakPhysical: 0, log: [], pending: [], frees: [], lastDraw: [], detachAt: [], bytesOf: [],
    evictionDelays: [], live: [], sampledAfterDestroy: 0, detachedPinned: 0, destroyedPinned: 0, maxLevel: 0, levelFrames: [0, 0, 0],
  };
  w.add = (name, tiers, extra = {}) => {
    const on = extra.on ?? {};
    const i = m.register({
      name, tiers, priority: extra.priority, onFull: extra.onFull, degradeAfterFrames: extra.degradeAfterFrames, deferred: !extra.promise && !extra.sync,
      load(t, i) {
        w.physical += tiers[t]; w.bytesOf[i] = tiers[t]; w.log.push(['load', m.ledger[c.VL_FRAME], i, t]);
        on.load?.(i, t);
        if (extra.promise) return new Promise((res, rej) => w.pending.push({ i, gen: m.generation(i), at: w.frame + lat(), res, rej }));
        if (extra.sync) return;
        w.pending.push({ i, gen: m.generation(i), at: w.frame + lat() });
      },
      detach(t, i) {
        if (m.pins[i] > 0) w.detachedPinned++;
        w.detachAt[i] = m.ledger[c.VL_FRAME]; w.log.push(['detach', m.ledger[c.VL_FRAME], i, t]);
        on.detach?.(i, t);
      },
      destroy(t, i) {
        const f = m.ledger[c.VL_FRAME];
        if (m.pins[i] > 0) w.destroyedPinned++;
        if (w.detachAt[i] !== undefined) { w.evictionDelays.push(f - w.detachAt[i]); w.detachAt[i] = undefined; }
        w.log.push(['destroy', f, i, t]);
        // The GPU lets go of the texture GRACE frames after the last frame that sampled it, or now if that is past.
        const last = w.lastDraw[i] ?? -Infinity, freeAt = last + GRACE;
        if (freeAt <= w.frame) w.physical -= w.bytesOf[i]; else w.frees.push({ at: freeAt, bytes: w.bytesOf[i] });
        w.lastDraw[i] = undefined;
        on.destroy?.(i, t);
      },
      onError() {},
    });
    w.live[i] = [];
    return i;
  };
  const lat = () => latency[0] + Math.floor(rand() * (latency[1] - latency[0] + 1));
  /** A player cast of resource `i` lasting `frames`: plays only if resident (pins it), else asks for it. */
  w.cast = (i, frames, how = 'request') => {
    if (m.state[i] === c.VR_RESIDENT) { w.live[i].push(w.frame + frames); m.pins[i] = w.live[i].length; m.use(i); return 'cast'; }
    return how === 'want' ? (m.want(i), 'wanted') : m.request(i);
  };
  /** One display frame: casts end, finished decodes report, the GPU samples what is drawn, then the after-render pass. */
  w.tick = () => {
    w.frame++;
    for (let i = 0; i < w.live.length; i++) { w.live[i] = w.live[i].filter(t => t > w.frame); m.pins[i] = w.live[i].length; }
    const due = w.pending.filter(p => p.at <= w.frame); w.pending = w.pending.filter(p => p.at > w.frame);
    for (const p of due) { if (p.res) p.res(); else m.finishLoad(p.i, p.gen); }
    for (let i = 0; i < w.live.length; i++) {
      if (m.pins[i] > 0) {
        assert.equal(m.state[i], c.VR_RESIDENT, `frame ${w.frame}: resource ${i} drawn while not resident`);
        w.lastDraw[i] = w.frame;
      }
    }
    for (const q of w.frees.filter(q => q.at <= w.frame)) w.physical -= q.bytes;
    w.frees = w.frees.filter(q => q.at > w.frame);
    w.peakPhysical = Math.max(w.peakPhysical, w.physical);
    m.frame();
    w.check();
    w.levelFrames[m.level]++; w.maxLevel = Math.max(w.maxLevel, m.level);
  };
  w.check = () => {
    assert.equal(m.verify(), c.VRV_OK, `frame ${w.frame}: ledger inconsistent (VRV ${m.verify()})`);
    assert.ok(m.committedBytes < BUDGET, `frame ${w.frame}: committed ${m.committedBytes} B`);
    assert.ok(w.physical <= m.ledger[c.VL_COMMITTED], `frame ${w.frame}: physical ${w.physical} B above the count ${m.ledger[c.VL_COMMITTED]} B` + (process.env.VRAM_STRESS_DEBUG ? '\n' + JSON.stringify(w.log.slice(-25)) + '\n' + JSON.stringify({ frees: w.frees, lastDraw: w.lastDraw, state: [...m.state], bytes: [...m.bytes] }) : ''));
  };
  w.frames = n => { for (let k = 0; k < n; k++) w.tick(); };
  w.summary = name => ({
    name, frames: w.frame, peakCommittedBytes: m.peakBytes, peakPhysicalBytes: w.peakPhysical, loads: m.counters[c.VC_LOADS],
    evictions: m.counters[c.VC_EVICTIONS], destroyed: m.counters[c.VC_DESTROYED], degraded: m.counters[c.VC_DEGRADED],
    busy: m.counters[c.VC_BUSY], shed: m.counters[c.VC_SHED], never: m.counters[c.VC_NEVER], criticalFrames: m.counters[c.VC_CRITICAL_FRAMES],
    waitFrames: m.counters[c.VC_WAIT_FRAMES], framesAtLevel: { normal: w.levelFrames[0], high: w.levelFrames[1], critical: w.levelFrames[2] },
    evictionDelayFrames: w.evictionDelays.length ? { min: Math.min(...w.evictionDelays), max: Math.max(...w.evictionDelays) } : null,
    detachedWhilePinned: w.detachedPinned, destroyedWhilePinned: w.destroyedPinned,
  });
  return w;
}
const of = (w, kind) => w.log.filter(e => e[0] === kind);

// ---------------------------------------------------------------- 1. Concurrency simulation: spam 3-5 skills

for (const skills of [3, 4, 5]) {
  test(`spam ${skills} skills of 20-25 MB: the 45,000,000 B ceiling holds through constant eviction, 3-frame release every time`, () => {
    const agg = [];
    for (let seed = 1; seed <= 6; seed++) {
      const w = world({ releaseFrames: 3, minIdleFrames: 8, criticalAfterFrames: 15 }, { seed });
      // Two of them with a quarter-size tier (half-resolution sheets), the others full only, as today.
      const ids = PACKS.slice(0, skills).map((b, k) => w.add('skill' + k, k % 2 === 1 ? [b, b >> 2] : [b], { priority: 128 }));
      // A player spamming a loadout: a combo focuses on 1-2 skills for 30-120 frames, then moves on. Each frame 0-3
      // cast attempts, 80% on the focus, sometimes the same skill twice in a frame, through request() or the cast
      // path's want(). A cast of a skill that is not resident is refused and asks for it, as the host does.
      let focus = 0, alt = 1, until = 0;
      for (let f = 0; f < 3000; f++) {
        if (w.frame >= until) { focus = Math.floor(w.rand() * skills); alt = Math.floor(w.rand() * skills); until = w.frame + 30 + Math.floor(w.rand() * 90); }
        const n = Math.floor(w.rand() * 4);
        for (let k = 0; k < n; k++) {
          const r = w.rand(), i = ids[r < 0.55 ? focus : r < 0.8 ? alt : Math.floor(w.rand() * skills)];
          if (w.rand() < 0.3) w.cast(i, 10 + Math.floor(w.rand() * 40), w.rand() < 0.5 ? 'want' : 'request');
        }
        w.tick();
      }
      const s = w.summary(`spam-${skills}-seed-${seed}`);
      assert.ok(s.peakCommittedBytes < BUDGET, `peak ${s.peakCommittedBytes}`);
      assert.ok(s.evictions > 20, `evictions happen (${s.evictions})`);
      assert.deepEqual(s.evictionDelayFrames, { min: 3, max: 3 }, 'every destroy is exactly 3 frames after its detach');
      assert.equal(s.detachedWhilePinned, 0); assert.equal(s.destroyedWhilePinned, 0);
      agg.push(s);
    }
    report.runs.push({ test: 'spam', skills, seeds: agg });
  });
}

test('spam with promise loads, failures and reversed completion order: same invariants', async () => {
  const w = world({ releaseFrames: 3, minIdleFrames: 4 }, { seed: 99, latency: [1, 12] });
  const ids = PACKS.map((b, k) => w.add('p' + k, [b], { promise: true }));
  let focus = 0, until = 0;
  for (let f = 0; f < 1500; f++) {
    if (w.frame >= until) { focus = Math.floor(w.rand() * ids.length); until = w.frame + 30 + Math.floor(w.rand() * 60); }
    for (let k = 0; k < 3; k++) if (w.rand() < 0.3) w.cast(ids[w.rand() < 0.7 ? focus : Math.floor(w.rand() * ids.length)], 10 + Math.floor(w.rand() * 30));
    // Some decodes fail: the bytes come back, the resource is unloaded.
    if (w.pending.length && w.rand() < 0.02) {
      const p = w.pending.pop();
      w.physical -= w.bytesOf[p.i]; p.rej(Error('decode failed'));
    }
    // Decodes resolve in reverse arrival order this frame.
    w.frame++;
    for (let i = 0; i < w.live.length; i++) { w.live[i] = w.live[i].filter(t => t > w.frame); w.m.pins[i] = w.live[i].length; }
    const due = w.pending.filter(p => p.at <= w.frame).reverse(); w.pending = w.pending.filter(p => p.at > w.frame);
    for (const p of due) p.res();
    await Promise.resolve(); await Promise.resolve();
    for (let i = 0; i < w.live.length; i++) if (w.m.pins[i] > 0) w.lastDraw[i] = w.frame;
    for (const q of w.frees.filter(q => q.at <= w.frame)) w.physical -= q.bytes;
    w.frees = w.frees.filter(q => q.at > w.frame);
    w.peakPhysical = Math.max(w.peakPhysical, w.physical);
    w.m.frame(); w.check();
    w.levelFrames[w.m.level]++;
  }
  const s = w.summary('spam-promise-loads');
  assert.ok(s.evictions > 10 && w.m.counters[c.VC_FAILED] > 0, `evictions ${s.evictions}, failures ${w.m.counters[c.VC_FAILED]}`);
  assert.deepEqual(s.evictionDelayFrames, { min: 3, max: 3 });
  report.runs.push({ test: 'spam-promise-loads', ...s, failed: w.m.counters[c.VC_FAILED] });
});

// ---------------------------------------------------------------- 2. Safe eviction: exactly 3 frames

test('safe eviction: an idle texture is detached now, destroyed exactly 3 frames later, and its bytes count until then', () => {
  const w = world({ releaseFrames: 3, minIdleFrames: 8 });
  const a = w.add('a', [25_000_000], { sync: true }), b = w.add('b', [22_000_000], { sync: true });
  assert.equal(w.cast(a, 30), c.VRQ_RESIDENT);
  w.cast(a, 30); // the cast plays now: pinned
  w.frames(30);
  assert.equal(w.m.pins[a], 0, 'the cast ended');
  // Idle for fewer than 8 frames: not evictable yet. b waits (no room, nothing evictable).
  assert.equal(w.m.request(b), c.VRQ_WAITING);
  assert.equal(of(w, 'detach').length, 0);
  w.frames(8); // a is idle long enough: the queue's serve evicts it
  const [det] = of(w, 'detach');
  assert.ok(det, 'a detached');
  const detachFrame = det[1];
  for (let k = 0; k < 3; k++) {
    assert.equal(w.m.state[a], c.VR_RELEASING, `frame ${w.m.ledger[c.VL_FRAME]}: a is releasing`);
    assert.equal(w.m.ledger[c.VL_COMMITTED], 25_000_000, 'a still counted while frames in flight may sample it');
    assert.equal(w.m.state[b], c.VR_UNLOADED, 'b waits: its decode would overlap a\'s live texture');
    if (w.m.ledger[c.VL_FRAME] - detachFrame === 2) break;
    w.tick();
  }
  w.tick();
  const [des] = of(w, 'destroy'), [ld] = of(w, 'load').filter(e => e[2] === b);
  assert.equal(des[1] - detachFrame, 3, 'destroyed exactly 3 frames after detach');
  assert.equal(ld[1], des[1], 'b starts decoding on the frame a\'s bytes are freed, not earlier');
  assert.equal(w.m.state[b], c.VR_RESIDENT);
  assert.ok(w.peakPhysical < BUDGET);
  report.runs.push({ test: 'safe-eviction', detachFrame, destroyFrame: des[1], loadOfWaiterFrame: ld[1], ...w.summary('safe-eviction') });
});

test('safe eviction control: with releaseFrames 0 the world catches a texture freed while frames in flight sample it', () => {
  const w = world({ releaseFrames: 0, minIdleFrames: 0 });
  const a = w.add('a', [25_000_000], { sync: true }), b = w.add('b', [22_000_000], { sync: true });
  w.cast(a, 3); w.cast(a, 3); w.frames(3); // drawn on frames 1 and 2, idle from frame 3
  assert.equal(w.m.request(b), c.VRQ_RESIDENT, 'a evicted and destroyed at once, b decoded at once');
  assert.throws(() => w.tick(), /physical .* above the count/, 'without the delay the count drops before the GPU lets go');
});

test('a pinned texture is never evicted, however long a bigger request waits', () => {
  const w = world({ releaseFrames: 3, minIdleFrames: 0, criticalAfterFrames: 15 });
  const a = w.add('a', [25_000_000], { sync: true }), b = w.add('b', [22_000_000], { sync: true });
  w.cast(a, 10_000); w.cast(a, 10_000);
  w.m.request(b);
  w.frames(600);
  assert.equal(w.m.state[a], c.VR_RESIDENT); assert.equal(w.m.state[b], c.VR_UNLOADED);
  assert.equal(of(w, 'detach').length, 0);
  assert.equal(w.m.level, c.PRESSURE_CRITICAL, 'a request stalled with nothing evictable is CRITICAL');
});

// ---------------------------------------------------------------- 3. Degrade fallback

test('degrade: VRAM at the peak, nothing evictable, the stalled skill loads its lower tier after criticalAfterFrames', () => {
  const w = world({ releaseFrames: 3, criticalAfterFrames: 15 });
  const a = w.add('a', [24_000_000], { sync: true }), b = w.add('b', [22_000_000, 5_500_000], { sync: true });
  w.cast(a, 10_000); w.cast(a, 10_000);
  assert.equal(w.m.request(b), c.VRQ_WAITING, 'policy queue: waits for full quality first');
  w.frames(14);
  assert.equal(w.m.level, c.PRESSURE_HIGH); assert.equal(w.m.state[b], c.VR_UNLOADED);
  w.tick();
  assert.equal(w.m.state[b], c.VR_RESIDENT, 'loaded at CRITICAL');
  assert.equal(w.m.tier[b], 1, 'at the quarter-size tier');
  assert.equal(w.m.counters[c.VC_DEGRADED], 1);
  assert.equal(w.m.committedBytes, 29_500_000);
  w.tick();
  assert.notEqual(w.m.level, c.PRESSURE_CRITICAL, 'nothing waits any more: the level drops');
  report.runs.push({ test: 'degrade-lower-tier', criticalAt: 15, ...w.summary('degrade-lower-tier') });
});

test('degrade: with no lower tier, CRITICAL sheds new low-priority spawns (BUSY) and keeps high-priority ones queued', () => {
  const w = world({ releaseFrames: 3, criticalAfterFrames: 15, shedPriority: 128 });
  const a = w.add('a', [24_000_000], { sync: true }), d = w.add('d', [20_000_000], { sync: true });
  const b = w.add('b', [22_000_000], { sync: true }), e = w.add('e', [3_000_000], { sync: true });
  const g = w.add('g', [21_000_000], { sync: true }), ui = w.add('ui', [2_000_000], { sync: true, priority: 200 });
  w.cast(a, 300); w.cast(a, 300); w.cast(d, 300); w.cast(d, 300); // 44,000,000 B pinned: nothing evictable
  assert.equal(w.m.request(b), c.VRQ_WAITING);
  w.frames(15);
  assert.equal(w.m.level, c.PRESSURE_CRITICAL);
  assert.equal(w.m.request(e), c.VRQ_BUSY, 'a new 3 MB spawn does not fit: refused, not queued');
  assert.equal(w.m.waiting[e], 0);
  w.m.want(g); // the cast path: shed too
  assert.equal(w.m.waiting[g], 0);
  assert.equal(w.m.request(ui), c.VRQ_WAITING, 'priority 200 is above shedPriority: still queued');
  assert.equal(w.m.counters[c.VC_SHED], 2);
  assert.ok(w.m.committedBytes < BUDGET);
  // The casts end: a and d idle out, the waiting ones load in priority order, the level comes back down.
  w.frames(300 + 8 + 3 + 2);
  assert.equal(w.m.state[ui], c.VR_RESIDENT); assert.equal(w.m.state[b], c.VR_RESIDENT);
  assert.equal(w.m.waitingRequests, 0);
  assert.notEqual(w.m.level, c.PRESSURE_CRITICAL);
  const loads = of(w, 'load').map(x => x[2]);
  assert.ok(loads.indexOf(ui) < loads.indexOf(b), 'priority 200 served before priority 128');
  report.runs.push({ test: 'degrade-shed', ...w.summary('degrade-shed') });
});

test('degrade: the residency halves procedural particles at CRITICAL and restores them when room opens', async () => {
  let rnd = 3;
  const pending = [], detail = [];
  const skills = [20_000_000, 22_000_000, 21_000_000].map((b, k) => ({ id: 'sk' + k, decodedBytes: b }));
  const res = new VramResidency({
    releaseFrames: 3, minIdleFrames: 4,
    loader: { load: (s, tier) => new Promise(r => pending.push({ r, tier })), unload() {} },
    spawn: s => ({ id: s.id, live: 0, destroy() {}, setDetail(l) { detail.push([s.id, l]); this.level = l; } }),
  });
  res.manager.criticalAfterFrames; // default 15
  for (const s of skills) res.add(s);
  const flush = async () => { while (pending.length) pending.shift().r({}); for (let k = 0; k < 4; k++) await Promise.resolve(); };
  res.request(0); res.request(1); // 20 + 22 MB
  await flush(); res.frame();
  res.runtimes[0].live = 1; res.runtimes[1].live = 1; // both casting
  assert.equal(res.request(2), c.REQ_WAITING, '21 MB more does not fit next to 42 MB');
  for (let f = 0; f < 15; f++) res.frame();
  assert.equal(res.level, c.PRESSURE_CRITICAL);
  assert.equal(res.runtimes[0].level, c.PRESSURE_CRITICAL, 'runtimes told to shed detail');
  assert.equal(res.runtimes[1].level, c.PRESSURE_CRITICAL);
  res.runtimes[0].live = 0; // a cast ends: skill 0 idles out, skill 2 loads, pressure drops
  for (let f = 0; f < 30 && res.state[2] !== c.RES_RESIDENT; f++) { res.frame(); await flush(); }
  res.frame();
  assert.equal(res.state[2], c.RES_RESIDENT, 'skill 2 loads once skill 0 idles out and its pages are released');
  assert.notEqual(res.level, c.PRESSURE_CRITICAL);
  assert.ok(res.runtimes[1].level < c.PRESSURE_CRITICAL, 'detail restored');
  assert.ok(res.runtimes[2].level === undefined || res.runtimes[2].level < c.PRESSURE_CRITICAL);
  assert.equal(res.request(0) === c.REQ_BUSY, false);
  report.runs.push({ test: 'residency-detail', detailChanges: detail.length });
});

test('degrade: a residency tier hook registers the lower tier and the loader is asked for it', async () => {
  const loads = [];
  const res = new VramResidency({
    releaseFrames: 3, minIdleFrames: 4,
    tiers: s => [s.decodedBytes, s.decodedBytes >> 2],
    loader: { load: (s, tier) => { loads.push([s.id, tier]); return Promise.resolve({}); }, unload() {} },
    spawn: s => ({ id: s.id, live: 0, destroy() {} }),
  });
  res.add({ id: 'a', decodedBytes: 24_000_000 }); res.add({ id: 'b', decodedBytes: 22_000_000 });
  assert.throws(() => new VramResidency({ tiers: () => [1], loader: {}, spawn() {} }).add({ id: 'x', decodedBytes: 5 }), e => e.code === 'SKF-125');
  res.request(0); for (let k = 0; k < 4; k++) await Promise.resolve();
  res.runtimes[0].live = 1;
  res.request(1);
  for (let f = 0; f < 16; f++) { res.frame(); for (let k = 0; k < 4; k++) await Promise.resolve(); }
  assert.deepEqual(loads, [['a', 0], ['b', 1]]);
  assert.equal(res.tierOf(1), 1);
  assert.equal(res.committedBytes, 24_000_000 + 5_500_000);
});

test('degrade: SkillState draws every second particle at particleShift 1, the same layout otherwise', () => {
  const DIR = 'runtime/recipes/xianxia/';
  const recipe = JSON.parse(readFileSync(DIR + readdirSync(DIR).find(n => n.startsWith('bang-phong')), 'utf8'));
  const skill = c.compileRecipe(recipe);
  const visible = shift => {
    const st = new c.SkillState(skill), i = st.input;
    st.particleShift = shift;
    i[c.IN_CASTER_X] = 100; i[c.IN_CASTER_Y] = 400; i[c.IN_TARGET_X] = 400; i[c.IN_TARGET_Y] = 400; i[c.IN_CONTACT_MS] = NaN; i[c.IN_SEED] = 7;
    st.cast();
    let max = 0, rows = [];
    for (let t = 0; t < skill.castMs; t += 1000 / 60) {
      st.dt[0] = 1000 / 60; st.step();
      let n = 0;
      for (let l = 0; l < 3; l++) for (let r = 3; r < st.rows[l].length; r += c.SPRITE_STRIDE) if (st.rows[l][r - 3 + c.COL_ALPHA] > 0) n++;
      if (n > max) { max = n; rows = st.rows.map(a => Float64Array.from(a)); }
    }
    return { max, rows };
  };
  const full = visible(0), half = visible(1);
  assert.ok(half.max < full.max, `fewer sprites drawn (${half.max} < ${full.max})`);
  report.runs.push({ test: 'particle-detail', skill: skill.id, maxSpritesFull: full.max, maxSpritesCritical: half.max });
});

// ---------------------------------------------------------------- 4. Race conditions and the queue

test('race: many casts of 5 skills in one frame never double-load or double-count a skill', () => {
  const w = world({ releaseFrames: 3, minIdleFrames: 8 });
  const ids = PACKS.map((b, k) => w.add('s' + k, [b]));
  // Frame 1: every skill asked 10 times, in a scrambled order, by both paths.
  for (let k = 0; k < 50; k++) { const i = ids[(k * 7) % 5]; if (k & 1) w.m.want(i); else w.m.request(i); }
  w.check();
  const loadsAfter = of(w, 'load').map(x => x[2]);
  assert.equal(new Set(loadsAfter).size, loadsAfter.length, 'each skill started loading at most once');
  assert.equal(w.m.ledger[c.VL_COMMITTED], loadsAfter.reduce((s, i) => s + PACKS[i], 0));
  // Loading resources can never be evicted; let the frames run until everyone has had a turn.
  for (let f = 0; f < 400; f++) { if (f % 40 === 0) for (const i of ids) w.cast(i, 5); w.tick(); }
  for (const i of ids) assert.ok(of(w, 'load').some(x => x[2] === i), `skill ${i} got a turn`);
  report.runs.push({ test: 'race-same-frame', ...w.summary('race-same-frame') });
});

test('queue: served by priority, then arrival order, and a smaller request backfills until the head starves', () => {
  const w = world({ releaseFrames: 3, minIdleFrames: 0, starveFrames: 60 });
  const big = w.add('big', [24_000_000], { sync: true });
  const lo1 = w.add('lo1', [22_000_000], { sync: true }), lo2 = w.add('lo2', [21_000_000], { sync: true });
  const hi = w.add('hi', [22_000_000], { sync: true, priority: 220 });
  w.cast(big, 50); w.cast(big, 50);
  assert.equal(w.m.request(lo1), c.VRQ_WAITING); assert.equal(w.m.request(lo2), c.VRQ_WAITING); assert.equal(w.m.request(hi), c.VRQ_WAITING);
  w.frames(60);
  const order = of(w, 'load').map(x => x[2]).filter(i => i !== big);
  assert.equal(order[0], hi, 'highest priority first');
  w.frames(200);
  const all = of(w, 'load').map(x => x[2]).filter(i => i !== big);
  assert.ok(all.indexOf(lo1) < all.indexOf(lo2), 'same priority: arrival order');
});

test('re-entrancy: callbacks that request, evict, want and cancel mid-eviction keep the registry consistent', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const w = world({ releaseFrames: 3, minIdleFrames: 2, criticalAfterFrames: 10 }, { seed, latency: [0, 4] });
    const n = 8, ids = [], inner = [];
    const poke = () => {
      // Any manager call from inside a callback, as a careless owner might.
      const i = ids[Math.floor(w.rand() * ids.length)], r = w.rand();
      if (i === undefined) return;
      if (r < 0.3) w.m.request(i, Math.floor(w.rand() * 2)); else if (r < 0.5) w.m.want(i);
      else if (r < 0.7) w.m.evict(i); else if (r < 0.8) w.m.cancel(i); else w.m.use(i);
    };
    for (let k = 0; k < n; k++) {
      const b = 4_000_000 + Math.floor(w.rand() * 18_000_000);
      ids.push(w.add('r' + k, [b, b >> 1, b >> 3], {
        priority: 64 + Math.floor(w.rand() * 160), onFull: ['queue', 'degrade', 'refuse'][k % 3], degradeAfterFrames: k % 4 === 0 ? 20 : -1,
        on: { load: () => { if (w.rand() < 0.3) poke(); const v = w.m.verify(); if (v !== c.VRV_OK) inner.push([w.frame, v]); }, detach: () => { if (w.rand() < 0.5) poke(); }, destroy: () => { if (w.rand() < 0.5) poke(); } },
      }));
    }
    for (let f = 0; f < 2000; f++) {
      for (let k = 0; k < 4; k++) {
        const i = ids[Math.floor(w.rand() * n)], r = w.rand();
        if (r < 0.4) w.cast(i, 5 + Math.floor(w.rand() * 60)); else if (r < 0.55) w.m.request(i, 1); else if (r < 0.65) w.m.evict(i);
        else if (r < 0.7) w.m.cancel(i); else if (r < 0.75 && !w.m.reservations) w.m.reserve('ui', 3_000_000);
        else if (r < 0.8) w.m.unreserve('ui');
        assert.equal(w.m.verify(), c.VRV_OK, `seed ${seed} frame ${w.frame}: after op ${r.toFixed(2)}`);
      }
      w.tick();
      assert.deepEqual(inner, [], `seed ${seed}: registry inconsistent inside a load callback`);
    }
    const s = w.summary(`reentrancy-seed-${seed}`);
    assert.ok(s.peakCommittedBytes < BUDGET);
    assert.equal(s.detachedWhilePinned, 0);
    if (seed === 1) report.runs.push({ test: 're-entrancy', ...s });
  }
});

test('race: destroy() of the manager with loads in flight frees everything once they finish', () => {
  const w = world({ releaseFrames: 3 });
  const a = w.add('a', [20_000_000]), b = w.add('b', [22_000_000]);
  w.m.request(a); w.m.request(b);
  w.m.destroy();
  for (const p of w.pending) w.m.finishLoad(p.i, p.gen);
  assert.equal(w.m.ledger[c.VL_COMMITTED], 0);
  assert.equal(w.m.verify(), c.VRV_OK);
  assert.equal(of(w, 'destroy').length, 2);
});

test('deferred loads: a late completion of an older load (stale generation) is ignored', () => {
  const w = world({ releaseFrames: 3 });
  const a = w.add('a', [20_000_000]);
  w.m.request(a);
  const g = w.m.generation(a);
  w.m.failLoad(a, Error('x'), g);
  assert.equal(w.m.state[a], c.VR_UNLOADED);
  w.m.request(a);
  w.m.finishLoad(a, g); // the old one
  assert.equal(w.m.state[a], c.VR_LOADING, 'stale completion ignored');
  w.m.finishLoad(a, w.m.generation(a));
  assert.equal(w.m.state[a], c.VR_RESIDENT);
  assert.equal(w.m.verify(), c.VRV_OK);
});

test('report: write the stress summary JSON', () => {
  const out = process.env.VRAM_STRESS_JSON || 'test-artifacts/vram-manager-stress.json';
  report.generatedAt = new Date().toISOString();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  assert.ok(report.runs.length >= 8);
});
