// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Engine core (runtime/src/core): VramManager rules (admission before decode, LRU of idle resources, two-phase release
// after `releaseFrames`, priority queue with backfill and starvation guard, degrade, refuse, never), and the pools and
// frame loop. The fuzz test runs a world model: decoded bytes exist from the load start until the GPU lets go of them,
// the later of `destroy` and `grace` frames after `detach`, and every frame that physical total must stay below the
// budget and below the manager's count.
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  stdin: { contents: "export * from './runtime/src/core/index.ts';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export {}', loader: 'js' }));
  } }],
});
const c = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const { VramManager } = c;

/** A manager with a log of every load, detach and destroy (frame, name, tier). Loads are synchronous unless `async`. */
function setup(options = {}, async = false) {
  const m = new VramManager({ minIdleFrames: 0, ...options });
  const log = [], pending = [];
  const add = (name, tiers, extra = {}) => m.register({
    name, tiers,
    load: (t) => { log.push(['load', m.ledger[c.VL_FRAME], name, t]); if (async) return new Promise((res, rej) => pending.push({ name, res, rej })); },
    detach: (t) => log.push(['detach', m.ledger[c.VL_FRAME], name, t]),
    destroy: (t) => log.push(['destroy', m.ledger[c.VL_FRAME], name, t]),
    ...extra,
  });
  const frames = n => { for (let i = 0; i < n; i++) m.frame(); };
  const settle = async (name) => { const k = pending.findIndex(p => p.name === name); pending.splice(k, 1)[0].res(); await Promise.resolve(); await Promise.resolve(); };
  return { m, log, add, frames, settle, pending, of: kind => log.filter(e => e[0] === kind).map(e => e[2]) };
}

test('constants: one budget for the engine, strict below 45,000,000 B; RGBA8 bytes', () => {
  assert.equal(c.VRAM_BUDGET_BYTES, 45_000_000);
  assert.equal(c.GPU_FRAMES_IN_FLIGHT, 3);
  assert.equal(c.ZERO_GC_BUDGET_BYTES_PER_FRAME, 0.5);
  assert.equal(c.rgba8Bytes(2048, 1024), 8_388_608);
  assert.equal(new VramManager().budgetBytes, 45_000_000);
  const { m, add } = setup();
  assert.throws(() => add('full', [45_000_000]), e => e.code === 'VRM-103'); // strict: equal to the budget never fits
  assert.throws(() => add('grow', [10, 20]), e => e.code === 'VRM-101');
  assert.throws(() => add('zero', [0]), e => e.code === 'VRM-101');
  add('a', [10]);
  assert.throws(() => add('a', [10]), e => e.code === 'VRM-102');
  assert.equal(m.indexOf('a'), 0); assert.equal(m.indexOf('b'), -1);
});

test('admission before decode: bytes are committed when the load starts; a load that would reach the budget waits', async () => {
  const { m, add, settle, log } = setup({ budgetBytes: 100 }, true);
  const a = add('a', [60]), b = add('b', [40]), d = add('d', [39]);
  assert.equal(m.request(a), c.VRQ_LOADING);
  assert.equal(m.committedBytes, 60, 'counted before the decode finished');
  assert.equal(m.request(b), c.VRQ_WAITING, '60 + 40 = 100 is not below 100');
  assert.equal(m.request(d), c.VRQ_LOADING, '60 + 39 < 100');
  assert.equal(m.state[a], c.VR_LOADING);
  assert.equal(m.evict(a), false, 'a load in flight is never evicted');
  await settle('a'); await settle('d');
  assert.equal(m.state[a], c.VR_RESIDENT); assert.equal(m.peakBytes, 99);
  assert.deepEqual(log.filter(e => e[0] === 'load').map(e => e[2]), ['a', 'd']);
});

test('two-phase release: detach now, destroy after releaseFrames, bytes counted until the destroy', () => {
  const { m, add, frames, log } = setup({ budgetBytes: 100 });
  const a = add('a', [70]), b = add('b', [50]);
  m.request(a); frames(5);
  assert.equal(m.request(b), c.VRQ_WAITING, 'a is idle: it is evicted, but its bytes count 3 more frames');
  assert.equal(m.state[a], c.VR_RELEASING);
  const detachAt = log.find(e => e[0] === 'detach')[1];
  assert.equal(m.committedBytes, 70);
  frames(2); assert.equal(m.state[a], c.VR_RELEASING); assert.equal(m.state[b], c.VR_UNLOADED);
  frames(1);
  const destroy = log.find(e => e[0] === 'destroy');
  assert.equal(destroy[1] - detachAt, 3, 'destroyed exactly releaseFrames frames after the detach');
  assert.equal(m.state[a], c.VR_UNLOADED); assert.equal(m.state[b], c.VR_RESIDENT, 'served in the frame the room opened');
  assert.equal(m.committedBytes, 50);
  const order = log.map(e => e[0] + ':' + e[2]);
  assert.ok(order.indexOf('destroy:a') < order.indexOf('load:b'), 'the new load starts after the old textures are destroyed');
});

