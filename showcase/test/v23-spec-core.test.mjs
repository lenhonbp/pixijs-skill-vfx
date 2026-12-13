// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['showcase/src/v23-spec-core.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
const core = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);

const stagedCatalog = JSON.parse(readFileSync('showcase/src/staged-catalog.json', 'utf8'));
const specPacks = stagedCatalog.packs.filter(p => typeof p.spec === 'string' && p.spec.length > 0);

test('all V23 spec-backed staged packs exist on disk with matching byte size and SHA-256', () => {
  assert.ok(specPacks.length >= 1, 'at least one V23 spec-backed staged pack is declared');
  for (const pack of specPacks) {
    assert.ok(Array.isArray(pack.files) && pack.files.length >= 1);
    let totalBytes = 0;
    for (const entry of pack.files) {
      const fullPath = resolve('staging', entry.file);
      assert.ok(existsSync(fullPath), `missing staged file ${entry.file}`);
      const buf = readFileSync(fullPath);
      assert.equal(buf.length, entry.bytes, `${entry.file} byte count`);
      assert.equal(createHash('sha256').update(buf).digest('hex'), entry.sha256, `${entry.file} sha256`);
      totalBytes += buf.length;
    }
    assert.equal(pack.bytes, totalBytes, `${pack.id} total bytes`);
  }
});

test('V23 core evaluators run cleanly for every spec-backed staged pack', () => {
  for (const pack of specPacks) {
    const spec = JSON.parse(readFileSync(resolve('staging', pack.spec), 'utf8'));
    const timing = core.computeSpecTiming(spec);
    assert.ok(timing.totalDurationMs > 0);
    assert.ok(timing.impactMs >= 0 && timing.impactMs < timing.totalDurationMs);

    // 1. Depth sandwich pool ordering & alpha-gating
    const pool = new core.IsoDepthSandwichPool(spec.depthSandwich?.isoSort?.poolCapacity ?? 64);
    const hDebris = pool.acquire(100, 100, 0, core.LayerSlotRank.DEBRIS_OVERLAY);
    const hGround = pool.acquire(100, 100, 0, core.LayerSlotRank.GROUND_DECAL);
    const hFront = pool.acquire(100, 100, 50, core.LayerSlotRank.FRONT_VFX);
    const hRear = pool.acquire(100, 100, 50, core.LayerSlotRank.REAR_VFX);
    assert.equal(pool.sort(), 4);
    assert.deepEqual([...pool.sortedIndices.subarray(0, 4)], [hGround, hRear, hFront, hDebris]);
    pool.release(hFront);
    assert.equal(pool.alpha[hFront], 0);

    // 2. Camera director: hit-stop active during [impactMs, impactMs + hitStopMs), shake starts after
    const cam = core.createCameraDirectorState();
    core.evaluateCameraDirector(spec.cameraProfile, timing.impactMs + 1, timing.impactMs, 0, cam);
    if (timing.hitStopMs > 0) {
      assert.equal(cam[core.CameraDirectorField.HitStopActive], 1);
      assert.equal(cam[core.CameraDirectorField.ShakeOffsetY], 0);
      core.evaluateCameraDirector(spec.cameraProfile, timing.impactMs + timing.hitStopMs + 10, timing.impactMs, 0, cam);
      assert.equal(cam[core.CameraDirectorField.HitStopActive], 0);
    }

    // 3. Dynamic light buffer
    const lightBuf = new core.DynamicLightBuffer(16);
    const sockets = new Float32Array(12);
    const activeLights = core.evaluateLightEmitters(spec.lightEmitters, sockets, timing.impactMs + 10, lightBuf);
    assert.ok(activeLights >= 1);

    // 4. Procedural debris physics pool & ground bounce
    if (spec.proceduralDebris?.enabled) {
      const debris = new core.ProceduralDebrisPool(spec.proceduralDebris, spec.projection.yCompression);
      const idx = debris.spawn(0, 0, 10, 100, 50, 200, 0, 2, 0.5, 400, 0);
      assert.equal(idx, 0);
      for (let step = 0; step < 30; step++) debris.step(16.67);
      assert.equal(debris.activeCount, 0);
      assert.equal(debris.alpha[0], 0);
    }
  }
});
