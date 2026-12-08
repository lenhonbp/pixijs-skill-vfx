// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Climax Sword Impact integration (runtime/src/climax.ts, runtime/src/sfx-pool.ts) against staging/climax-sword-impact.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
const pt = () => ({ x: 0, y: 0, set(x, y = x) { this.x = x; this.y = y; } });
export class Container { constructor() { this.children = []; this.visible = true; this.filters = null; } addChild(c) { this.children.push(c); c.parent = this; return c; } destroy() { this.destroyed = true; } }
export class Sprite extends Container { constructor(t) { super(); this.texture = t; this.anchor = pt(); this.position = pt(); this.scale = pt(); } }
export class Texture { static from() { return new Texture(); } }
export class MeshSimple extends Container {
  constructor(o) { super(); this.options = o; this.updates = 0; const self = this;
    this.geometry = { getBuffer: n => n === 'aPosition' ? (this._b ??= { data: o.vertices, update() { self.updates++; } }) : null }; }
}
export class Rectangle {} export class Matrix { set() {} }
export const VERSION = '8.23.0';`;
const compiled = await build({
  stdin: { contents: "export * from './runtime/src/climax.ts'; export * from './runtime/src/sfx-pool.ts';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
  } }],
});
const rt = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const DIR = 'staging/climax-sword-impact';
const json = f => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'));
const atlas = json('atlas-climax-sword.json');
const sheets = [atlas, ...atlas.meta.related_multi_packs.map(f => json(f))];
const cells = sheets.flatMap(s => Object.keys(s.frames));
const sizes = Object.fromEntries(sheets.flatMap(s => Object.entries(s.frames).map(([k, v]) => [k, v.frame])));
const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];

test('every staged heading decodes: impact 119, four baked hold frames, three target flashes', () => {
  for (const d of HEADINGS) {
    const file = rt.climaxHeadingFile(d), h = rt.decodeClimaxHeading(json(file), cells);
    assert.equal(h.frameCount, 180, file); assert.equal(h.fps, 30); assert.equal(h.impactFrame, 119); assert.equal(h.holdFrames, 4);
    assert.ok(h.descentFrame > 67 && h.descentFrame < 119, `${file} descent ${h.descentFrame}`);
    assert.ok([...h.flashFrame].every(f => f >= 119), `${file} flashes ${[...h.flashFrame]}`);
    assert.ok(h.offsets[180] === h.cell.length && h.cell.length > 0);
    assert.ok(h.alpha.every(v => v >= 0 && v <= 1) && h.alpha.some(v => v < 1), `${file} opacity`);
  }
  assert.equal(rt.climaxHeadingFile(-44), 'heading-315.json'); assert.equal(rt.climaxHeadingFile(400), 'heading-045.json');
});

test('VK_HIT_STOP = 150 ms: the baked hold is retimed to the freeze, not added on top', () => {
  assert.equal(rt.VK_HIT_STOP_MS, 150);
  const h = rt.decodeClimaxHeading(json('heading-000.json'), cells), c = new rt.ClimaxClock(h);
  const impact = 118 * 1000 / 30;
  assert.ok(Math.abs(c.impactMs - impact) < 1e-9);
  assert.equal(c.frameAt(impact - 0.01), 118);
  assert.equal(c.frameAt(impact), 119); assert.equal(c.frameAt(impact + 149.99), 122);
  assert.equal(c.frameAt(impact + 150), 123);
  assert.ok(c.frozen(impact) && c.frozen(impact + 149.9) && !c.frozen(impact + 150) && !c.frozen(impact - 1));
  assert.ok(Math.abs(c.durationMs - (6000 - 4000 / 30 + 150)) < 1e-9);
  for (let f = 1; f <= 180; f++) assert.equal(c.frameAt(c.timeOf(f) + 0.001), f, `frame ${f}`);
  assert.equal(c.frameAt(c.durationMs), 181);
  assert.throws(() => new rt.ClimaxClock(h, 300), RangeError);
});

test('ribbon: triangle strip over one preallocated Float32Array, core #ffffff / rim #ffe08a', () => {
  assert.equal(rt.RIBBON_CORE, 0xffffff); assert.equal(rt.RIBBON_RIM, 0xffe08a);
  const r = new rt.ClimaxRibbon({ points: 8, width: 20, texture: {} }), v = r.vertices, h = r.history;
  assert.equal(r.mesh.options.topology, 'triangle-strip');
  assert.ok(v instanceof Float32Array && v.length === 32 && h instanceof Float32Array);
  assert.deepEqual([...r.mesh.options.indices], [...Array(16).keys()]);
  for (let i = 0; i < 40; i++) r.push(0, i * 10);
  assert.equal(r.vertices, v); assert.equal(r.history, h); assert.equal(r.length, 8);
  assert.equal(r.mesh.updates, 40); assert.ok(r.mesh.visible);
  // Head at (0, 390), heading down: the two edge vertices sit +-10 px across.
  assert.deepEqual([...v.slice(0, 4)].map(Math.round), [-10, 390, 10, 390]);
  r.reset(); assert.equal(r.length, 0); assert.ok(!r.mesh.visible);
});

function play(onEvent, targets) {
  const { Container } = rt.__stub ?? {};
  const textures = Object.fromEntries(cells.map(c => [c, { frame: sizes[c] }]));
  const mk = () => ({ children: [], filters: null, addChild(c) { this.children.push(c); return c; } });
  const under = mk(), over = mk();
  class Filter { constructor() { this.enabled = true; } }
  const p = new rt.ClimaxPlayback({ textures, heading: rt.decodeClimaxHeading(json('heading-000.json'), cells), impact: { x: 400, y: 300 },
    under, over, targets, colorMatrixFilter: Filter, ribbon: { points: 12, texture: {} }, onEvent });
  return { p, under, over };
}

test('impact: trail hides, 150 ms freeze, baked sheet spawns at the impact point, three 1-frame white flashes', () => {
  const events = [], targets = [{ filters: null }, { filters: null }, { filters: null }];
  const { p, under, over } = play(e => events.push({ ...e }), targets);
  const filters = targets.map(t => t.filters[0]);
  assert.deepEqual(filters[0].matrix, [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0]);
  assert.ok(filters.every(f => !f.enabled));
  const c = p.clock, flashOn = [0, 0, 0];
  let trailBefore = false, trailDuring = false;
  for (let t = 0; t <= c.durationMs + 16; t += 1000 / 60) {
    p.update(t);
    if (t < c.impactMs) trailBefore ||= p.ribbon.mesh.visible; else if (p.frozen) trailDuring ||= p.ribbon.mesh.visible;
    filters.forEach((f, i) => { if (f.enabled) flashOn[i]++; });
    if (p.frame === 124) {
      const shown = under.children.filter(s => s.visible && s.position);
      assert.ok(shown.length > 0);
      assert.ok(shown.some(s => s.alpha > 0 && s.alpha < 1), 'authored crater/accent opacity reaches the sprites');
      for (const s of shown) assert.ok(Math.abs(s.position.x - 400) < 600 && Math.abs(s.position.y - 300) < 600);
    }
  }
  assert.ok(trailBefore, 'ribbon visible during the descent'); assert.ok(!trailDuring, 'ribbon hidden from impact');
  assert.deepEqual(flashOn, [1, 1, 1], 'each target is white for exactly one display frame');
  const impact = events.find(e => e.type === 'impact'), release = events.find(e => e.type === 'release');
  assert.equal(impact.x, 400); assert.equal(impact.y, 300);
  assert.equal(release.tMs - impact.tMs, 150);
  assert.deepEqual(events.filter(e => e.type === 'flash').map(e => e.target), [0, 1, 2]);
  assert.equal(events.at(-1).type, 'end');
  assert.ok(over.children.length > 1, 'weapon over the actors, plus the ribbon');
  p.destroy();
  assert.ok(targets.every(t => t.filters === null), 'destroy detaches the flash filters');
  const prior = { label: 'host filter' }, keep = [{ filters: [prior] }, { filters: null }, { filters: null }];
  play(() => {}, keep).p.destroy();
  assert.deepEqual(keep[0].filters, [prior]);
});

test('SFX: staged lenhon-sfx/1 manifest honours -14 LUFS, -1 dBTP, onset < 5 ms; files match sha256', () => {
  const m = json('sfx/sfx-manifest.json');
  rt.validateSfxManifest(m);
  assert.deepEqual(m.cues.map(c => [c.id, c.soundId]), [['buildup', 0], ['telegraph', 1], ['hold', 2], ['impact', 3], ['embers', 4]]);
  const hold = m.cues.find(c => c.id === 'hold');
  assert.ok(Math.abs(hold.durationMs - 150) < 0.5, 'hold fills the 150 ms freeze');
  for (const c of m.cues) for (const f of Object.values(c.files)) {
    assert.equal(createHash('sha256').update(readFileSync(`${DIR}/sfx/${f.file}`)).digest('hex'), f.sha256, f.file);
    assert.ok(f.onsetMs < 5 && f.truePeakDb < -1 && Math.abs(f.lufs + 14) <= 0.5, f.file);
  }
  const bad = structuredClone(m); bad.cues[0].onset_tolerance_ms = 5;
  assert.throws(() => rt.validateSfxManifest(bad), /onset_tolerance_ms/);
  const loud = structuredClone(m); loud.cues[1].files.wav.truePeakDb = -0.5;
  assert.throws(() => rt.validateSfxManifest(loud), /true peak/);
  const dup = structuredClone(m); dup.cues[1].soundId = 0;
  assert.throws(() => rt.validateSfxManifest(dup), /soundIds/);
});

test('A15 WebKit schedule: trigger = visual - sync_anchor_ms + 19.44 ms', () => {
  assert.equal(rt.INK_A15_SUBMIT_AFTER_OUTPUT_MS, 19.44);
  const c = new rt.ClimaxClock(rt.decodeClimaxHeading(json('heading-000.json'), cells)), ev = rt.climaxSfxEvents(c);
  assert.equal(ev.impact, c.impactMs); assert.equal(ev.hold, c.impactMs); assert.equal(ev.embers, c.impactMs + 150);
  assert.ok(ev.buildup < ev.telegraph && ev.telegraph < ev.impact);
  assert.ok(Math.abs(rt.triggerAudioTimestampMs(ev.impact, 0) - (c.impactMs + 19.44)) < 1e-9);
  assert.ok(Math.abs(rt.triggerAudioTimestampMs(1000, 12.5) - 1006.94) < 1e-9);
  assert.equal(rt.triggerAudioTimestampMs(1000, 12.5, 0), 987.5);
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
  const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  assert.ok(rt.isWebKitAudioClock(safari) && rt.isWebKitAudioClock(mac) && !rt.isWebKitAudioClock(chrome));
});

test('A15 schedule through the pooled voices: each cue at origin + (visual - sync_anchor_ms + 19.44) / 1000, identical every cast', async () => {
  const m = json('sfx/sfx-manifest.json'), events = [];
  const param = lane => ({ setValueAtTime: (v, t) => events.push({ lane, id: (v - 1) % 1024, t }), cancelScheduledValues() {} });
  globalThis.AudioWorkletNode = class { constructor() { this.parameters = new Map([0, 1, 2, 3].map(i => ['trigger' + i, param(i)])); this.port = { postMessage() {} }; } connect() {} disconnect() {} };
  const realFetch = globalThis.fetch, hadLocation = 'location' in globalThis;
  if (!hadLocation) globalThis.location = { href: 'http://local/' };
  globalThis.fetch = async u => {
    const b = readFileSync(decodeURIComponent(new URL(u).pathname.slice(1)));
    return { ok: true, status: 200, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  const decoded = [];
  const ctx = { sampleRate: 48000, currentTime: 0, destination: {}, audioWorklet: { addModule: async () => {} },
    decodeAudioData: async bytes => { decoded.push(bytes.byteLength); return { sampleRate: 48000, length: 4800, getChannelData: () => new Float32Array(4800) }; } };
  try {
    const pool = await rt.SfxBufferPool.load(ctx, `http://local/${DIR}/sfx/sfx-manifest.json`, { format: 'wav' });
    assert.equal(pool.size, 5); assert.equal(decoded.length, 5, 'every cue decoded once, at load');
    const voices = await rt.SfxVoices.create(ctx, pool);
    const clock = new rt.ClimaxClock(rt.decodeClimaxHeading(json('heading-000.json'), cells)), ev = rt.climaxSfxEvents(clock), origin = 3.25;
    const order = ['buildup', 'telegraph', 'impact', 'hold', 'embers'];
    const cast = () => { for (const id of order) voices.triggerAtVisual(pool.ids[id], ev[id], origin); return events.splice(0); };
    const first = cast();
    assert.deepEqual(first.map(e => e.id), order.map(id => pool.ids[id]));
    for (const e of first) {
      const cue = m.cues[e.id], want = origin + (ev[cue.id] - cue.sync_anchor_ms + 19.44) / 1000;
      assert.ok(Math.abs(e.t - want) < 1e-12, `${cue.id}: ${e.t} vs ${want}`);
    }
    const impact = first[2], hold = first[3];
    assert.ok(impact.t === hold.t && impact.lane !== hold.lane, 'impact and hold share a timestamp on separate lanes');
    for (let k = 0; k < 50; k++) assert.deepEqual(cast().map(e => [e.id, e.t]), first.map(e => [e.id, e.t]));
    assert.equal(decoded.length, 5, 'casts never decode again');
    voices.triggerAtVisual(pool.ids.impact, 1000, 0, 0);
    assert.equal(events.pop().t, (1000 - m.cues[pool.ids.impact].sync_anchor_ms) / 1000, 'non-WebKit offset 0');
  } finally {
    globalThis.fetch = realFetch; delete globalThis.AudioWorkletNode;
    if (!hadLocation) delete globalThis.location;
  }
});

