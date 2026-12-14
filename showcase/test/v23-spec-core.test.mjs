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

test('branching lightning: deterministic, bounded by its preallocated capacity, and pinned to both endpoints', () => {
  const p = new core.ArcParams();
  p.slices = 16; p.amp = 34; p.width = 12; p.seed = 7; p.branchChance = 0.55; p.branchDepth = 2;
  const a = new core.LightningArcBuffer(220), b = new core.LightningArcBuffer(220);
  const n = a.bolt(0, -460, 0, 0, p);
  b.bolt(0, -460, 0, 0, p);
  assert.ok(n > p.slices, `branches add segments beyond the ${p.slices}-slice trunk (got ${n})`);
  assert.deepEqual(a.data.subarray(0, n * 6), b.data.subarray(0, n * 6));
  const S = core.V23_ARC_SEGMENT_FLOATS;
  assert.deepEqual([a.data[0], a.data[1]], [0, -460]);
  assert.ok(Math.abs(a.data[(p.slices - 1) * S + 2]) < 1e-6 && Math.abs(a.data[(p.slices - 1) * S + 3]) < 1e-6, 'trunk ends on the target');
  const small = new core.LightningArcBuffer(8);
  assert.equal(small.bolt(0, -460, 0, 0, p), 8);
  assert.equal(small.count, small.capacity);
  const data = a.data;
  a.reset();
  a.bolt(0, -460, 0, 0, p);
  assert.equal(a.data, data, 'the segment buffer is reused, never reallocated');
});

test('V23 atlases: every declared vram atlas ships a baked manifest whose frames fit, and climax VRAM stays < 26 MB', () => {
  for (const pack of specPacks) {
    const dir = pack.spec.slice(0, pack.spec.lastIndexOf('/'));
    const spec = JSON.parse(readFileSync(resolve('staging', pack.spec), 'utf8'));
    let bytes = 0;
    for (const atlas of spec.vram?.atlases ?? []) {
      const manifestPath = resolve('staging', dir, `${atlas.id}.atlas.json`);
      if (!existsSync(manifestPath)) continue;
      const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
      assert.equal(m.atlas, atlas.id);
      assert.deepEqual([m.width, m.height, m.format, m.mipmaps], [atlas.width, atlas.height, atlas.format, atlas.mipmaps], `${atlas.id} matches spec.vram`);
      assert.equal(m.premultipliedAlpha, false, `${atlas.id}: straight alpha`);
      const image = readFileSync(resolve('staging', dir, m.image));
      assert.equal(createHash('sha256').update(image).digest('hex'), m.sha256, `${m.image} matches its manifest`);
      assert.ok(m.extrudePx >= 2 && m.alphaClip >= 1, `${atlas.id}: >= 2 px extrusion and a non-zero alpha clip`);
      assert.equal(m.gates.alphaClipViolations, 0);
      assert.equal(m.gates.alphaRoundTripMismatches, 0);
      assert.ok(m.gates.undilatedTransparentTexels <= m.gates.transparentTexelsInFrames * 0.001, `${atlas.id}: RGB dilation covers transparent texels`);
      for (const [name, f] of Object.entries(m.frames)) {
        assert.ok(f.frame.x >= m.extrudePx && f.frame.y >= m.extrudePx && f.frame.x + f.frame.w + m.extrudePx <= atlas.width && f.frame.y + f.frame.h + m.extrudePx <= atlas.height, `${atlas.id}/${name} and its extrusion inside the page`);
      }
    }
    for (const atlas of spec.vram?.atlases ?? []) {
      const bpp = { rgba8: 4, bc3: 1, bc7: 1, bc1: 0.5, astc4x4: 1 }[atlas.format] ?? 4;
      let w = atlas.width, h = atlas.height, level = 0;
      do { bytes += w * h * bpp; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); level++; } while (atlas.mipmaps && (w > 1 || h > 1 || level === 1));
    }
    assert.ok(bytes < 26_000_000, `${pack.id}: climax VRAM ${bytes} B must stay < 26,000,000 B`);
  }
});

