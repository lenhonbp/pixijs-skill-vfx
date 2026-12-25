// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Unit tests for the runtime's effect contracts: contacts, portable effects, ribbon meshes, layer masks.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTACTS_SCHEMA_VERSION,
  ContactTimelineBinder,
  INK_A15_SUBMIT_AFTER_OUTPUT_MS,
  NIGHTGLASS_RIBBON_FRAG_GLSL1,
  NIGHTGLASS_RIBBON_FRAG_GLSL3,
  NIGHTGLASS_RIBBON_VERT_GLSL1,
  NIGHTGLASS_RIBBON_VERT_GLSL3,
  PortableEffectAdapter,
  PortableEffectState,
  PortableIntField,
  PortableStateField,
  ProceduralRibbonMeshBuffers,
  RibbonUniform,
  V23_LAYER_MASK_ALL,
  V23_LAYER_SLOTS,
  V23_LAYER_SLOT_BIT,
  assertPortableEffectContract,
  deriveContactsManifest,
  scheduleContactsAudio,
  validateContactsManifest,
} from '../dist/index.js';

describe('Runtime contacts.json v1.0.0 & A15 audio bridge', () => {
  it('validates canonical manifest, derives contacts, navigates [ / ], and schedules with 19.44ms A15 offset', () => {
    const manifest = deriveContactsManifest({
      effectId: 'demo-slash',
      durationMs: 1000,
      fps: 60,
      cues: [
        { t: 100, type: 'telegraph', id: 'cue_warn' },
        { t: 150, type: 'slash', id: 'cue_slash' },
        { t: 300, type: 'shake' },
        { t: 450, type: 'impact', id: 'cue_hit', ms: 150, x: 10, y: -6, radius: 64 },
      ],
    });
    assert.equal(manifest.version, CONTACTS_SCHEMA_VERSION);
    validateContactsManifest(manifest);
    assert.deepEqual(manifest.contacts.map((c) => c.type), ['hit', 'impact'], 'a slash is a hit; a telegraph strikes nothing');
    assert.equal(manifest.contacts[1].hitStopMs, 150);

    const binder = new ContactTimelineBinder(manifest);
    assert.equal(binder.nextContactT(0), 0.15);
    assert.equal(binder.nextContactT(0.15), 0.45);
    assert.equal(binder.nextContactT(0.45), 0.45, 'nextContactT must clamp at last contact and never wrap');
    assert.equal(binder.prevContactT(0.5), 0.45);
    assert.equal(binder.prevContactT(0.45), 0.15);
    assert.equal(binder.prevContactT(0.15), 0.15, 'prevContactT must clamp at first contact and never wrap');
    assert.equal(binder.prevContactT(0), 0.15, 'prevContactT at 0 clamps to first contact');

    const fired = [];
    binder.evaluate(0.5, (idx, typeCode, t, x, y, r) => fired.push({ idx, typeCode, t, x, y, r }));
    assert.equal(fired.length, 2);

    const scheduled = [];
    const scheduler = {
      trigger(soundId, whenSec) {
        scheduled.push({ soundId, whenSec });
        return true;
      },
    };
    const soundIdx = new Int32Array([0, 1]);
    const anchors = new Float64Array([0, 0]);
    assert.throws(
      () => scheduleContactsAudio(binder, scheduler, 10, new Int32Array([0]), anchors, INK_A15_SUBMIT_AFTER_OUTPUT_MS),
      RangeError,
      'mismatched soundIndexByContact length must throw RangeError',
    );
    assert.equal(scheduleContactsAudio(binder, scheduler, Number.NaN, soundIdx, anchors), 0, 'NaN origin must be guarded');
    binder.reset();
    const count = scheduleContactsAudio(binder, scheduler, 10, soundIdx, anchors, INK_A15_SUBMIT_AFTER_OUTPUT_MS);
    assert.equal(count, 2);
    assert.ok(Math.abs(scheduled[1].whenSec - (10 + 0.45 + 0.01944)) < 1e-6);
    assert.equal(
      scheduleContactsAudio(binder, scheduler, 10, soundIdx, anchors, INK_A15_SUBMIT_AFTER_OUTPUT_MS),
      0,
      'repeated update-loop calls must not replay already-scheduled contacts',
    );
    assert.equal(scheduled.length, 2);
  });
});

