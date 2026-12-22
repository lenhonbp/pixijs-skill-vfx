// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Shake waits for the hit-stop to end. Drives the real VfxPlayer without a browser (a pack with cues and no sheets) at 60 and
// 120 Hz and checks the camera on every frame. Run: npm run check:shake
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), 'shake-hit-stop-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const lib = join(tmp, 'runtime.mjs');
await build({
  stdin: { resolveDir: root, contents: "export { VfxPlayer } from './runtime/src/index'; export { Container } from 'pixi.js';" },
  bundle: true, format: 'esm', platform: 'node', outfile: lib, logLevel: 'error',
});
globalThis.document ??= { baseURI: 'http://localhost/' };
const { VfxPlayer, Container } = await import(pathToFileURL(lib).href);

const HIT = 50, FREEZE = 100;
/** A cubic 8 px / 180 ms shake as packs carry it: six linear pieces, 30 ms apart. */
const PIECES = [[0, 8, 71], [30, 4.63, 82], [60, 2.37, 97], [90, 1, 123], [120, 0.3, 208], [150, 0.04, 30]];
const pieces = first => PIECES.map(([dt, amp, ms], i) => ({ t: HIT + dt, type: 'shake', amp, ms: i ? ms : first }));
const stop = { t: HIT, type: 'hitstop', ms: FREEZE };
const manifest = cues => ({
  format: 'lenhon-vfx', version: 1, id: 'cues', element: 'fire', durationMs: 1000, fps: 1, frameCount: 1, scale: 1,
  origin: { x: 0, y: 0 }, target: { x: 360, y: 0 }, anchor: 'caster',
  layers: [{ name: 'base', blend: 'normal', sheets: [], frames: [null] }], cues,
});
async function player(cues, options = {}) {
  const camera = new Container();
  camera.position.set(100, 50);
  globalThis.fetch = async () => ({ ok: true, json: async () => manifest(cues) });
  const vfx = await VfxPlayer.create({ stage: new Container(), renderer: { name: 'none' }, ticker: { add() {}, remove() {} } }, { packs: ['/cues.json'], hitstop: true, shake: { target: camera }, ...options });
  return { vfx, camera };
}
/** Distance of the camera from its rest position; adding and removing the shake leaves float residue far below a pixel. */
const offset = camera => { const d = Math.hypot(camera.x - 100, camera.y - 50); return d < 1e-6 ? 0 : d; };
/** Plays the pack and returns, per frame, the real time, whether pack time stood still, and the camera offset. */
async function record(cues, hz, options, play) {
  const { vfx, camera } = await player(cues, options), dt = 1000 / hz, out = [];
  const h = vfx.play('cues', { from: { x: 0, y: 0 }, to: { x: 360, y: 0 }, parent: new Container(), ...play });
  for (let i = 1; i * dt <= 700; i++) {
    const before = h.elapsedMs;
    vfx.update(dt);
    out.push({ t: i * dt, held: h.elapsedMs - before < 1e-6, off: offset(camera) });
  }
  assert.ok(Math.abs(camera.x - 100) < 1e-9 && Math.abs(camera.y - 50) < 1e-9, 'the camera is back where it was');
  vfx.destroy();
  return out;
}
const hitFrame = dt => Math.ceil(HIT / dt - 1e-9) * dt;

const cases = {
  'hitstop then shake': [stop, { t: HIT, type: 'shake', amp: 6, ms: 200 }],
  'shake then hitstop (the order of the released packs)': [{ t: HIT, type: 'shake', amp: 6, ms: 200 }, stop],
};
for (const hz of [60, 120]) for (const [name, cues] of Object.entries(cases)) {
  test(`${hz} Hz, ${name}: still for the whole freeze, then the full 200 ms`, async () => {
    const dt = 1000 / hz, frames = await record(cues, hz), held = frames.filter(f => f.held), moving = frames.filter(f => f.off > 0);
    assert.ok(held.length >= Math.floor(FREEZE / dt), `${held.length} frozen frames`);
    assert.ok(held.every(f => f.off === 0), 'the camera moved during the hit-stop');
    const end = hitFrame(dt) + FREEZE;
    assert.ok(moving[0].t > end - 1e-6 && moving[0].t <= end + dt + 1e-6, `shake starts at ${moving[0].t} ms, the freeze ends at ${end} ms`);
    const last = moving.at(-1).t;
    assert.ok(last > end + 200 - 2 * dt && last <= end + 200 + 1e-6, `shake ends at ${last} ms`);
  });
  test(`${hz} Hz, ${name}: with hit-stop off the shake starts at once`, async () => {
    const dt = 1000 / hz, [first] = (await record(cues, hz, { hitstop: false })).filter(f => f.off > 0);
    assert.ok(first.t <= hitFrame(dt) + dt + 1e-6);
  });
}

test('a pack whose first piece was stretched over the freeze differs only in the first 30 ms of its shake', async () => {
  // Packs baked before this rule carry 309 ms (71 + the freeze) in the first piece.
  for (const hz of [60, 120]) {
    const [old, now] = await Promise.all([309, 71].map(first => record([stop, ...pieces(first)], hz)));
    assert.ok(old.filter(f => f.held).every(f => f.off === 0));
    assert.ok(old.every(f => f.off <= 8 * Math.SQRT2));   // 8 px on each axis
    const differs = old.map((f, i) => [f.t, Math.abs(f.off - now[i].off)]).filter(([, d]) => d > 1e-9);
    const end = hitFrame(1000 / hz) + FREEZE;
    assert.ok(differs.every(([t]) => t > end && t <= end + 30 + 1000 / hz), 'only the first 30 ms of the shake differ');
  }
});

test('the contact kick of a juiced play still lands on contact; only the shake waits', async () => {
  const cues = [{ t: HIT, type: 'hit' }, ...cases['hitstop then shake']], target = Object.assign(new Container(), { x: 360, y: 0 });
  const kicked = await record(cues, 60, {}, { hitstop: true, target, flash: false });
  assert.ok(kicked.find(f => f.off > 0).t <= hitFrame(1000 / 60) + 1e-6);
  const plain = await record(cues, 60, {}, { hitstop: true, target, flash: false, impulse: false });
  assert.ok(plain.filter(f => f.held).every(f => f.off === 0));
});
