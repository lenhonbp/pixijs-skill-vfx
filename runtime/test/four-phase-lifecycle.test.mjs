// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Unit + Zero-GC verification for the 4-phase lifecycle engine (synced from pixijs-vfx-factory 5d76f34e)
// and the 5 Next-Gen R2 skill packs in showcase/src/next-gen-catalog.json.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');

const compiled = await build({
  entryPoints: [resolve(ROOT, 'runtime/src/four-phase-lifecycle.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
const engineModuleCode = compiled.outputFiles[0].text;
const lc = await import(`data:text/javascript;base64,${Buffer.from(engineModuleCode).toString('base64')}`);

const schema = JSON.parse(readFileSync(resolve(ROOT, 'schemas/skill.v2.schema.json'), 'utf8'));
const nextGenCatalog = JSON.parse(readFileSync(resolve(ROOT, 'showcase/src/next-gen-catalog.json'), 'utf8'));

const near = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b} (diff ${Math.abs(a - b)})`);

test('constants and synced SkillSpec v2 JSON schema expose 19.44 ms audio sync offset', () => {
  assert.equal(lc.FOUR_PHASE_AUDIO_SYNC_OFFSET_MS, 19.44);
  assert.equal(lc.FOUR_PHASE_DEFAULT_FPS, 60);
  assert.equal(lc.FOUR_PHASE_DEFAULT_HIT_STOP_MS, 75);
  assert.equal(lc.FOUR_PHASE_DEFAULT_TARGET_FLASH_FRAMES, 2);
  assert.equal(schema.properties.lifecycle.properties.impact.properties.audio.properties.syncOffsetMs.default, 19.44);
  assert.equal(schema.properties.vram.properties.budgetBytes.const, 45000000);
});

test('computeAudioTriggerTimestampMs applies visual_event_time_ms - sfx.sync_anchor_ms + 19.44 ms', () => {
  near(lc.computeAudioTriggerTimestampMs(1000, 120), 1000 - 120 + 19.44);
  near(lc.computeAudioTriggerTimestampMs(500, 0), 519.44);
  near(lc.computeAudioTriggerTimestampMs(1000, 120, 10), 890);
});

test('parseFourPhaseLifecycle enforces strict ordering cast <= approach < impact <= aftermath', () => {
  assert.throws(() => lc.parseFourPhaseLifecycle({
    cast: { castStart: 10 },
    approach: { approachStart: 5 },
    impact: { impactFrame: 20 },
    aftermath: { aftermathFrame: 25 },
  }), /approach/i);

  assert.throws(() => lc.parseFourPhaseLifecycle({
    cast: { castStart: 0 },
    approach: { approachStart: 10 },
    impact: { impactFrame: 10 },
    aftermath: { aftermathFrame: 15 },
  }), /impact/i);

  assert.throws(() => lc.parseFourPhaseLifecycle({
    cast: { castStart: 0 },
    approach: { approachStart: 10 },
    impact: { impactFrame: 20 },
    aftermath: { aftermathFrame: 19 },
  }), /aftermath/i);
});

test('FourPhasePlaybackEngine runs all 4 phases with hit-stop, flash, shake, decal, and audio sync across refresh rates', () => {
  const plan = lc.parseFourPhaseLifecycle({
    fps: 60,
    cast: { castStart: 0, visualTriggers: [{ id: 'sigil', offsetFrames: 6, kind: 'sigil' }] },
    approach: { approachStart: 12, trajectoryKind: 'homing-bezier' },
    impact: {
      impactFrame: 30,
      hitStopMs: 75,
      targetFlashFrames: 2,
      cameraShake: { intensityPx: 6, durationMs: 160, ease: 'quadratic' },
      groundDecal: { enabled: true, layer: 'Ground_Under', socket: 'feet_ground' },
      audio: { syncAnchorMs: 120, syncOffsetMs: 19.44, cueId: 'impact-sfx' },
    },
    aftermath: { aftermathFrame: 35, dissolveDurationMs: 300 },
  });

  near(plan.f64[lc.PLAN_F64.AUDIO_TRIGGER_MS], 500 - 120 + 19.44);

  for (const hz of [60, 120, 144]) {
    const dt = 1000 / hz;
    const engine = new lc.FourPhasePlaybackEngine(plan);
    let cumulative = 0;
    let frozenMs = 0;
    for (let step = 0; step < 500 && engine.i32[lc.STATE_I32.PHASE] !== lc.FourPhase.Complete; step++) {
      engine.f64[lc.STATE_F64.DT_REAL_MS] = dt;
      cumulative |= engine.step();
      if (engine.i32[lc.STATE_I32.ACTIVE_FLAGS] & lc.ActiveFlag.FROZEN) frozenMs += dt;
    }
    assert.equal(engine.i32[lc.STATE_I32.PHASE], lc.FourPhase.Complete, `${hz}Hz did not complete`);
    for (const bit of [
      lc.PhaseEventBit.CAST_START,
      lc.PhaseEventBit.CAST_VISUAL_TRIGGER,
      lc.PhaseEventBit.APPROACH_START,
      lc.PhaseEventBit.IMPACT_START,
      lc.PhaseEventBit.HIT_STOP_TRIGGER,
      lc.PhaseEventBit.TARGET_FLASH_START,
      lc.PhaseEventBit.TARGET_FLASH_END,
      lc.PhaseEventBit.CAMERA_SHAKE_TRIGGER,
      lc.PhaseEventBit.GROUND_DECAL_TRIGGER,
      lc.PhaseEventBit.AUDIO_TRANSIENT_TRIGGER,
      lc.PhaseEventBit.AFTERMATH_START,
      lc.PhaseEventBit.DECAL_CLEANUP,
      lc.PhaseEventBit.COMPLETE,
    ]) {
      assert.ok((cumulative & bit) !== 0, `${hz}Hz missing bit ${bit}`);
    }
    assert.ok(frozenMs >= 75 - dt && frozenMs <= 75 + dt * 2, `${hz}Hz frozenMs=${frozenMs} outside hit-stop band`);
  }
});

test('the camera shake trigger, countdown and flag wait for the hit-stop to end, at 60 and 120 Hz', () => {
  const plan = lc.parseFourPhaseLifecycle({
    cast: { castStart: 0, castStartMs: 0 },
    approach: { approachStart: 0, approachStartMs: 50 },
    impact: { impactFrame: 0, impactMs: 150, hitStopMs: 90, cameraShake: { intensityPx: 8, durationMs: 180 } },
    aftermath: { aftermathFrame: 0, aftermathMs: 200, dissolveDurationMs: 100 },
  });
  for (const hz of [60, 120]) {
    const engine = new lc.FourPhasePlaybackEngine(plan), dt = 1000 / hz;
    let real = 0, shakeAt = 0, shook = 0;
    for (let i = 0; i < 200 && engine.i32[lc.STATE_I32.PHASE] !== lc.FourPhase.Complete; i++) {
      engine.f64[lc.STATE_F64.DT_REAL_MS] = dt;
      real += dt;
      if (engine.step() & lc.PhaseEventBit.CAMERA_SHAKE_TRIGGER) shakeAt = real;
      const active = engine.i32[lc.STATE_I32.ACTIVE_FLAGS], shaking = active & lc.ActiveFlag.CAMERA_SHAKE;
      if (active & lc.ActiveFlag.FROZEN) assert.equal(shaking, 0, `${hz}Hz: shaking while frozen`);
      if (shaking) shook += dt;
    }
    assert.ok(shakeAt > 240 && shakeAt <= 240 + dt + 1e-6, `${hz}Hz: shake starts at ${shakeAt} ms, the freeze ends at 240 ms`);
    assert.ok(Math.abs(shook - 180) <= dt + 1e-6, `${hz}Hz: shook ${shook} ms`);
  }
});

test('all 5 Next-Gen R2 catalog lifecycle specs compile and complete cleanly', () => {
  assert.equal(nextGenCatalog.packs.length, 5);
  for (const pack of nextGenCatalog.packs) {
    const plan = lc.parseFourPhaseLifecycle(pack.lifecycle);
    assert.equal(plan.f64[lc.PLAN_F64.AUDIO_SYNC_OFFSET_MS], lc.FOUR_PHASE_AUDIO_SYNC_OFFSET_MS, pack.id);
    const engine = new lc.FourPhasePlaybackEngine(plan);
    let cumulative = 0;
    const dt = 1000 / 60;
    for (let i = 0; i < 400 && engine.i32[lc.STATE_I32.PHASE] !== lc.FourPhase.Complete; i++) {
      engine.f64[lc.STATE_F64.DT_REAL_MS] = dt;
      cumulative |= engine.step();
    }
    assert.equal(engine.i32[lc.STATE_I32.PHASE], lc.FourPhase.Complete, `${pack.id} did not complete`);
    assert.ok((cumulative & lc.PhaseEventBit.IMPACT_START) !== 0, `${pack.id} missing IMPACT_START`);
    assert.ok((cumulative & lc.PhaseEventBit.HIT_STOP_TRIGGER) !== 0, `${pack.id} missing HIT_STOP_TRIGGER`);
    assert.ok((cumulative & lc.PhaseEventBit.AUDIO_TRANSIENT_TRIGGER) !== 0, `${pack.id} missing AUDIO_TRANSIENT_TRIGGER`);
    assert.ok((cumulative & lc.PhaseEventBit.AFTERMATH_START) !== 0, `${pack.id} missing AFTERMATH_START`);
  }
});

test('Zero-GC compliance: FourPhasePlaybackEngine.step() triggers 0 GC events across 300,000 steady-state frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'four-phase-zero-gc-'));
  try {
    const modPath = join(dir, 'engine.mjs');
    const runnerPath = join(dir, 'runner.mjs');
    writeFileSync(modPath, engineModuleCode);
    writeFileSync(runnerPath, `
      import { readFileSync } from 'node:fs';
      import { FourPhase, FourPhasePlaybackEngine, STATE_F64, STATE_I32, parseFourPhaseLifecycle } from ${JSON.stringify(pathToFileURL(modPath).href)};

      const catalog = JSON.parse(readFileSync(${JSON.stringify(resolve(ROOT, 'showcase/src/next-gen-catalog.json'))}, 'utf8'));
      const engines = catalog.packs.map(p => new FourPhasePlaybackEngine(parseFourPhaseLifecycle(p.lifecycle)));
      const dt = 1000 / 60;

      function runFrames(count) {
        let sink = 0;
        for (let i = 0; i < count; i++) {
          const eng = engines[i % engines.length];
          eng.f64[STATE_F64.DT_REAL_MS] = dt;
          sink |= eng.step();
          if (eng.i32[STATE_I32.PHASE] === FourPhase.Complete) eng.reset();
        }
        return sink;
      }

      // Warm up V8 JIT across all 5 skill lifecycles and all phase transitions.
      runFrames(120000);
      console.log('== MEASURE BEGIN ==');
      const sink = runFrames(300000);
      console.log('== MEASURE END == ' + sink);
    `);

    const proc = spawnSync(process.execPath, ['--trace-gc', runnerPath], { encoding: 'utf8' });
    assert.equal(proc.status, 0, proc.stderr || proc.stdout);
    const out = proc.stdout;
    const begin = out.indexOf('== MEASURE BEGIN ==');
    const end = out.indexOf('== MEASURE END ==');
    assert.ok(begin !== -1 && end > begin, 'missing measurement markers');
    const measured = out.slice(begin, end);
    const gcLines = measured.split('\n').filter(line => /Scavenge|Mark-Compact|Mark-sweep/i.test(line));
    assert.equal(gcLines.length, 0, `Unexpected GC during 300,000 hot-path frames:\n${gcLines.join('\n')}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
