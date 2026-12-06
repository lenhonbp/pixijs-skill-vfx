// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const helper = fileURLToPath(new URL('../src/qa-tram-audio.ts', import.meta.url));
const built = await build({ entryPoints: [helper], write: false, bundle: true, format: 'esm', platform: 'node' });
const qa = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].contents).toString('base64'));

const near = (a, b, d = 1e-8) => assert.ok(Math.abs(a - b) < d, `${a} != ${b}`);
test('studio correction applies once on iOS and not to the browser output delay', () => {
  const anchor = qa.TRAM_STEM_SYNC_ANCHOR_MS, contact = qa.TRAM_APPROVED_CONTACT_MS;
  const ios = qa.planTramAudio(10, contact, .041, true, anchor + .375);
  assert.equal(ios.mode, 'studio-ios-webkit');
  near(ios.scheduledAtSeconds, 10.01944);
  near(ios.visualOriginSeconds, 10);
  assert.equal(ios.browserOutputDelayMs, 0);
  near(ios.plannedOnsetErrorMs, .375);
  assert.equal(ios.plannedOnsetGate, 'pass');
  assert.equal(ios.physicalOutputVerified, false);
  const other = qa.planTramAudio(10, contact, .041, false, anchor + .375);
  near(other.scheduledAtSeconds, 10);
  near(other.visualOriginSeconds, 10.041);
  assert.equal(other.correctionMs, 0);
  near(other.plannedOnsetErrorMs, .375);
  assert.equal(qa.planTramAudio(10, contact, 0, true, anchor + 5.01).plannedOnsetGate, 'fail');
  assert.equal(qa.planTramAudio(10, contact, 0, true, null).plannedOnsetGate, 'unmeasured');
  assert.equal(qa.useStudioIOSClock('iPhone AppleWebKit/605.1 Mobile Safari/604.1', 5), true);
  assert.equal(qa.useStudioIOSClock('Macintosh AppleWebKit/605.1 Safari/604.1', 5), true);
  assert.equal(qa.useStudioIOSClock('Macintosh AppleWebKit/605.1 Safari/604.1', 0), false);
  assert.equal(qa.useStudioIOSClock('X11 AppleWebKit/537.36 Chrome/141 Safari/537.36', 0), false);
});

test('approved exported WAV: exact length/hash, measured onset within tolerance at 48 kHz', async () => {
  const base = new URL('../../staging/van-kiem-tram-ma/', import.meta.url);
  const meta = JSON.parse(await readFile(new URL('tram-ma-vang-nhe.json', base), 'utf8'));
  const wave = await readFile(new URL(meta.file, base));
  assert.equal(createHash('sha256').update(wave).digest('hex'), meta.sha256);
  assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wave.toString('ascii', 8, 12), 'WAVE');
  let data, rate;
  for (let cursor = 12; cursor + 8 <= wave.length;) {
    const len = wave.readUInt32LE(cursor + 4), id = wave.toString('ascii', cursor, cursor + 4);
    const start = cursor + 8, end = start + len;
    assert.ok(end <= wave.length);
    if (id === 'fmt ') {
      assert.equal(wave.readUInt16LE(start + 2), 1); // mono
      rate = wave.readUInt32LE(start + 4);
      assert.equal(wave.readUInt16LE(start + 14), 24);
    }
    if (id === 'data') data = wave.subarray(start, end);
    cursor = end + (len % 2);
  }
  assert.equal(rate, 48000);
  assert.equal(data.length / 3, 316800);
  const pcm = new Float32Array(data.length / 3);
  for (let i = 0; i < pcm.length; i++) pcm[i] = data.readIntLE(i * 3, 3) / 8388608;
  const onset = qa.measureTramDecodedOnsetMs(pcm, rate);
  near(onset - qa.TRAM_STEM_SYNC_ANCHOR_MS, .270833333333, 1e-7);
  near(meta.contactSample / 48, qa.TRAM_STEM_SYNC_ANCHOR_MS);
  near(meta.releaseSample / 48, qa.TRAM_APPROVED_RELEASE_MS);
  assert.equal(qa.planTramAudio(5, qa.TRAM_APPROVED_CONTACT_MS, .02, true, onset).plannedOnsetGate, 'pass');
});

test('valid hold setpoints lie inside authored bands; free-range values are rejected', () => {
  const presets = Object.values(qa.STUDIO_HIT_STOP_PRESETS);
  assert.deepEqual(presets.map(p => p.ms), [50,95,150]);
  for (const p of presets) {
    assert.ok(p.ms >= p.minMs && p.ms <= p.maxMs);
    assert.equal(qa.validateTramHoldMs(p.ms), p.ms);
  }
  assert.equal(qa.validateTramHoldMs(qa.TRAM_APPROVED_HOLD_MS), qa.TRAM_APPROVED_HOLD_MS);
  for (const bad of [0, 60, 133, 250, Infinity, NaN]) assert.throws(() => qa.validateTramHoldMs(bad));
});
