// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { deriveContactsManifest } from '../../runtime/dist/index.js';

const compiled = await build({
  entryPoints: ['showcase/src/vfx-lab-inspector.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
const { VfxLabInspectorController, LAB_SPEEDS, LAB_STEP_FPS } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`,
);

test('VfxLabInspectorController: play/pause RAF loop, dirty rendering, speed, 24/60fps step, [ / ] hits, 0x1F layers', () => {
  const events = {
    tickerRunning: true,
    dirtyRenders: 0,
    seeks: [],
    speeds: [],
    masks: [],
  };
  const contacts = deriveContactsManifest({
    effectId: 'inspector-test',
    durationMs: 1000,
    fps: 60,
    hitTimesMs: [200, 650],
  });
  const lab = new VfxLabInspectorController(
    {
      onTickerModeChange(running) { events.tickerRunning = running; },
      onDirtyRender() { events.dirtyRenders++; },
      onSeek(t, ms) { events.seeks.push({ t, ms }); },
      onSpeedChange(speed) { events.speeds.push(speed); },
      onLayerMaskChange(mask) { events.masks.push(mask); },
    },
    contacts,
  );

  // Speed options 0.25x, 0.5x, 1x
  assert.deepEqual(LAB_SPEEDS, [0.25, 0.5, 1]);
  assert.deepEqual(LAB_STEP_FPS, [24, 60]);
  lab.setSpeed(0.25);
  lab.setSpeed(0.5);
  lab.setSpeed(1);
  assert.deepEqual(events.speeds, [0.25, 0.5, 1]);

  // Dirty rendering: pause stops RAF loop, requestDirtyRender triggers single render
  lab.pause();
  assert.equal(lab.paused, true);
  assert.equal(events.tickerRunning, false);
  lab.requestDirtyRender();
  assert.equal(events.dirtyRenders, 1);

  // Hit timestamp navigation ([ / ]) — clamps at boundaries, never wraps
  assert.equal(lab.jumpNextContact(), 0.2);
  assert.equal(lab.jumpNextContact(), 0.65);
  assert.equal(lab.jumpNextContact(), 0.65, '] at last contact must stay at last contact');
  assert.equal(lab.jumpPrevContact(), 0.2);
  assert.equal(lab.jumpPrevContact(), 0.2, '[ at first contact must stay at first contact');
  assert.equal(events.tickerRunning, false);

  // Frame stepping at 60fps and 24fps
  lab.setStepFps(60);
  const t60 = lab.stepFrame(1);
  assert.ok(Math.abs(t60 - (0.2 + 1 / 60)) < 1e-6);

  lab.setStepFps(24);
  const t24 = lab.stepFrame(1);
  assert.ok(Math.abs(t24 - (t60 + 1 / 24)) < 1e-6);

  // V23 5-slot layer toggles (0x1F)
  assert.equal(lab.layerMask, 0x1f);
  lab.toggleLayerSlot('GROUND_DECAL');
  assert.equal(lab.layerMask, 0x1e);
  lab.toggleLayerSlot('DEBRIS_OVERLAY');
  assert.equal(lab.layerMask, 0x0e);
  lab.toggleLayerSlot('GROUND_DECAL');
  lab.toggleLayerSlot('DEBRIS_OVERLAY');
  assert.equal(lab.layerMask, 0x1f);

  // Resume restarts RAF loop
  lab.play();
  assert.equal(lab.paused, false);
  assert.equal(events.tickerRunning, true);
});
