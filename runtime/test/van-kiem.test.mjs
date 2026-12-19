// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Vạn Kiếm Trảm Ma (runtime/src/van-kiem.ts) against staging/van-kiem-tram-ma and staging/climax-sword-impact.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
const pt = () => ({ x: 0, y: 0, set(x, y = x) { this.x = x; this.y = y; } });
export class Container { constructor(o) { this.label = o?.label; this.children = []; this.visible = true; this.alpha = 1; this.rotation = 0; this.filters = null; this.position = pt(); this.scale = pt(); }
  addChild(...c) { for (const x of c) { this.children.push(x); x.parent = this; } return c[0]; } destroy() { this.destroyed = true; } }
export class Sprite extends Container { constructor(t) { super(); this.texture = t; this.anchor = pt(); this.tint = 0xffffff; } }
export class Texture { static from() { return new Texture(); } }
export class MeshSimple extends Container {
  constructor(o) { super(); this.options = o; const self = this;
    this.geometry = { getBuffer: n => n === 'aPosition' ? (this._b ??= { data: o.vertices, update() {} }) : null }; }
}
export class Rectangle {} export class Matrix { set() {} }
export const VERSION = '8.23.0';`;
const ctx = new Proxy({}, { get: (_, k) => k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {} , set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const compiled = await build({
  stdin: { contents: "export * from './runtime/src/van-kiem.ts'; export * from './runtime/src/climax.ts';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
  } }],
});
const rt = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const CLIMAX = 'staging/climax-sword-impact', VK = 'staging/van-kiem-tram-ma';
const json = f => JSON.parse(readFileSync(f, 'utf8'));
const climaxAtlas = json(`${CLIMAX}/atlas-climax-sword.json`);
const cells = [climaxAtlas, ...climaxAtlas.meta.related_multi_packs.map(f => json(`${CLIMAX}/${f}`))].flatMap(s => Object.keys(s.frames));
const textures = Object.fromEntries(cells.map(c => [c, { frame: { width: 72, height: 185 } }]));
const atlas = json(`${VK}/atlas.json`), art = Object.fromEntries(Object.keys(atlas.frames).map(c => [c, { width: 64, height: 64 }]));
const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];
const make = (d, onEvent, orbitBehindActors) => {
  const targets = [0, 1, 2].map(() => ({ width: 40, height: 90, filters: null, position: { x: 0, y: 0 }, x: 0, y: 0 }));
  class CMF { constructor() { this.enabled = false; this.matrix = []; } }
  const layer = () => ({ children: [], addChild(c) { this.children.push(c); c.parent = this; return c; } });
  return new rt.VanKiemTramMa({ textures, art, heading: rt.decodeClimaxHeading(json(`${CLIMAX}/${rt.climaxHeadingFile(d)}`), cells),
    impact: { x: 0, y: 0 }, under: layer(), over: layer(), targets, colorMatrixFilter: CMF, onEvent, orbitBehindActors });
};

test('climax VRAM: Trảm Ma pages (RGBA8, full mip chain when mipmapped) + climax sheets stay < 26,000,000 B', () => {
  const mipBytes = (w, h, mips) => { let b = 0; for (;;) { b += w * h * 4; if (!mips || (w === 1 && h === 1)) return b; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); } };
  for (const p of atlas.pages) assert.equal(p.vramBytes, mipBytes(p.width, p.height, p.mipmaps), p.name);
  assert.equal(atlas.vramBytes, atlas.pages.reduce((n, p) => n + p.vramBytes, 0));
  const climax = json(`${CLIMAX}/preflight.json`);
  assert.equal(climax.rgba8Bytes, climax.sheets.reduce((n, s) => n + s.rgba8Bytes, 0));
  assert.ok(climax.rgba8Bytes + atlas.vramBytes < 26_000_000, `${climax.rgba8Bytes} + ${atlas.vramBytes} B`);
  const pages = Object.fromEntries(atlas.pages.map(p => [p.name, []]));
  for (const [name, { page, frame: f }] of Object.entries(atlas.frames)) {
    for (const [other, g] of pages[page]) assert.ok(f.x + f.w + 2 <= g.x || g.x + g.w + 2 <= f.x || f.y + f.h + 2 <= g.y || g.y + g.h + 2 <= f.y, `${name} keeps a 2 px gutter from ${other}`);
    pages[page].push([name, f]);
  }
});

test('staged Dot atlas: studio pages, valid cells, complete Sheet 4 and no crescent', () => {
  assert.equal(atlas.format, 'lenhon-spritesheet-atlas-v1'); assert.equal(atlas.skill, 'van-kiem-tram-ma');
  for (const p of atlas.pages) {
    assert.equal(statSync(`${VK}/${p.name}`).size, p.bytes, p.name);
    const b = readFileSync(`${VK}/${p.name}`); assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  }
  const pages = Object.fromEntries(atlas.pages.map(p => [p.name, p]));
  for (const [name, f] of Object.entries(atlas.frames)) {
    const p = pages[f.page]; assert.ok(p, name);
    assert.ok(f.frame.x >= 0 && f.frame.y >= 0 && f.frame.x + f.frame.w <= p.width && f.frame.y + f.frame.h <= p.height, name);
  }
  for (const cell of Object.values(rt.VK_CELLS)) assert.ok(atlas.frames[cell], cell);
  assert.deepEqual(atlas.missing, []);
  assert.ok(!Object.keys(atlas.frames).some(name => name.includes('slash-trail')));
  assert.equal(Object.keys(atlas.frames).filter(name => name.startsWith('cyan-lightning-embers-smoke/')).length, 15);
});

test('constants: five beats, 16 swords, 36 motes, VK_HIT_STOP = 150 ms', () => {
  assert.deepEqual([...rt.VK_BEATS], ['buildup', 'telegraph', 'hold', 'hit', 'embers']);
  assert.equal(rt.VK_HIT_STOP, 150); assert.equal(rt.VK_BLADES, 16); assert.equal(rt.VK_MOTES, 36);
});

test('every heading: beat timeline, events in order, 150 ms freeze, pools and visibility per beat', () => {
  for (const d of HEADINGS) {
    const events = [], fx = make(d, e => events.push(`${e.type}:${e.beat}`));
    const tl = [...fx.timeline];
    assert.equal(tl[0], 0); assert.equal(tl[1], rt.VK_TELEGRAPH_MS);
    assert.ok(Math.abs(tl[3] - tl[2] - 150) < 1e-9, `${d} hold`); assert.ok(Math.abs(tl[4] - tl[3] - rt.VK_HIT_MS) < 1e-9);
    assert.ok(Math.abs(tl[5] - fx.durationMs) < 1e-9 && tl[4] < tl[5], `${d} end`);
    assert.equal(fx.blades.length, 16); assert.equal(fx.trails.length, 16); assert.equal(fx.motes.length, 36); assert.equal(fx.embers.length, rt.VK_EMBERS);
    const seen = { motes: 0, blades: 0, embers: 0 }, frozen = [];
    for (let t = 0; fx.update(t); t += 1000 / 60) {
      const b = fx.beatAt(t), vis = a => a.filter(s => s.alpha > 0).length;
      if (b === 0) seen.motes = Math.max(seen.motes, vis(fx.motes));
      if (b === 1) seen.blades = Math.max(seen.blades, vis(fx.blades));
      if (b === 4) seen.embers = Math.max(seen.embers, vis(fx.embers));
      if (fx.frozen) frozen.push(t);
      if (b === 0 || b === 1) assert.equal(vis(fx.embers), 0, `${d} embers before impact`);
    }
    assert.ok(seen.motes > 0 && seen.blades === 16 && seen.embers > 0, `${d} ${JSON.stringify(seen)}`);
    assert.ok(frozen.length >= 8 && frozen.length <= 10 && frozen.every(t => t >= tl[2] && t < tl[3]), `${d} frozen ${frozen.length}`);
    const beats = events.filter(e => e.startsWith('beat'));
    assert.deepEqual(beats, ['beat:0', 'beat:1', 'beat:2', 'beat:3', 'beat:4'], `${d}`);
    assert.ok(events.indexOf('impact:2') > events.indexOf('beat:2') && events.indexOf('release:3') > events.indexOf('impact:2'), `${d} ${events}`);
    fx.restart(); assert.ok([...fx.blades, ...fx.motes, ...fx.embers].every(s => s.alpha === 0));
    const sfx = rt.vanKiemSfxEvents(fx);
    assert.deepEqual(sfx, { buildup: 0, telegraph: tl[1], impact: tl[2], hold: tl[2], embers: tl[3] });
  }
});

test('an event handler may destroy the cast: the update returns false instead of drawing freed pools', () => {
  for (const when of ['beat:0', 'beat:2', 'impact:2', 'release:3', 'end:4']) {
    let fx; fx = make(0, e => { if (`${e.type}:${e.beat}` === when) fx.destroy(); });
    let t = 0, alive = true;
    assert.doesNotThrow(() => { while ((alive = fx.update(t)) && t < 20000) t += 1000 / 60; }, when);
    assert.equal(alive, false, when); assert.equal(fx.frozen, false, `${when} frozen after destroy`); assert.equal(fx.update(t + 16), false, `${when} after destroy`);
  }
});

test('beat handlers see the freeze state of their beat: frozen at the impact beat, released at the hit beat', () => {
  for (const d of HEADINGS) {
    const seen = {}; let fx; fx = make(d, e => { if (e.type === 'beat') seen[e.beat] = fx.frozen; });
    for (let t = 0; fx.update(t); t += 1000 / 60);
    assert.deepEqual(seen, { 0: false, 1: false, 2: true, 3: false, 4: false }, `${d}`);
  }
});

test('flying swords: normal blend over a slender, faint, short trail; trails age out and reset; rotation follows flight in every heading', () => {
  assert.equal(rt.VK_TRAIL_POINTS, 6); assert.ok(rt.VK_TRAIL_WIDTH >= 2 && rt.VK_TRAIL_WIDTH <= 3); assert.ok(rt.VK_TRAIL_ALPHA >= 0.4 && rt.VK_TRAIL_ALPHA <= 0.5);
  for (const d of HEADINGS) {
    const fx = make(d);
    for (let i = 0; i < 16; i++) {
      const s = fx.blades[i], tr = fx.trails[i], air = s.parent;
      assert.equal(s.blendMode, 'normal', `${d} blade ${i} blend`);
      assert.equal(tr.points, 6); assert.equal(tr.mesh.alpha, rt.VK_TRAIL_ALPHA);
      assert.equal(tr.mesh.parent, air); assert.ok(air.children.indexOf(tr.mesh) < air.children.indexOf(s), `${d} trail behind blade ${i}`);
    }
    let checked = 0; const prev = new Float64Array(32), rot = new Float64Array(16), was = new Uint8Array(16);
    for (let t = 0, f = 0; t < fx.impactMs; t += 1000 / 60, f++) {
      fx.update(t);
      for (let i = 0; i < 16; i++) {
        const s = fx.blades[i], tr = fx.trails[i];
        if (s.alpha > 0) {
          assert.ok(tr.length <= 6, `${d} trail length`);
          for (let j = 1; j < tr.length; j++) assert.ok(t - tr.times[j] <= rt.VK_TRAIL_AGE_MS + 1e-9, `${d} stale sample ${j}`);
          const dx = s.position.x - prev[i * 2], dy = s.position.y - prev[i * 2 + 1];
          if (was[i] && Math.hypot(dx, dy) > 1) {
            const err = Math.abs(((s.rotation - Math.PI / 4 - Math.atan2(dy, dx)) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
            const step = Math.abs(((s.rotation - rot[i]) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
            assert.ok(step < 1.2, `${d} blade ${i} at ${t.toFixed(0)} ms rotation snapped ${step.toFixed(2)} rad`);
            assert.ok(err < 0.35, `${d} blade ${i} at ${t.toFixed(0)} ms rotation off by ${err.toFixed(2)} rad`); checked++;
            const hx = tr.history[0] - s.position.x, hy = tr.history[1] - s.position.y;
            assert.ok(hx * dx + hy * dy < 0, `${d} blade ${i} trail head behind the sword`);
          }
        } else assert.ok(tr.length <= 1 && !tr.mesh.visible, `${d} hidden blade ${i} draws no trail`);
        prev[i * 2] = s.position.x; prev[i * 2 + 1] = s.position.y; was[i] = s.alpha > 0 ? 1 : 0; rot[i] = s.rotation;
      }
    }
    assert.ok(checked > 16 * 60, `${d} rotation samples ${checked}`);
    fx.update(fx.impactMs + 1); assert.ok(fx.trails.every(tr => tr.length === 0 && !tr.mesh.visible), `${d} trails hidden at impact`);
    fx.update(2500); fx.update(2516); assert.ok(fx.trails.some(tr => tr.length > 1), `${d} clock went back: trails rebuild`);
    fx.update(2516 + rt.VK_TRAIL_AGE_MS + 50); assert.ok(fx.trails.every(tr => tr.length <= 1), `${d} a hitch ages the whole trail out`);
    fx.update(3000); fx.restart(); assert.ok(fx.trails.every(tr => tr.length === 0 && !tr.mesh.visible && tr.times.every(x => x === 0)), `${d} restart`);
    fx.update(2000); fx.update(1500); assert.ok(fx.trails.every(tr => tr.length <= 1), `${d} clock going back starts fresh trails`);
  }
});

test('45° orbit: upright during charge, no doubled blade or trails, three welds before descent, stable on replay', () => {
  const rearSlot = { children: [], addChild(c) { this.children.push(c); c.parent = this; return c; } };
  const fx = make(45, undefined, rearSlot), old = make(45);
  const rearRoot = rearSlot.children.find(x => x.label === "tram-ma-summon-rear");
  const rear = rearRoot.children, front = fx.blades;
  assert.equal(rear.length, rt.VK_BLADES);
  const visible = () => front.filter((f, i) => f.alpha > 0 || rear[i].alpha > 0).length;
  assert.deepEqual([...fx.timeline], [...old.timeline]);
  assert.equal(fx.column, null);
  assert.ok(old.column);
  assert.equal(fx.motes.length, 12);
  assert.ok(fx.motes.every(x => x.parent.label === 'tram-ma-qi-transfer'));
  fx.update(620); assert.ok(fx.motes.slice(0, 4).every(x => x.alpha > 0));
  fx.update(985); assert.ok(fx.motes.slice(4).some(x => x.alpha > 0));
  fx.update(1370); assert.ok(fx.motes.every(x => x.alpha === 0));
  assert.ok(fx.sigil.alpha > 0 && fx.sigil.alpha < 1);
  fx.restart(); assert.ok(fx.motes.every(x => x.alpha === 0));
  fx.update(1220);
  assert.equal(visible(), 16);
  assert.ok(front.some(s => s.alpha > 0) && rear.some(s => s.alpha > 0));
  for (let i = 0; i < 16; i++) {
    assert.ok(front[i].alpha === 0 || rear[i].alpha === 0);
    const s = front[i].alpha > 0 ? front[i] : rear[i];
    assert.ok(Math.abs(s.rotation + Math.PI / 4) < .09);
    assert.equal(s.blendMode, 'normal');
  }
  const oldChargingPositions = front.map((f, i) => (f.alpha ? f : rear[i]).position.x);
  fx.update(1320);
  assert.equal(visible(), 16);
  assert.ok(front.some((f, i) => Math.abs((f.alpha ? f : rear[i]).position.x - oldChargingPositions[i]) > 8));
  let prior = 16;
  const welds = [];
  const heading = fx.climax.clock.heading, descent = fx.climax.clock.timeOf(heading.descentFrame);
  for (let t = 1320; t <= descent; t += 5) {
    fx.update(t);
    for (let i = 0; i < 16; i++) {
      assert.ok(front[i].alpha === 0 || rear[i].alpha === 0, 'never draw both copies');
      assert.ok(!fx.trails[i].mesh.visible && fx.trails[i].length === 0, 'no projectile trail in orbit mode');
    }
    const n = visible();
    assert.ok(prior >= n, 'welded swords never blink back on');
    if (n < prior) welds.push([t, prior - n]);
    prior = n;
  }
  const counts = [0, 0, 0];
  for (const [t, n] of welds) {
    const group = Math.round((t - (descent - 510)) / 190);
    assert.ok(Math.abs(t - (descent - 510 + 190 * group)) < 45);
    counts[group] += n;
  }
  assert.deepEqual(counts, [5, 6, 5]);
  assert.ok(descent - welds.at(-1)[0] >= 100);
  fx.update(descent);
  assert.equal(fx.climax.airborneWeaponAlpha, 1);
  fx.update(fx.impactMs + 60);
  assert.ok(fx.frozen); assert.equal(visible(), 0);
  const release = fx.timeline[3], pockets = fx.wavePockets;
  assert.equal(pockets.length, 18);
  assert.ok(pockets.every(s => s.alpha === 0));
  for (const r of [92, 164]) {
    fx.update(release + rt.tramMaWaveArrival(r, 0));
    assert.equal(fx.ring.alpha, 0, 'no full gold ring in polish');
    assert.ok(pockets.every(s => s.alpha > .25));
    assert.ok(pockets.every(s => Math.abs(Math.hypot(s.position.x, s.position.y) - r) < .001),
      'dust centre follows the exact target cue radius');
    assert.ok(pockets.every(s => s.parent.scale.y === rt.VK_GROUND_Y), 'all pockets stay on the iso plane');
  }
  fx.update(release + rt.VK_WAVE_MS);
  assert.ok(pockets.every(s => s.alpha === 0));
  fx.restart(); assert.equal(visible(), 0);
  fx.update(1220); assert.equal(visible(), 16);
  fx.destroy(); assert.ok(rearSlot.children.every(root => root.destroyed));
});

test('ground-wave arrival is the inverse of the same projected shock front in all eight headings', () => {
  assert.equal(rt.tramMaWaveArrival(0, 0), 0);
  assert.equal(rt.tramMaWaveArrival(rt.VK_WAVE_RADIUS + 1, 0), Infinity);
  for (const angle of HEADINGS) {
    const heading = json(`${CLIMAX}/${rt.climaxHeadingFile(angle)}`);
    const [near, far] = heading.sideAnchorsRelativePx.map(([x, y]) => {
      const t = rt.tramMaWaveArrival(x, y), u = 1 - t / rt.VK_WAVE_MS;
      assert.ok(Math.abs(rt.VK_WAVE_ORIGIN + (rt.VK_WAVE_RADIUS - rt.VK_WAVE_ORIGIN) * (1 - u ** 3)
        - Math.hypot(x, y / rt.VK_GROUND_Y)) < 1e-8);
      return t;
    });
    assert.ok(near > 50 && near < 65 && far > 145 && far < 167, `${angle}°: ${near} / ${far}`);
  }
});