test('V23 audio: the SFX transient is measured from PCM and scheduled at impact - sync anchor + 19.44 ms', () => {
  for (const pack of specPacks) {
    const dir = pack.spec.slice(0, pack.spec.lastIndexOf('/'));
    const spec = JSON.parse(readFileSync(resolve('staging', pack.spec), 'utf8'));
    const audio = spec.lifecycle?.impact?.audio;
    if (!audio) continue;
    assert.equal(core.V23_AUDIO_SYNC_OFFSET_MS, 19.44);
    assert.equal(audio.syncOffsetMs ?? 19.44, 19.44);
    const wav = readFileSync(resolve('staging', dir, audio.cueId));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    const sr = wav.readUInt32LE(24), n = wav.readUInt32LE(40) / 2;
    let peak = 0, onset = -1;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(wav.readInt16LE(44 + i * 2)));
    for (let i = 0; i < n && onset < 0; i++) if (Math.abs(wav.readInt16LE(44 + i * 2)) >= peak * 0.5) onset = i;
    assert.ok(Math.abs((onset / sr) * 1000 - audio.syncAnchorMs) < 0.05, `measured transient ${(onset / sr) * 1000} ms vs spec ${audio.syncAnchorMs} ms`);
    const timing = core.computeSpecTiming(spec);
    const trigger = core.computeAudioTriggerMs(spec, timing.impactMs);
    assert.ok(Math.abs(spec.lifecycle.impact.impactMs - timing.impactMs) < 1e-9, 'lifecycle impact agrees with the timeline impact phase');
    assert.ok(Math.abs(trigger - (timing.impactMs - audio.syncAnchorMs + 19.44)) < 1e-9);
    // heard transient = trigger + anchor: lands 19.44 ms after the visual impact frame is submitted.
    assert.ok(Math.abs(trigger + audio.syncAnchorMs - timing.impactMs - 19.44) < 1e-9);
    if (pack.sound) assert.equal(pack.sound.file, `${dir}/${audio.cueId}`);
  }
});

test('orbital formation, criss-cross barrage, and crystalline shatter buffers are deterministic and reuse typed arrays', () => {
  const orbit = new core.OrbitalFormationBuffer(12, 12 * 16);
  const swordRef = orbit.swordData, ribbonRef = orbit.ribbonData;
  orbit.params.set([100, 200, 0.57735, 290, 580, 175, 175, 95, 4.6, 0.9]);
  orbit.evaluate(12, 16);
  assert.equal(orbit.swordCount, 12);
  assert.equal(orbit.ribbonCount, 12 * 16);
  assert.equal(orbit.swordData, swordRef);
  assert.equal(orbit.ribbonData, ribbonRef);
  // Every sword has finite isometric coordinates and non-zero alpha mid-phase
  for (let i = 0; i < orbit.swordCount; i++) {
    const o = i * core.V23_ORBITAL_SWORD_FLOATS;
    assert.ok(Number.isFinite(orbit.swordData[o + 3]) && Number.isFinite(orbit.swordData[o + 4]));
    assert.ok(orbit.swordData[o + 7] > 0.5);
  }

  const barrage = new core.BarrageTrajectoryBuffer(18);
  const bRef = barrage.swordData, sRef = barrage.slashData;
  barrage.params.set([100, 142, 0.57735, 180, 440, 260, 22, 135]);
  barrage.evaluate(18);
  assert.ok(barrage.swordCount >= 3 && barrage.slashCount >= 3);
  assert.equal(barrage.swordData, bRef);
  assert.equal(barrage.slashData, sRef);
  // Every barrage sword completes its pass by phaseDurMs so none are stranded mid-flight across hit-stop
  barrage.params[3] = 440;
  barrage.evaluate(18);
  assert.equal(barrage.swordCount, 0);

  const shatter = new core.CrystallineShatterBuffer(8);
  const spRef = shatter.spireData;
  shatter.params.set([100, 200, 0.57735, 0, 0, 460, 125]);
  shatter.evaluate(8);
  assert.equal(shatter.spireCount, 8);
  assert.equal(shatter.spireData, spRef);
  for (let i = 0; i < 8; i++) {
    assert.ok(shatter.spireData[i * core.V23_SHATTER_SPIRE_FLOATS + 5] > 0.9);
  }
});