test('a resource asked for again while releasing loads again once its old textures are gone', () => {
  const { m, add, frames, log } = setup();
  const a = add('a', [10]);
  m.request(a); frames(1); m.evict(a);
  assert.equal(m.request(a), c.VRQ_WAITING);
  frames(3);
  assert.equal(m.state[a], c.VR_RESIDENT);
  assert.deepEqual(log.map(e => e[0]), ['load', 'detach', 'destroy', 'load']);
});

test('eviction picks idle resources only: never pinned, never used within minIdleFrames, lowest priority then LRU', () => {
  const { m, add, frames, of } = setup({ budgetBytes: 100, minIdleFrames: 10, releaseFrames: 0 });
  const lo = add('lo', [20], { priority: 50 }), old = add('old', [20]), recent = add('recent', [20]), pinned = add('pinned', [20]);
  const hi = add('hi', [10], { priority: 250 }), req = add('req', [40]);
  for (const i of [lo, old, recent, pinned, hi]) m.request(i);
  m.pin(pinned);
  frames(15); m.use(recent); // recent used now: not idle for 10 frames
  frames(5);
  assert.equal(m.committedBytes, 90);
  assert.equal(m.request(req), c.VRQ_RESIDENT, 'needs 31 B: lo (lowest priority) then old (LRU) go');
  assert.deepEqual(of('detach'), ['lo', 'old']);
  assert.equal(m.state[recent], c.VR_RESIDENT); assert.equal(m.state[pinned], c.VR_RESIDENT); assert.equal(m.state[hi], c.VR_RESIDENT);
  const more = add('more', [55]);
  assert.equal(m.request(more), c.VRQ_WAITING, 'recent is not idle yet, pinned is pinned, hi outranks the request');
  frames(10);
  assert.equal(m.state[recent], c.VR_UNLOADED, 'recent went once idle for minIdleFrames');
  assert.equal(m.state[hi], c.VR_RESIDENT, 'a request never evicts a resource of higher priority');
  m.unpin(pinned); frames(11);
  assert.equal(m.state[more], c.VR_RESIDENT);
  assert.equal(m.state[hi], c.VR_RESIDENT);
});

test('concurrency: waiting requests are served by priority, then arrival; smaller ones backfill until one starves', () => {
  const { m, add, frames, of } = setup({ budgetBytes: 100, releaseFrames: 0, starveFrames: 5 });
  const base = add('base', [90]);
  const big = add('big', [60]), small1 = add('small1', [8]), urgent = add('urgent', [9], { priority: 200 }), small2 = add('small2', [8]);
  m.request(base); m.pin(base);
  assert.equal(m.request(big), c.VRQ_WAITING);
  assert.equal(m.request(small1), c.VRQ_RESIDENT, 'fits now: it does not wait behind big (backfill)');
  m.evict(small1); // back to 90
  assert.equal(m.request(small1), c.VRQ_RESIDENT);
  m.evict(small1);
  frames(5); // big has waited starveFrames: it now holds the queue
  assert.equal(m.request(small2), c.VRQ_WAITING, 'a starved request of the same priority is not jumped');
  assert.equal(m.request(urgent), c.VRQ_RESIDENT, 'a higher priority still goes first');
  m.unpin(base); frames(1);
  assert.equal(m.state[big], c.VR_RESIDENT, 'base evicted for big');
  assert.equal(m.state[small2], c.VR_RESIDENT, 'then the queue moves on');
  assert.deepEqual(of('load').slice(-2), ['big', 'small2']);
  assert.ok(m.committedBytes < 100);
});

