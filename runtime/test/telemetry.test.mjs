// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Smoke test of the telemetry runner (runtime/test/telemetry.mjs) on the Node V8 host: a short run of the engine-core
// scenario must write a `lenhon-telemetry/1` report with every field CI and benchmark comparison read. It checks the
// shape and the control, not the numbers: a 600-frame window is too short to gate on.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('./telemetry.mjs', import.meta.url));

test('telemetry writes a lenhon-telemetry/1 report', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'telemetry-')), 'report.json');
  const r = spawnSync(process.execPath, [runner, 'engine-core', '--casts', '1', '--warmup', '600', '--frames', '600', '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const rep = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(rep.schema, 'lenhon-telemetry/1');
  for (const k of ['git', 'host', 'budgets', 'methodology', 'rows', 'pass']) assert.ok(k in rep, k);
  assert.equal(rep.budgets.vramBytes, 45_000_000);
  assert.equal(rep.rows.length, 1);
  const row = rep.rows[0];
  assert.equal(row.scenario, 'engine-core');
  assert.equal(row.casts, 1);
  for (const k of ['mean', 'p50', 'p95', 'p99', 'max', 'over16_7ms', 'over33_3ms']) assert.equal(typeof row.frameTimeMs[k], 'number', k);
  for (const k of ['beforeBytes', 'afterBytes', 'deltaBytes', 'deltaPerFrame', 'retainedDeltaBytes']) assert.equal(typeof row.heap[k], 'number', k);
  for (const k of ['events', 'minor', 'major', 'totalMs', 'maxMs']) assert.equal(typeof row.gc[k], 'number', k);
  assert.ok(row.alloc.controlOk, 'control allocation must be seen');
  assert.ok(row.alloc.gatedFiles.some(f => f.includes('runtime/src/core/')), 'core modules are gated');
  assert.equal(typeof row.stats.vramPeakBytes, 'number');
  assert.ok(row.stats.vramPeakBytes < 45_000_000);
});