describe('Runtime PortableEffectAdapter & ProceduralRibbonMeshBuffers', () => {
  it('runs deterministic warm/cast/cancel/update/renderAt/setLayerMask/dispose and builds 1-segment & multi-segment meshes', () => {
    let lastT = -1;
    let lastMask = 0;
    let cancelCalls = 0;
    let audioCancels = 0;
    let audioDisposes = 0;
    let disposeCalls = 0;
    const fx = new PortableEffectAdapter({
      effectId: 'demo-portable',
      contacts: deriveContactsManifest({ effectId: 'demo-portable', durationMs: 500, hitTimesMs: [250] }),
      audioBridge: {
        cancelAll() { audioCancels++; },
        dispose() { audioDisposes++; },
      },
      onCancel() { cancelCalls++; },
      onDispose() { disposeCalls++; },
      onRenderAt(state, ints) {
        lastT = state[PortableStateField.NORMALIZED_T];
        lastMask = ints[PortableIntField.LAYER_MASK];
      },
    });
    assertPortableEffectContract(fx);
    fx.warm();
    assert.equal(fx.lifecycleState, PortableEffectState.WARMED);
    fx.cast();
    assert.equal(fx.lifecycleState, PortableEffectState.ACTIVE);
    fx.update(100);
    // Re-casting while active must trigger cancellation cleanup (audio cancel + onCancel hook)
    fx.cast();
    assert.equal(cancelCalls, 1);
    assert.equal(audioCancels, 1);
    assert.equal(fx.lifecycleState, PortableEffectState.ACTIVE);
    fx.setLayerMask(V23_LAYER_SLOT_BIT.GROUND_DECAL | V23_LAYER_SLOT_BIT.FRONT_VFX);
    fx.renderAt(0.5);
    assert.equal(lastT, 0.5);
    assert.equal(lastMask, 0x05);
    fx.update(250);
    assert.equal(fx.lifecycleState, PortableEffectState.WARMED);
    fx.dispose();
    assert.equal(fx.lifecycleState, PortableEffectState.DISPOSED);
    assert.equal(disposeCalls, 1);
    assert.equal(audioDisposes, 1);
    assert.equal(fx.state[PortableStateField.DURATION_MS], 0, 'dispose must zero runtime state');

    const mesh = new ProceduralRibbonMeshBuffers(16);
    const spine = new Float32Array([0, 0, 100, 0]);
    assert.equal(mesh.buildSlashRibbonFromSpine(spine, 2, 12, 0.3, 0.2), 1);
    assert.ok(Math.abs(mesh.positions[1] - mesh.positions[3]) > 20, '2-point ribbon must keep non-zero width');

    assert.equal(mesh.buildCrescentArc(0, 0, 80, 80 * 0.57735, -0.5, 1.0, 20, 1), 1);
    assert.ok(Math.hypot(mesh.positions[0] - mesh.positions[2], mesh.positions[1] - mesh.positions[3]) > 5);

    mesh.uniforms[RibbonUniform.TIME] = 0.4;
    assert.ok(Math.abs(mesh.uniforms[RibbonUniform.TIME] - 0.4) < 1e-6);
    assert.match(NIGHTGLASS_RIBBON_VERT_GLSL1, /aPosition/);
    assert.match(NIGHTGLASS_RIBBON_FRAG_GLSL1, /uDissolve/);
    assert.match(NIGHTGLASS_RIBBON_VERT_GLSL3, /#version 300 es/);
    assert.match(NIGHTGLASS_RIBBON_FRAG_GLSL3, /#version 300 es/);
  });
});

describe('V23 5-slot layer mask contract', () => {
  it('defines canonical 5 slots totaling 0x1F', () => {
    assert.deepEqual(V23_LAYER_SLOTS, [
      'GROUND_DECAL',
      'REAR_VFX',
      'FRONT_VFX',
      'BODY_RESIDUAL',
      'DEBRIS_OVERLAY',
    ]);
    assert.equal(V23_LAYER_MASK_ALL, 0x1f);
  });
});
