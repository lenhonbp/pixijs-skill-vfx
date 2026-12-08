// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Compatibility of the published instanced packs (showcase/src/instanced-catalog.json) with runtime/src/instanced.ts.
// Reads the containers from INSTANCED_DIR when set (an unpacked release), else from the immutable CDN release itself.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['runtime/src/instanced.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'no-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export class Container {} export class Sprite {} export class Texture {} export class Rectangle {} export class Matrix { set() {} } export const VERSION = "8.0.0";', loader: 'js' }));
  } }],
});
const rt = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const stageModule = await build({entryPoints: ['showcase/src/sword-stage.ts'], bundle: true, write: false, format: 'esm', platform: 'node'});
const stage = await import(`data:text/javascript;base64,${Buffer.from(stageModule.outputFiles[0].contents).toString('base64')}`);
const catalog = JSON.parse(readFileSync('showcase/src/instanced-catalog.json', 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function fetchFile(entry, file) {
  if (process.env.INSTANCED_DIR) return new Uint8Array(readFileSync(join(process.env.INSTANCED_DIR, file)));
  const url = `${entry.base.replace(/\/+$/, '')}/${entry.release}/${file}`, response = await fetch(url);
  assert.ok(response.ok, `${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
const buffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

// Compare the release receipt against the actual transform rows. This is local accent area, not total overdraw.
function measuredAccent(m, track) {
  const receipt = m.overdraw.localAccent;
  const byCell = Array.isArray(receipt.accentCells);
  assert.ok(byCell || Array.isArray(receipt.includedLayers), 'release is missing an auditable accent classification');
  const allowed = new Set(byCell ? receipt.accentCells : receipt.includedLayers);
  const layers = new Set(byCell ? Object.keys(receipt.accentLayerPeakPx2) : receipt.includedLayers);
  let peak = 0;
  for (let f = 0; f < track.frameCount; f++) {
    let sum = 0;
    for (const p of [track.local, track.viewport]) {
      for (let r = p.offsets[f]; r < p.offsets[f + 1]; r++) {
        const i = r * rt.QUAD_FLOATS, b = r * rt.QUAD_BYTES;
        const layer = m.layers[p.bytes[b + 1]];
        assert.ok(layer !== undefined);
        if (byCell && allowed.has(m.cells[p.bytes[b + 3]].id)) {
          assert.equal(p, track.local, 'accent cell on the viewport track');
          assert.ok(layers.has(layer), 'accent cell bypasses the local accent measurement');
        } else if (byCell) continue;
        if (p !== track.local || !layers.has(layer)) continue;
        const q = p.floats;
        sum += Math.abs(q[i + 2] * q[i + 5] - q[i + 3] * q[i + 4]);
      }
    }
    peak = Math.max(peak, sum);
  }
  return Math.ceil(peak);
}

test('every catalog product names an instanced pack and the reverse', () => {
  assert.deepEqual(catalog.products.map(p => p.packId).sort(), catalog.packs.map(p => p.id).sort());
  for (const p of catalog.packs) {
    assert.equal(p.format, rt.INSTANCED_FORMAT);
    assert.match(p.base, /^https:\/\/[^\s?#]+$/);
    assert.match(p.release, /^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/);
  }
});

for (const entry of catalog.packs) {
  const directions = [0, ...Object.keys(entry.directions).map(Number)];
  const variant = d => d ? entry.directions[d] : entry;
  test(`${entry.id}: all ${directions.length} directions decode as one instanced asset`, async () => {
    assert.deepEqual(directions, [0, 45, 90, 135, 180, 225, 270, 315]);
    let head;
    for (const d of directions) {
      const v = variant(d), bytes = await fetchFile(entry, v.file);
      assert.equal(bytes.length, v.bytes, `${v.file} size`);
      assert.equal(sha(bytes), v.sha256, `${v.file} checksum`);
      const { manifest: m, sheets } = rt.readInstancedContainer(buffer(bytes));
      assert.equal(m.direction, d);
      head ??= m;
      assert.equal(m.id, entry.assetId);
      assert.equal(m.version, rt.INSTANCED_VERSION);
      assert.ok(v.bytes <= 1_500_000, 'mobile container exceeds 1.5 MB');
      assert.ok(rt.instancedDecodedTextureBytes(m) < 45_000_000, 'mobile decoded RGBA8 must be under 45 MB/direction');
      assert.equal(m.overdraw.localAccentWithinCap, true);
      assert.ok(m.overdraw.localAccentPeakPx2 < m.overdraw.capPx2 && m.overdraw.capPx2 <= 8358);
      assert.equal(m.overdraw.localAccent.excluded.accentRows, 0);
      assert.equal(m.frameCount, entry.frameCount);
      assert.equal(m.durationMs, entry.durationMs);
      assert.deepEqual(m.textures, head.textures, 'directions share one atlas');
      assert.deepEqual(m.cells, head.cells);
      assert.equal(m.impact.contactMs, entry.contactMs);
      for (const t of m.textures) assert.equal(sha(sheets.get(t.sheet)), t.sha256, t.sheet);
      const trackBytes = sheets.get(m.track.sheet);
      assert.equal(sha(trackBytes), m.track.sha256);
      const track = rt.decodeTrack(trackBytes);
      assert.equal(track.frameCount, m.frameCount);
      const accentArea = measuredAccent(m, track);
      assert.equal(accentArea, m.overdraw.localAccentPeakPx2);
      assert.ok(accentArea < 8358);
      assert.ok(Math.abs(track.tMs[0]) < 1e-6 && track.tMs[track.frameCount - 1] < m.durationMs);
      // Anchors: caster and target feet are the manifest's target offset apart; the viewport centre is the bake surface centre.
      const [caster, target] = m.anchors.reference;
      assert.ok(Math.abs(target[0] - caster[0] - m.target.x) < 1e-6 && Math.abs(target[1] - caster[1] - m.target.y) < 1e-6);
      const used = new Set();
      for (const [part, peak] of [[track.local, m.local.peakQuads], [track.viewport, m.viewport.peakQuads]]) {
        let most = 0;
        for (let f = 0; f < track.frameCount; f++) most = Math.max(most, part.offsets[f + 1] - part.offsets[f]);
        assert.equal(most, peak, 'peakQuads is the heaviest frame');
        for (let r = 0; r < part.rows; r++) {
          const b = r * rt.QUAD_BYTES, q = part.floats.subarray(r * rt.QUAD_FLOATS, (r + 1) * rt.QUAD_FLOATS);
          assert.ok(part.bytes[b] < rt.INSTANCED_ANCHORS.length && part.bytes[b + 3] < m.cells.length);
          assert.ok(q.every(Number.isFinite) && q[10] >= 0 && q[10] <= 1);
          for (const uv of q.subarray(6, 10)) assert.ok(uv >= -1e-4 && uv <= 1 + 1e-4);
          used.add(m.layers[part.bytes[b + 1]]);
        }
      }
      assert.ok(track.viewport.rows > 0 && [...track.viewport.bytes].filter((_, i) => i % 4 === 0).every(a => a === rt.VIEWPORT_ANCHOR), 'viewport rows use the viewport anchor');
      assert.ok(used.has('fullscreenVignette') && used.has('caster') && used.has('shockwaveImpact') && used.has('fragments'), [...used].join());
      // Runtime hit-stop: the contact frame holds for the audio clock's hold, then the timeline resumes late.
      const contact = rt.contactFrameOf(track, m.impact.contactMs, m.durationMs), hold = rt.resolveInstancedHitStop(m, entry.hitStopMs);
      assert.equal(hold, entry.hitStopMs);
      assert.equal(m.impact.damageTick.frame, contact);
      assert.equal(m.impact.flash.frame, m.impact.shake.frame);
      assert.equal(m.impact.events.filter(e => e.event === 'damage').length, 1);
      assert.equal(m.audio.clock.runtimeMs, m.durationMs + hold);
      if (entry.id === 'cu-kiem') {
        const rig = stage.swordStageOf({ manifest: m, track });
        assert.ok(rig, 'each native direction has a complete crown tip track');
        assert.ok(Math.abs(Math.hypot(m.target.x, m.target.y / Math.sqrt(1 / 3)) - entry.stageRange) < 1e-6);
        const pose = stage.swordStagePose();
        stage.sampleSwordStage(pose, rig, 27, 900, false);
        assert.equal(pose.lift, 18);
        stage.sampleSwordStage(pose, rig, 90, 3000, false);
        assert.equal(pose.targetScale, 1);
        assert.ok(Math.abs(pose.targetX) < 11);
        assert.equal(pose.flash, .45);
        stage.sampleSwordStage(pose, rig, contact, m.impact.contactMs, true);
        assert.ok(pose.targetScale < .21);
        assert.equal(pose.flash, .9);
        assert.equal(pose.shakeX, track.shake[contact * 2]);
        stage.sampleSwordStage(pose, rig, 160, 5350, false);
        assert.equal(pose.targetScale, 1);
        assert.equal(pose.lift, 0);
        assert.equal(pose.flash, 0);
      }
      assert.equal(contact, m.impact.contactFrame ?? contact);
      assert.equal(rt.hitStopFrameAt(track, m.impact.contactMs - 1, m.impact.contactMs, hold, m.durationMs), contact - 1);
      assert.equal(rt.hitStopFrameAt(track, m.impact.contactMs + hold - 1, m.impact.contactMs, hold, m.durationMs), contact);
      assert.equal(rt.hitStopFrameAt(track, m.durationMs + hold, m.impact.contactMs, hold, m.durationMs), track.frameCount);
    }
  });
}

// Cự Kiếm authoring contract (Factory assets/ultimate-sword-domain/src/stream.ts, verified-6s): the caster seal is centred
// on the caster feet, the Greatsword tip lands on the target feet at the impact frame, and the FRONT-band orbit blades
// and tracers draw after the actors. Release 2026-12-04-cu-kiem-43e34a69 was baked from staging-crown-phone-v1/raw, whose
// rows are scaled 0.9 about the viewport centre while its anchors are not, and whose v2 rows carry no actor band, so it
// fails every clause; it stays a TODO until the catalog names a rebaked release (docs/showcase-migration.md).
const CU_KIEM_OFF_ANCHOR = '2026-12-04-cu-kiem-43e34a69';
for (const entry of catalog.packs.filter(p => p.id === 'cu-kiem')) {
  const todo = entry.release === CU_KIEM_OFF_ANCHOR && 'published geometry is off-anchor and has no after-actor band; needs a Factory rebake';
  test('cu-kiem: seal, sword tip and orbit band follow the authored anchors', { todo }, async () => {
    const errors = [];
    for (const d of [0, ...Object.keys(entry.directions).map(Number)]) {
      const v = d ? entry.directions[d] : entry, { manifest: m, sheets } = rt.readInstancedContainer(buffer(await fetchFile(entry, v.file)));
      const track = rt.decodeTrack(sheets.get(m.track.sheet)), part = track.local, cell = id => m.cells.findIndex(c => c.id === id);
      const seal = cell('seal'), steel = cell('steel');
      let sealAt, frontBlades = 0;
      for (let r = 0; r < part.rows; r++) {
        const b = r * rt.QUAD_BYTES, q = part.floats.subarray(r * rt.QUAD_FLOATS);
        if (part.bytes[b] !== 0) continue;
        if (!sealAt && part.bytes[b + 3] === seal) sealAt = [q[0] + (q[2] + q[4]) / 2, q[1] + (q[3] + q[5]) / 2];
        if (part.bytes[b + 3] === steel && part.bytes[b + 2] & rt.FLAG_AFTER_ACTORS) frontBlades++;
      }
      const rig = stage.swordStageOf({ manifest: m, track }), i = (m.impact.contactFrame - rig.first) * 2, tip = [rig.tips[i], rig.tips[i + 1]];
      const off = ([x, y]) => `(${x.toFixed(2)}, ${y.toFixed(2)})`;
      if (!sealAt || Math.hypot(...sealAt) > .5) errors.push(`${d}°: seal centre ${sealAt && off(sealAt)} from caster feet`);
      if (Math.hypot(...tip) > 1) errors.push(`${d}°: contact sword tip ${off(tip)} from target feet`);
      if (!frontBlades) errors.push(`${d}°: no orbit blade row draws after the actors (rowsAfterActors ${m.local.rowsAfterActors})`);
    }
    assert.deepEqual(errors, []);
  });
}

test('the published audio stems match the catalog and the pack clock', async () => {
  for (const entry of catalog.packs) {
    const meta = JSON.parse(Buffer.from(await fetchFile(entry, entry.audio.metadata)).toString('utf8'));
    assert.equal(meta.assetId, entry.assetId);
    assert.equal(meta.clock.impactMs, entry.contactMs);
    assert.equal(meta.clock.holdMs, entry.hitStopMs);
    assert.equal(meta.clock.runtimeMs, entry.durationMs + entry.hitStopMs);
    for (const f of [...entry.audio.stems, entry.audio.foley, ...entry.extras]) {
      const bytes = await fetchFile(entry, f.file);
      assert.equal(bytes.length, f.bytes, f.file);
      assert.equal(sha(bytes), f.sha256, f.file);
    }
  }
});

test('decoder rejects damaged containers and tracks', () => {
  const header = new Uint8Array([76, 86, 70, 88, 2, 0, 0, 0]);
  assert.throws(() => rt.readInstancedContainer(header.buffer), /Invalid LVFX header/);
  assert.throws(() => rt.validateInstanced({ format: 'lenhon-vfx', version: 1 }), /format/);
  const track = new Uint8Array(24); track.set([76, 86, 81, 84, 1]);
  assert.throws(() => rt.decodeTrack(track), /LVQT v2/);
  track[4] = 2; new DataView(track.buffer).setUint32(8, 1, true);
  assert.throws(() => rt.decodeTrack(track), /truncated/);
});

test('exact manifest version, no double freeze, and declared runtime hold range', () => {
  assert.throws(() => rt.validateInstanced({ format: rt.INSTANCED_FORMAT, version: 4 }), /unsupported version 4/);
  const baked = { impact: { contactMs: 4000, hitStopMs: 120, hitStopBaked: true } };
  const live = { impact: { contactMs: 4000, hitStopBaked: false, runtimeHitStopMs: [120, 250] } };
  assert.equal(rt.resolveInstancedHitStop(baked), 0);
  assert.throws(() => rt.resolveInstancedHitStop(baked, 120), /already contains/);
  assert.throws(() => rt.resolveInstancedHitStop(live, 119), /120-250/);
  assert.throws(() => rt.resolveInstancedHitStop({}, 120), /impact marker/);
  assert.equal(rt.resolveInstancedHitStop(live, 120), 120);
});

test('LVQT header sizing and first keyframe checks reject broken tracks', () => {
  const b = new Uint8Array(56); b.set([76, 86, 81, 84, 2]);
  const v = new DataView(b.buffer); v.setUint32(8, 1, true);
  assert.equal(rt.decodeTrack(b).frameCount, 1);
  v.setUint32(20, 1, true);
  assert.throws(() => rt.decodeTrack(b), /header\/size/);
  v.setUint32(20, 0, true);
  v.setFloat64(24, NaN, true);
  assert.throws(() => rt.decodeTrack(b), /start at zero/);
  v.setFloat64(24, 0, true);
  v.setFloat32(48, Infinity, true);
  assert.throws(() => rt.decodeTrack(b), /shake is not finite/);
});