test('cast mix: impact + hold at contact and embers at release sum below -1 dBTP with the manifest mixDb', () => {
  const m = json('sfx/sfx-manifest.json');
  const ev = rt.climaxSfxEvents(new rt.ClimaxClock(rt.decodeClimaxHeading(json('heading-000.json'), cells)));
  const wav = f => { const b = readFileSync(`${DIR}/sfx/${f}`); let o = 12; while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
    assert.equal(b.readUInt16LE(20), 3, 'float32 WAV'); return new Float32Array(b.buffer.slice(b.byteOffset + o + 8, b.byteOffset + o + 8 + b.readUInt32LE(o + 4))); };
  const t0 = Math.min(...Object.values(ev)), mix = new Float32Array(Math.ceil((Math.max(...Object.values(ev)) - t0) * 48) + 48000 * 2);
  for (const c of m.cues) {
    const f = c.files.wav, pcm = wav(f.file), on = Math.round(f.onsetMs * 48), g = 10 ** (c.mixDb / 20);
    const at = Math.round((ev[c.id] - c.sync_anchor_ms - t0) * 48);
    for (let i = on; i < pcm.length; i++) mix[at + i - on] += pcm[i] * g;
  }
  // True peak as in BS.1770: 4x oversampling (48-tap Hann-windowed sinc per phase), then the largest magnitude.
  let peak = 0;
  for (let ph = 0; ph < 4; ph++) {
    const k = new Float64Array(48);
    for (let j = 0; j < 48; j++) { const x = j - 23.5 - ph / 4 + 0.5, w = 0.5 + 0.5 * Math.cos(Math.PI * x / 24); k[j] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; }
    for (let i = 24; i < mix.length - 24; i++) { let s = 0; for (let j = 0; j < 48; j++) s += mix[i - 23 + j] * k[j]; if (Math.abs(s) > peak) peak = Math.abs(s); }
  }
  const tp = 20 * Math.log10(peak);
  assert.ok(tp < -1, `cast mix true peak ${tp.toFixed(2)} dBTP`);
});

test('an event handler may destroy the playback: the update returns false instead of drawing freed sprites', () => {
  for (const when of ['impact', 'release', 'flash', 'end']) {
    let p; ({ p } = play(e => { if (e.type === when) p.destroy(); }, [{ filters: null }, { filters: null }, { filters: null }]));
    let t = 0, alive = true;
    assert.doesNotThrow(() => { while ((alive = p.update(t)) && t < 20000) t += 1000 / 60; }, when);
    assert.equal(alive, false, when); assert.equal(p.update(t + 16), false, `${when} after destroy`);
  }
});