test('concurrency: many modules over the ceiling at once are queued, never decoded together, all eventually served', async () => {
  const { m, add, frames, settle, pending } = setup({ budgetBytes: 45_000_000 }, true);
  const ids = [];
  for (let k = 0; k < 8; k++) ids.push(add('fx' + k, [12_000_000]));
  const results = ids.map(i => m.request(i));
  assert.deepEqual(results, [1, 1, 1, 2, 2, 2, 2, 2], 'three fit (36 MB), five wait');
  assert.ok(m.committedBytes < 45_000_000);
  let served = 3;
  for (let round = 0; round < 40 && served < 8; round++) {
    while (pending.length) await settle(pending[0].name);
    frames(1);
    served = ids.filter(i => m.state[i] !== c.VR_UNLOADED || m.counters[c.VC_LOADS] > 8).length;
    assert.ok(m.committedBytes < 45_000_000);
    served = m.counters[c.VC_LOADS];
  }
  assert.equal(m.counters[c.VC_LOADS], 8, 'idle resources were evicted to serve the queue');
  assert.equal(m.waitingRequests, 0);
  assert.ok(m.peakBytes < 45_000_000);
});

test('degrade: policy degrade takes the best tier that fits now; queue accepts a lower tier after degradeAfterFrames', () => {
  const { m, add, frames, log } = setup({ budgetBytes: 100, releaseFrames: 0 });
  const base = add('base', [60]); m.request(base); m.pin(base);
  const d = add('d', [64, 16], { onFull: 'degrade' });
  assert.equal(m.request(d), c.VRQ_RESIDENT);
  assert.equal(m.tier[d], 1); assert.equal(m.bytes[d], 16); assert.equal(m.counters[c.VC_DEGRADED], 1);
  const q = add('q', [40, 10], { degradeAfterFrames: 4 });
  assert.equal(m.request(q), c.VRQ_WAITING, '60 + 16 + 40 does not fit; queue waits for tier 0 first');
  frames(3); assert.equal(m.state[q], c.VR_UNLOADED);
  frames(1); assert.equal(m.state[q], c.VR_RESIDENT); assert.equal(m.tier[q], 1);
  assert.deepEqual(log.filter(e => e[0] === 'load').map(e => e[2] + e[3]), ['base0', 'd1', 'q1']);
});

test('refuse never waits (BUSY, like a cooldown); NEVER when even the smallest tier cannot fit next to reservations', () => {
  const { m, add } = setup({ budgetBytes: 100 });
  const base = add('base', [80]); m.request(base); m.pin(base);
  const r = add('r', [30], { onFull: 'refuse' });
  assert.equal(m.request(r), c.VRQ_BUSY); assert.equal(m.waitingRequests, 0); assert.equal(m.counters[c.VC_BUSY], 1);
  m.want(r); assert.equal(m.waitingRequests, 0, 'want ignores refuse resources');
  assert.equal(m.reserve('pack', 75), false, 'no room now: nothing counted');
  m.unpin(base); m.evict(base); for (let i = 0; i < 3; i++) m.frame();
  assert.equal(m.reserve('pack', 75), true);
  const big = add('big', [30, 25], { onFull: 'degrade' }), q = add('q', [26]);
  assert.equal(m.request(big), c.VRQ_NEVER, '75 + 25 is not below 100');
  assert.equal(m.request(q), c.VRQ_NEVER);
  assert.equal(m.counters[c.VC_NEVER], 2);
  assert.throws(() => m.reserve('pack', 1), e => e.code === 'VRM-105');
  assert.throws(() => m.reserve('huge', 100), e => e.code === 'VRM-105');
});

test('reservations: counted before the outside decode, kept releaseFrames frames after unreserve', () => {
  const { m, frames } = setup({ budgetBytes: 100 });
  assert.equal(m.reserve('ui', 30), true); assert.equal(m.committedBytes, 30);
  m.unreserve('ui');
  frames(2); assert.equal(m.committedBytes, 30);
  frames(1); assert.equal(m.committedBytes, 0);
});

test('a failed load frees its bytes and reports; a sync throw too', async () => {
  const errors = [];
  const m = new VramManager({ budgetBytes: 100 });
  const a = m.register({ name: 'a', tiers: [50], load: () => Promise.reject(Error('decode')), destroy() {}, onError: e => errors.push(e.message) });
  const b = m.register({ name: 'b', tiers: [50], load: () => { throw Error('sync'); }, destroy() {}, onError: e => errors.push(e.message) });
  assert.equal(m.request(a), c.VRQ_LOADING); assert.equal(m.committedBytes, 50);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(m.committedBytes, 0); assert.equal(m.state[a], c.VR_UNLOADED);
  m.request(b);
  assert.equal(m.committedBytes, 0); assert.deepEqual(errors, ['decode', 'sync']); assert.equal(m.counters[c.VC_FAILED], 2);
});