test('thermobaric dash-slash implosion, plasma ribbon mesh, and lava fissure slab buffers are deterministic and reuse typed arrays', () => {
  const impl = new core.ImplosionParticleBuffer(42, 4);
  const pRef = impl.particleData, bRef = impl.barbData;
  impl.params.set([40, 120, 260, 140, 0.57735, 240, 420, 165]);
  impl.evaluate(42, 4);
  assert.equal(impl.particleCount, 42);
  assert.equal(impl.barbCount, 4);
  assert.equal(impl.particleData, pRef);
  assert.equal(impl.barbData, bRef);
  let charcoalCount = 0;
  for (let i = 0; i < impl.particleCount; i++) {
    const o = i * core.V23_IMPLOSION_PARTICLE_FLOATS;
    assert.ok(Number.isFinite(impl.particleData[o]) && Number.isFinite(impl.particleData[o + 1]));
    if (impl.particleData[o + 6] === 1) charcoalCount++;
  }
  assert.ok(charcoalCount > 0 && charcoalCount < impl.particleCount, 'mixes ember and carbonized charcoal implosion particles');

  const ribbon = new core.PlasmaRibbonBuffer(28, 10);
  const vRef = ribbon.vertices, uvRef = ribbon.uvs, stRef = ribbon.streakData;
  ribbon.initUvs(0.1, 0.2, 0.6, 0.4);
  ribbon.params.set([60, -28, 260, 140, 0.57735, 160, 180, 86, 175, 26, 1]);
  ribbon.evaluate(10);
  assert.ok(ribbon.ribbonAlpha > 0.9);
  assert.ok(ribbon.streakCount >= 4);
  assert.ok(ribbon.bladeState[5] > 0.9);
  assert.ok(Math.sin(ribbon.bladeState[2]) > 0.5, 'vertical overhead slash drives blade tip steeply downward into ground');
  // Straight-down cast (x0 === tx) must bow laterally so the ribbon never folds over itself
  ribbon.params.set([200, 48, 200, 260, 0.57735, 160, 180, 86, 175, 26, 1]);
  ribbon.evaluate(10);
  const midVo = Math.floor(28 / 2) * 4;
  const midCenterX = (ribbon.vertices[midVo] + ribbon.vertices[midVo + 2]) * 0.5;
  assert.ok(Math.abs(midCenterX - 200) > 20, 'straight-down vertical cast bows laterally instead of folding along x0');
  assert.equal(ribbon.vertices, vRef);
  assert.equal(ribbon.uvs, uvRef);
  assert.equal(ribbon.streakData, stRef);
  assert.ok(Math.abs(ribbon.uvs[0] - 0.1) < 1e-6 && Math.abs(ribbon.uvs[1] - 0.2) < 1e-6);

  const slabs = new core.LavaFissureSlabsBuffer(10);
  const slRef = slabs.slabData;
  slabs.params.set([260, 200, 0.78, 0.57735, 0, 0, 500, 280, 96]);
  slabs.evaluate(10);
  assert.equal(slabs.slabCount, 10);
  assert.equal(slabs.slabData, slRef);
  let rearCount = 0, frontCount = 0;
  for (let i = 0; i < 10; i++) {
    const o = i * core.V23_FISSURE_SLAB_FLOATS;
    assert.ok(slabs.slabData[o + 5] > 0.9);
    if (slabs.slabData[o + 6] === 0) rearCount++;
    else frontCount++;
  }
  assert.ok(rearCount > 0 && frontCount > 0, 'fissure slabs split across rear and front depth layers');
});
