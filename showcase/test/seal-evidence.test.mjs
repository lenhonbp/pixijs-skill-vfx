// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Proof-first seals: a catalog seal may claim only what a checked-in measurement shows.
// - "A15 Verified" needs a telemetry JSON measured on an iPhone 13 mini (A15) in Safari, checked into telemetry/a15/<id>.json.
//   None exists yet, so no seal may say it; the seal says "A15 Hardware Telemetry Pending" instead.
// - "Chromium Zero-GC Verified" needs the product's own Chromium zero-GC benchmark to read **Result: PASS**.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const catalogs = ['showcase/src/instanced-catalog.json', 'showcase/src/next-gen-catalog.json', 'showcase/src/staged-catalog.json'];
const packs = catalogs.flatMap(file => JSON.parse(readFileSync(file, 'utf8')).packs.map(p => ({ ...p, file })));
/** The Chromium benchmark of the code each sealed product runs in the store. */
const BENCHMARK = { 'cu-kiem': 'benchmarks/zero-gc-instanced.md', 'van-kiem-tram-ma': 'benchmarks/zero-gc-van-kiem.md' };
const PENDING = 'A15 Hardware Telemetry Pending';
const seal = name => /\[([^\]]+)\]\s*$/u.exec(name)?.[1] ?? '';

/** A telemetry JSON counts only when it names the device, chip and browser and records a pass. */
function a15Telemetry(id) {
  const file = `telemetry/a15/${id}.json`;
  if (!existsSync(file)) return null;
  const t = JSON.parse(readFileSync(file, 'utf8'));
  return /iPhone 13 mini/.test(t.device ?? '') && t.chip === 'A15' && /Safari/.test(t.browser ?? '') && t.passed === true ? t : null;
}

test('no seal claims "A15 Verified" without an A15 Safari telemetry JSON', () => {
  for (const p of packs) for (const lang of ['en', 'vi']) {
    if (/A15 Verified/.test(seal(p.name[lang]))) assert.ok(a15Telemetry(p.id), `${p.file} ${p.id} (${lang}): "A15 Verified" without telemetry/a15/${p.id}.json`);
    if (seal(p.name[lang]) && !a15Telemetry(p.id)) assert.ok(seal(p.name[lang]).includes(PENDING), `${p.file} ${p.id} (${lang}): a seal must say "${PENDING}" until the A15 JSON exists`);
  }
});

test('"Chromium Zero-GC Verified" only while the product\'s own Chromium benchmark passes', () => {
  for (const p of packs) for (const lang of ['en', 'vi']) {
    if (!/Chromium Zero-GC Verified/.test(seal(p.name[lang]))) continue;
    const bench = BENCHMARK[p.id];
    assert.ok(bench && existsSync(bench), `${p.id}: no Chromium zero-GC benchmark mapped`);
    const text = readFileSync(bench, 'utf8');
    assert.match(text, /Chromium/, `${bench} is not a Chromium run`);
    assert.match(text, /\*\*Result: PASS/, `${p.id} (${lang}): "Chromium Zero-GC Verified" while ${bench} does not read Result: PASS`);
  }
});

test('the English seal is used word for word in both languages', () => {
  for (const p of packs) assert.equal(seal(p.name.en), seal(p.name.vi), p.id);
});