test('destroy: everything detached and destroyed; a load finishing later is destroyed, not made resident', async () => {
  const { m, add, settle, log } = setup({}, true);
  const a = add('a', [10]), b = add('b', [10]);
  m.request(a); await settle('a'); m.request(b);
  m.destroy();
  await settle('b');
  assert.equal(m.committedBytes, 0); assert.equal(m.state[b], c.VR_UNLOADED);
  assert.deepEqual(log.filter(e => e[0] !== 'load').map(e => e[0] + ':' + e[2]), ['detach:a', 'destroy:a', 'destroy:b']);
  assert.throws(() => add('c', [1]), e => e.code === 'VRM-109');
});

/**
 * World model for the fuzz test: modules ask for resources at random tiers and priorities, pin them while "playing",
 * loads finish after random frames, some fail. Physical bytes: from the load start until the GPU lets go. A detach at
 * a moment when `rendered` frames were submitted means frames up to `rendered` may sample the texture; the last of them
 * is done once `rendered + grace` frames were submitted. A destroy frees the bytes then, or at once if that is past.
 * The world counts its own submitted frames: it does not trust the manager's clock.
 */
async function fuzz({ seed, grace = 3, releaseFrames = 3, frames: total = 4000 }) {
  let rnd = seed >>> 0;
  const rand = () => (rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) / 4294967296;
  const BUDGET = 45_000_000;
  const m = new VramManager({ budgetBytes: BUDGET, releaseFrames, minIdleFrames: 20, starveFrames: 90, capacity: 24 });
  const w = { frame: 0, rendered: 0, physical: 0, peak: 0, frees: [], inflight: [], detachedAt: new Int32Array(24).fill(-1), detachedPinned: 0 };
  const plays = new Int32Array(24), ends = [];
  for (let k = 0; k < 24; k++) {
    const full = 4_000_000 + Math.floor(rand() * 18) * 1_000_000;
    const tiers = rand() < 0.4 ? [full, full >> 2] : [full];
    const onFull = ['queue', 'degrade', 'refuse'][Math.floor(rand() * 3)];
    m.register({
      name: 'r' + k, tiers, priority: Math.floor(rand() * 4) * 64, onFull, degradeAfterFrames: rand() < 0.5 ? 30 : -1,
      load: (t, i) => {
        w.physical += m.tierSize(i, t);
        return new Promise((resolve, reject) => w.inflight.push({ at: w.frame + 1 + Math.floor(rand() * 15), resolve, reject, fail: rand() < 0.05, bytes: m.tierSize(i, t) }));
      },
      detach: (t, i) => { if (plays[i] > 0) w.detachedPinned++; w.detachedAt[i] = w.rendered; },
      destroy: (t, i) => {
        const d = w.detachedAt[i], b = m.tierSize(i, t);
        const at = d < 0 ? w.rendered : d + grace; // never sampled (a load that finished after destroy) frees at once
        if (at <= w.rendered) w.physical -= b; else w.frees.push({ at, b });
        w.detachedAt[i] = -1;
      },
    });
  }
  for (let f = 0; f < total; f++) {
    w.frame++;
    const due = w.inflight.filter(q => q.at <= w.frame); w.inflight = w.inflight.filter(q => q.at > w.frame);
    for (const q of due) { if (q.fail) { w.physical -= q.bytes; q.reject(Error('decode')); } else q.resolve(); }
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    for (let e = ends.length - 1; e >= 0; e--) if (ends[e].at <= w.frame) { plays[ends[e].i]--; m.unpin(ends[e].i); ends.splice(e, 1); }
    if (rand() < 0.15) {
      const i = Math.floor(rand() * 24);
      if (m.state[i] === c.VR_RESIDENT) { plays[i]++; m.pin(i); ends.push({ i, at: w.frame + 10 + Math.floor(rand() * 100) }); }
      else m.request(i, rand() < 0.2 ? 1 : 0);
    }
    if (rand() < 0.01) { const name = 'ext'; if (m.reservations) m.unreserve(name); else m.reserve(name, 2_000_000 + Math.floor(rand() * 8) * 1_000_000); }
    w.rendered++; // the renderer submits this frame, then the manager's afterRender pass runs
    for (let q = w.frees.length - 1; q >= 0; q--) if (w.frees[q].at <= w.rendered) { w.physical -= w.frees[q].b; w.frees.splice(q, 1); }
    m.frame();
    w.peak = Math.max(w.peak, w.physical);
    assert.ok(m.committedBytes < BUDGET, `frame ${w.frame}: committed ${m.committedBytes}`);
    assert.ok(w.physical + m.ledger[c.VL_EXTERNAL] <= m.committedBytes, `frame ${w.frame}: physical ${w.physical} above the count ${m.committedBytes - m.ledger[c.VL_EXTERNAL]}`);
  }
  return { w, m };
}

