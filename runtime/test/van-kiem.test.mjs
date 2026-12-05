// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// Vạn Kiếm Trảm Ma (runtime/src/van-kiem.ts) against staging/van-kiem-tram-ma and staging/climax-sword-impact.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
const pt = () => ({ x: 0, y: 0, set(x, y = x) { this.x = x; this.y = y; } });
export class Container { constructor() { this.children = []; this.visible = true; this.alpha = 1; this.rotation = 0; this.filters = null; this.position = pt(); this.scale = pt(); }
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
const sha = f => createHash('sha256').update(readFileSync(f)).digest('hex');
const make = (d, onEvent) => {
  const targets = [0, 1, 2].map(() => ({ width: 40, height: 90, filters: null, position: { x: 0, y: 0 }, x: 0, y: 0 }));
  class CMF { constructor() { this.enabled = false; this.matrix = []; } }
  const layer = () => ({ children: [], addChild(c) { this.children.push(c); c.parent = this; return c; } });
  return new rt.VanKiemTramMa({ textures, art, heading: rt.decodeClimaxHeading(json(`${CLIMAX}/${rt.climaxHeadingFile(d)}`), cells),
    impact: { x: 0, y: 0 }, under: layer(), over: layer(), targets, colorMatrixFilter: CMF, onEvent });
};

test('staged Dot atlas: checksums, page sizes, frames inside pages, cells the runtime uses, Sheet 4 still missing', () => {
  assert.equal(atlas.format, 'lenhon-spritesheet-atlas-v1'); assert.equal(atlas.skill, 'van-kiem-tram-ma');
  assert.equal(sha(`${VK}/atlas.json`), 'b99f3aa93aa236b75e7c0a1ab26fdfec8caa3272a13d1945aa3fb513cef5e0a7');
  const want = { 'van-kiem-metal-lightning-0.webp': '912bb4eb70f60b41b5ab9d959fa3ecbb2c924fca90edfe9e8b7189f943ebaebc',
    'van-kiem-ground-marks-0.webp': '09adeac16120439524cfe90f7d2960b7b2e29d5a897f0fcfd0c8e5fdd89f2e81' };
  for (const p of atlas.pages) {
    assert.equal(sha(`${VK}/${p.name}`), want[p.name], p.name); assert.equal(statSync(`${VK}/${p.name}`).size, p.bytes, p.name);
    const b = readFileSync(`${VK}/${p.name}`); assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  }
  const pages = Object.fromEntries(atlas.pages.map(p => [p.name, p]));
  for (const [name, f] of Object.entries(atlas.frames)) {
    const p = pages[f.page]; assert.ok(p, name);
    assert.ok(f.frame.x >= 0 && f.frame.y >= 0 && f.frame.x + f.frame.w <= p.width && f.frame.y + f.frame.h <= p.height, name);
  }
  for (const cell of Object.values(rt.VK_CELLS)) assert.ok(atlas.frames[cell], cell);
  assert.equal(atlas.inputs.length, 3);
  assert.deepEqual(atlas.missing.map(m => m.mediaId), ['19729936-fcf2-4538-b541-169f6a50c294']);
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
