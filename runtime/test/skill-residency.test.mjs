// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// VRAM residency (runtime/src/skill-factory/residency.ts): chain casts never push the decoded total to 45,000,000 B.
// The loader here is a model: it counts a skill's bytes from the moment its decode starts until the GPU lets go of them,
// which is the later of `loader.unload` (textures destroyed) and `grace` more frames submitted after the runtime was
// detached (the last frame that sampled them is done). The world counts its own submitted frames. Every frame the test
// checks that physical total against the residency's count.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
export const VERSION = '8.23.0';
export class Rectangle { constructor(x, y, w, h) { Object.assign(this, { x, y, width: w, height: h }); } }
export class Texture { constructor(o = {}) { Object.assign(this, o); } }
export class Matrix {}`;
const compiled = await build({
  stdin: { contents: "export * from './runtime/src/skill-factory/recipe.ts'; export * from './runtime/src/skill-factory/residency.ts'; export { checkSheetBytes, imageHeaderSize } from './runtime/src/skill-factory/vfxb.ts';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
  } }],
});
const f = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const DIR = 'runtime/recipes/xianxia/';
const recipes = readdirSync(DIR).filter(n => n.endsWith('.skill.json')).sort().map(n => JSON.parse(readFileSync(DIR + n, 'utf8')));
const skills = recipes.map(r => f.compileRecipe(r));
const LIMIT = 45_000_000, VAN_KIEM = 25_600_000; // Van Kiem's pack, ~24.4 MiB decoded (docs/studio/skill-factory.md section 7)
// Van Kiem Tram Ma v3 is a climax-class pack: its reservation stays within the 26,000,000 B climax ceiling.
assert.ok(f.VAN_KIEM_VRAM_CLASS === 'climax' && VAN_KIEM <= f.VRAM_CEILING_BYTES.climax);

/** A deterministic world: loads finish after a few frames, casts last a while, the GPU frees `grace` frames late. */
function world({ seed = 1, grace = 3, failEvery = 0, countFrames = grace } = {}) {
  let rnd = seed >>> 0;
  const rand = () => (rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) / 4294967296;
  const w = { frame: 0, rendered: 0, physical: 0, peak: 0, inflight: [], frees: [], lastRt: new Map(), detachedAt: new Map(), loads: 0, unloadedLive: 0 };
  const loader = {
    load(skill) {
      w.loads++; w.physical += skill.decodedBytes; // decode starts now: count it
      return new Promise((resolve, reject) => w.inflight.push({ at: w.frame + 1 + Math.floor(rand() * 20), skill, resolve, reject, fail: failEvery > 0 && w.loads % failEvery === 0 }));
    },
    unload(skill) {
      const rt = w.lastRt.get(skill.id);
      if (rt && rt.live > 0) w.unloadedLive++;
      const d = w.detachedAt.get(skill.id), at = d === undefined ? w.rendered : d + grace; // never spawned: never sampled
      if (at <= w.rendered) w.physical -= skill.decodedBytes; // the frames that sampled it are done: freed by the delete
      else w.frees.push({ at, bytes: skill.decodedBytes });
    },
  };
  const spawn = skill => ({ id: skill.id, live: 0, ends: [], destroy() { this.dead = true; } });
  const res = new f.VramResidency({ loader, spawn, releaseFrames: countFrames, onChange: (i, rt) => {
    const id = res.skills[i].id;
    if (rt) { w.lastRt.set(id, rt); w.detachedAt.delete(id); return; }
    const old = w.lastRt.get(id);
    if (old && old.live > 0) w.unloadedLive++; // detached under a live cast
    w.detachedAt.set(id, w.rendered); // frames submitted so far may sample it
  } });
  for (const s of skills) res.add(s);
  w.res = res; w.rand = rand;
  w.tick = async () => {
    w.frame++;
    for (const r of res.runtimes) if (r) { r.ends = r.ends.filter(t => t > w.frame); r.live = r.ends.length; }
    const due = w.inflight.filter(q => q.at <= w.frame); w.inflight = w.inflight.filter(q => q.at > w.frame);
    for (const q of due) {
      if (q.fail) { w.physical -= q.skill.decodedBytes; q.reject(Error('decode failed')); } else q.resolve({});
    }
    await Promise.resolve(); await Promise.resolve();
    w.rendered++; // the frame is submitted, then the residency's afterRender pass runs
    for (const q of w.frees.filter(q => q.at <= w.rendered)) w.physical -= q.bytes;
    w.frees = w.frees.filter(q => q.at > w.rendered);
    res.frame();
    w.peak = Math.max(w.peak, w.physical);
    assert.ok(res.committedBytes < LIMIT, `frame ${w.frame}: committed ${res.committedBytes}`);
    assert.ok(w.physical + res.ledger[1] <= res.committedBytes, `frame ${w.frame}: physical ${w.physical} above the count ${res.committedBytes - res.ledger[1]}`);
  };
  /** A player cast: refused unless resident (and then asked for), like the host does. */
  w.cast = i => {
    const rt = res.runtimes[i];
    if (!rt) { res.want(i); return false; }
    rt.ends.push(w.frame + 30 + Math.floor(rand() * 120)); rt.live = rt.ends.length;
    return true;
  };
  return w;
}

test('chain casts over the five skills never decode 45,000,000 B at once, and never unload a skill mid-cast', async () => {
  for (const seed of [1, 7, 42, 1234]) {
    const w = world({ seed });
    let cast = 0, refused = 0;
    for (let i = 0; i < 6000; i++) {
      if (w.rand() < 0.08) { if (w.cast(Math.floor(w.rand() * skills.length))) cast++; else refused++; }
      await w.tick();
    }
    assert.equal(w.unloadedLive, 0, `seed ${seed}: a skill was unloaded under a live cast`);
    assert.ok(w.peak < LIMIT && w.res.peakBytes < LIMIT, `seed ${seed}: peak ${w.peak}`);
    assert.ok(cast > 100 && refused > 0 && w.res.counters[1] > 10, `seed ${seed}: the run must exercise evictions (${cast} cast, ${refused} refused, ${w.res.counters[1]} unloads)`);
  }
});

test('control: the model catches a residency that stops counting before the GPU lets go (0 or 2 frames for 3)', async () => {
  for (const countFrames of [0, 2]) {
    const w = world({ seed: 7, grace: 3, countFrames });
    await assert.rejects(async () => {
      for (let i = 0; i < 6000; i++) { if (w.rand() < 0.08) w.cast(Math.floor(w.rand() * skills.length)); await w.tick(); }
    }, /physical/, `releaseFrames ${countFrames} must be caught`);
  }
});

test('with Van Kiem resident, only a skill that fits beside it loads; the others are refused for good', async () => {
  const w = world(), res = w.res;
  assert.equal(res.reserve('van-kiem', VAN_KIEM), true);
  const idx = id => res.index[id];
  assert.equal(res.request(idx('hoa-phuong-lieu-nguyen')), f.REQ_NEVER); // 25.6 M + 22.0 M
  assert.equal(res.request(idx('loi-kiem-tram')), f.REQ_NEVER);          // 25.6 M + 21.0 M
  assert.equal(res.request(idx('kim-cang-ho-the')), f.REQ_LOADING);      // 25.6 M + 12.6 M = 38.2 M
  for (let i = 0; i < 25; i++) await w.tick();
  assert.equal(res.state[idx('kim-cang-ho-the')], f.RES_RESIDENT);
  assert.ok(res.committedBytes < LIMIT && res.committedBytes === VAN_KIEM + skills[idx('kim-cang-ho-the')].decodedBytes);
});

test('a third skill waits for an idle one to be released, then loads; a live cast holds its skill', async () => {
  const w = world({ grace: 3 }), res = w.res, [a, b, c] = [0, 1, 2];
  assert.equal(res.request(a), f.REQ_LOADING); assert.equal(res.request(b), f.REQ_LOADING);
  for (let i = 0; i < 25; i++) await w.tick();
  assert.ok(w.cast(a) && w.cast(b));
  assert.equal(res.request(c), f.REQ_WAITING, 'both resident skills have live casts');
  assert.equal(res.state[a], f.RES_RESIDENT); assert.equal(res.state[b], f.RES_RESIDENT);
  let frames = 0;
  while (res.state[c] !== f.RES_RESIDENT && frames < 400) { await w.tick(); frames++; }
  assert.equal(res.state[c], f.RES_RESIDENT, 'loads once a cast ended and its skill released');
  assert.equal(w.unloadedLive, 0);
});

test('a skill cast back to back is not unloaded in the gap between casts; it goes once idle for minIdleFrames', async () => {
  const w = world(), res = w.res, [a, b, c] = [0, 1, 2];
  res.request(a); res.request(b);
  for (let i = 0; i < 25; i++) await w.tick();
  w.cast(c); // c is wanted and waits: a and b are resident
  for (let i = 0; i < 300; i++) { // a: a new cast the frame after the last one ended; b: idle
    const ra = res.runtimes[a];
    if (ra && ra.live === 0) w.cast(a);
    await w.tick();
  }
  assert.equal(res.state[a], f.RES_RESIDENT, 'a stays: never idle for 30 frames');
  assert.equal(res.state[c], f.RES_RESIDENT, 'c took the idle skill b\'s room');
  assert.notEqual(res.state[b], f.RES_RESIDENT);
});

test('a failed load frees its bytes; destroy unloads everything', async () => {
  const w = world({ failEvery: 1 }), res = w.res;
  const errors = [];
  const r2 = new f.VramResidency({ loader: { load: () => Promise.reject(Error('x')), unload() {} }, spawn: () => ({ live: 0, destroy() {} }), onError: (i, e) => errors.push(e) });
  r2.add(skills[0]);
  assert.equal(r2.request(0), f.REQ_LOADING); assert.equal(r2.committedBytes, skills[0].decodedBytes);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(r2.committedBytes, 0); assert.equal(r2.state[0], f.RES_UNLOADED); assert.equal(errors.length, 1);
  res.request(0); res.request(3);
  for (let i = 0; i < 25; i++) await w.tick();
  res.destroy(); assert.equal(res.committedBytes, 0);
});

test('rules: a skill that can never fit is refused at add; reservations and duplicates are checked', () => {
  const r = new f.VramResidency({ limitBytes: 20_000_000, loader: { load: async () => ({}), unload() {} }, spawn: () => ({ live: 0, destroy() {} }) });
  assert.throws(() => r.add(skills.find(s => s.decodedBytes > 20_000_000)), e => e.code === 'SKF-120');
  const k = skills.find(s => s.id === 'kim-cang-ho-the'); r.add(k);
  assert.throws(() => r.add(k), e => e.code === 'SKF-111');
  assert.throws(() => r.reserve('big', 20_000_000), e => e.code === 'SKF-121');
  assert.equal(r.reserve('ui', 1_000_000), true); r.unreserve('ui');
  for (let i = 0; i < r.releaseFrames; i++) { assert.equal(r.committedBytes, 1_000_000, 'counted while frames in flight may sample it'); r.frame(); }
  assert.equal(r.committedBytes, 0);
});

test('sheet headers: decoded size is read before decoding and checked against the VRAM plan', () => {
  const png = (w, h) => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); const v = new DataView(b.buffer); v.setUint32(16, w); v.setUint32(20, h); return b; };
  assert.deepEqual(f.imageHeaderSize(png(2048, 1024)), { width: 2048, height: 1024 });
  assert.equal(f.imageHeaderSize(new Uint8Array(40)), null);
  const r = { id: 't', vram: { class: 'standard', budgetBytes: 22_000_000, pages: [{ id: 'p0', width: 2048, height: 1024 }] }, atlas: { sheets: ['a'], cells: {} } };
  assert.equal(f.checkSheetBytes(r, new Map([['a', png(2048, 1024)]])), 2048 * 1024 * 4);
  assert.throws(() => f.checkSheetBytes(r, new Map([['a', png(2048, 2048)]])), e => e.code === 'SKF-124');
  assert.throws(() => f.checkSheetBytes(r, new Map()), e => e.code === 'SKF-124');
});