test('fuzz: random modules, tiers, policies, pins, failures and reservations never decode 45,000,000 B together', async () => {
  for (const seed of [1, 2, 3, 99, 2026]) {
    const { w, m } = await fuzz({ seed });
    assert.equal(w.detachedPinned, 0, `seed ${seed}: a pinned resource was detached`);
    assert.ok(w.peak < 45_000_000 && m.peakBytes < 45_000_000);
    assert.ok(m.counters[c.VC_EVICTIONS] > 20 && m.counters[c.VC_LOADS] > 50 && m.counters[c.VC_DEGRADED] > 0 && m.counters[c.VC_BUSY] > 0,
      `seed ${seed}: the run must exercise eviction, degrade and refuse (${[...m.counters]})`);
  }
});

test('control: the same world catches a manager that frees the count before the GPU lets go (0 or 2 frames for 3)', async () => {
  for (const releaseFrames of [0, 2])
    await assert.rejects(() => fuzz({ seed: 1, releaseFrames }), /physical/, `releaseFrames ${releaseFrames} must be caught`);
});

test('IntQueue: fixed FIFO, wraps, refuses when full, -1 when empty', () => {
  const q = new c.IntQueue(3);
  assert.equal(q.shift(), -1);
  assert.ok(q.push(1) && q.push(2) && q.push(3)); assert.equal(q.push(4), false);
  assert.equal(q.shift(), 1); assert.ok(q.push(4));
  assert.deepEqual([q.at(0), q.at(1), q.at(2)], [2, 3, 4]);
  assert.deepEqual([q.shift(), q.shift(), q.shift(), q.shift()], [2, 3, 4, -1]);
  assert.equal(q.size, 0); assert.throws(() => new c.IntQueue(0), RangeError);
});

test('FixedPool: objects built once, handed out by slot, -1 when all in use, drain resets', () => {
  let made = 0;
  const p = new c.FixedPool(2, i => ({ id: i, made: ++made }));
  const a = p.acquire(), b = p.acquire();
  assert.notEqual(a, b); assert.equal(p.acquire(), -1); assert.equal(made, 2);
  p.release(a); assert.equal(p.available, 1); assert.equal(p.items[p.acquire()].id, a);
  const seen = []; p.drain(o => seen.push(o.id)); assert.deepEqual(seen, [0, 1]); assert.equal(p.available, 2); assert.equal(made, 2);
});

test('FrameLoop: phases in order, dt from the clock (clamped), frame counter; attach works with Pixi 7 and 8 tickers', () => {
  const loop = new c.FrameLoop(), order = [];
  loop.add(c.PHASE_AFTER_RENDER, () => order.push('after')).add(c.PHASE_FLUSH, () => order.push('flush')).add(c.PHASE_UPDATE, () => order.push('update'));
  loop.clock[c.CLOCK_DT_MS] = 16.5; loop.runFrame(); loop.runAfterRender();
  assert.deepEqual(order, ['update', 'flush', 'after']);
  assert.equal(loop.frame[0], 1); assert.equal(loop.clock[c.CLOCK_TIME_MS], 16.5);
  loop.clock[0] = 5000; loop.runFrame(); assert.equal(loop.clock[0], 100, 'a long pause is clamped');
  loop.clock[0] = NaN; loop.runFrame(); assert.equal(loop.clock[0], 0);
  for (const passes of [ticker => ticker.deltaMS / 16.67, ticker => ticker]) { // Pixi 7 passes a number, Pixi 8 the ticker
    const fns = [], ticker = { deltaMS: 20, add(fn, ctx, pr) { fns.push({ fn, pr }); }, remove(fn) { fns.splice(fns.findIndex(e => e.fn === fn), 1); } };
    const l = new c.FrameLoop(), seen = [];
    l.add(c.PHASE_UPDATE, () => seen.push(l.clock[0]));
    l.attach(ticker);
    assert.throws(() => l.attach(ticker));
    for (const { fn } of fns.sort((x, y) => y.pr - x.pr)) fn(passes(ticker));
    assert.deepEqual(seen, [20]); assert.equal(l.frame[0], 1);
    l.stop(); assert.equal(fns.length, 0);
  }
});
