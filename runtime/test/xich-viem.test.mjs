// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Unit tests for Xích Viêm Đoạt Mệnh (runtime/src/xich-viem.ts) and V23 0x1F layer contract (runtime/src/v23-layers.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
const pt = () => ({ x: 0, y: 0, set(x, y = x) { this.x = x; this.y = y; } });
export class Container {
  constructor(o) {
    this.label = o?.label; this.children = []; this.visible = true; this.alpha = 1;
    this.rotation = 0; this.position = pt(); this.scale = pt();
  }
  addChild(...c) { for (const x of c) { this.children.push(x); x.parent = this; } return c[0]; }
  destroy() { this.destroyed = true; }
}
export class Sprite extends Container {
  constructor(t) { super(); this.texture = t; this.anchor = pt(); this.tint = 0xffffff; }
}
export class Texture {
  static WHITE = new Texture();
  static from() { return new Texture(); }
  constructor() { this.width = 64; this.height = 64; this.source = {}; }
}
export class MeshSimple extends Container {
  constructor(o) {
    super(); this.options = o; this.updateCount = 0;
    const self = this;
    this.geometry = { getBuffer: n => n === 'aPosition' ? (this._b ??= { data: o.vertices, update() { self.updateCount++; } }) : null };
  }
}
export class Rectangle { constructor(x, y, w, h) { this.x = x; this.y = y; this.width = w; this.height = h; } }
export class Matrix { set() {} }
export const VERSION = '8.23.0';
`;

const ctx = new Proxy({}, {
  get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient')
    ? () => ({ addColorStop() {} })
    : () => {},
  set: () => true,
});
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

const compiled = await build({
  stdin: {
    contents: "export * from './runtime/src/xich-viem.ts'; export * from './runtime/src/v23-layers.ts'; export * from './runtime/src/sfx-pool.ts';",
    resolveDir: '.',
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  plugins: [{
    name: 'stub-pixi',
    setup(b) {
      b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
    },
  }],
});
const rt = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);

const SPEC_PATH = 'staging/xich-viem-doat-menh/xich-viem-doat-menh.skill.v2.json';
const SFX_META_PATH = 'staging/xich-viem-doat-menh/thermobaric-slash.json';
const spec = JSON.parse(readFileSync(SPEC_PATH, 'utf8'));
const sfxMeta = JSON.parse(readFileSync(SFX_META_PATH, 'utf8'));

const makeLayer = () => ({ children: [], addChild(c) { this.children.push(c); c.parent = this; return c; } });
const makeSkill = (extra = {}) => new rt.XichViemDoatMenh({
  under: makeLayer(),
  over: makeLayer(),
  impact: { x: 260, y: 140 },
  caster: { x: 40, y: 120 },
  spec,
  ...extra,
});

test('SSOT reconciliation: beats, timeline, hit-stop, projection, and A15 WebKit 19.44 ms audio sync', () => {
  assert.deepEqual([...rt.XV_BEATS], spec.timeline.map(p => p.name));
  const fx = makeSkill();
  assert.deepEqual([...fx.timeline], [0, 420, 600, 1010, 1590]);
  assert.equal(fx.impactMs, 600);
  assert.equal(fx.hitStopMs, 150);
  assert.equal(fx.durationMs, 1590);
  assert.equal(rt.INK_A15_SUBMIT_AFTER_OUTPUT_MS, 19.44);

  const sfxWebKit = rt.xichViemSfxEvents(fx);
  assert.equal(sfxWebKit.impactVisualMs, 600);
  assert.equal(sfxWebKit.syncAnchorMs, sfxMeta.anchorMs);
  assert.equal(sfxWebKit.syncOffsetMs, 19.44);
  assert.ok(Math.abs(sfxWebKit.triggerMs - sfxMeta.triggerMs) < 1e-9, `trigger ${sfxWebKit.triggerMs} vs ${sfxMeta.triggerMs}`);
  assert.equal(sfxWebKit.cueId, sfxMeta.file);

  const sfxNonWebKit = rt.xichViemSfxEvents(fx, 0);
  assert.equal(sfxNonWebKit.triggerMs, 600 - 460);
  fx.destroy();
});

test('V23 5-slot layer contract and 0x1F bitmask: ordering, normalization, and alpha-gating', () => {
  assert.equal(rt.V23_LAYER_MASK_ALL, 0x1f);
  assert.deepEqual([...rt.V23_LAYER_SLOTS], ['GROUND_DECAL', 'REAR_VFX', 'FRONT_VFX', 'BODY_RESIDUAL', 'DEBRIS_OVERLAY']);
  assert.equal(
    rt.V23_LAYER_SLOT_BIT.GROUND_DECAL |
    rt.V23_LAYER_SLOT_BIT.REAR_VFX |
    rt.V23_LAYER_SLOT_BIT.FRONT_VFX |
    rt.V23_LAYER_SLOT_BIT.BODY_RESIDUAL |
    rt.V23_LAYER_SLOT_BIT.DEBRIS_OVERLAY,
    0x1f,
  );
  // Strict ascending isometric depth sort keys at identical world position
  const keys = rt.V23_LAYER_SLOTS.map(s => rt.v23IsoDepthSortKey(128, 96, rt.v23LayerSlotRank(s)));
  for (let i = 1; i < keys.length; i++) assert.ok(keys[i - 1] < keys[i], `slot ${i - 1} < slot ${i}`);

  const fx = makeSkill({ layerMask: 0xff });
  assert.equal(fx.layerMask, 0x1f, 'mask normalized to lower 5 bits (0x1F)');
  assert.equal(fx.layerContainers.length, 5);
  assert.deepEqual(fx.layerContainers.map(c => c.alpha), [1, 1, 1, 1, 1]);

  // Isolate each single slot bit
  for (let r = 0; r < 5; r++) {
    const bit = 1 << r;
    fx.setLayerMask(bit);
    assert.equal(fx.layerMask, bit);
    assert.equal(rt.v23MaskAllowsRank(bit, r), true);
    assert.equal(rt.v23MaskHasSlot(bit, rt.V23_LAYER_SLOTS[r]), true);
    for (let j = 0; j < 5; j++) {
      assert.equal(fx.layerContainers[j].alpha, j === r ? 1 : 0, `bit 0x${bit.toString(16)} slot ${j}`);
    }
  }
  // Mask out all slots
  fx.setLayerMask(0);
  assert.deepEqual(fx.layerContainers.map(c => c.alpha), [0, 0, 0, 0, 0]);
  fx.setLayerMask(rt.V23_LAYER_MASK_ALL);
  assert.deepEqual(fx.layerContainers.map(c => c.alpha), [1, 1, 1, 1, 1]);
  fx.destroy();
});

test('timeline, deterministic event order, 150 ms hit-stop freeze, and trajectory camera shake', () => {
  const events = [];
  const fx = makeSkill({ onEvent: e => events.push(`${e.type}:${e.beat}@${e.tMs}`) });
  const frozenTimes = [];
  let maxShakeDuringFreeze = 0;
  let maxShakeAfterRelease = 0;

  for (let t = 0; ; t += 1000 / 60) {
    const alive = fx.update(t);
    const mag = Math.hypot(fx.shake[0], fx.shake[1]);
    if (fx.frozen) {
      frozenTimes.push(t);
      maxShakeDuringFreeze = Math.max(maxShakeDuringFreeze, mag);
    } else if (t >= fx.impactMs + fx.hitStopMs) {
      maxShakeAfterRelease = Math.max(maxShakeAfterRelease, mag);
    }
    if (!alive) break;
  }

  assert.deepEqual(events, [
    'beat:0@0',
    'beat:1@420',
    'beat:2@600',
    'impact:2@600',
    'release:2@750',
    'beat:3@1010',
    'end:3@1590',
  ]);
  assert.ok(frozenTimes.length >= 8 && frozenTimes.length <= 10, `expected ~9 frozen frames at 60Hz, got ${frozenTimes.length}`);
  assert.ok(frozenTimes.every(t => t >= 600 && t < 750));
  assert.equal(maxShakeDuringFreeze, 0, 'shake suppressed during 150 ms hit-stop');
  assert.ok(maxShakeAfterRelease > 3, `shake active after release (${maxShakeAfterRelease})`);
  assert.equal(fx.shake[0], 0);
  assert.equal(fx.shake[1], 0);
  fx.destroy();
});

test('frame-rate independence: 30 Hz, 60 Hz, and 120 Hz produce identical lifecycle events', () => {
  const runAt = hz => {
    const evs = [];
    const fx = makeSkill({ onEvent: e => evs.push(`${e.type}:${e.beat}`) });
    const step = 1000 / hz;
    for (let t = 0; fx.update(t); t += step) { /* step */ }
    fx.destroy();
    return evs;
  };
  const r30 = runAt(30), r60 = runAt(60), r120 = runAt(120);
  assert.deepEqual(r30, r60);
  assert.deepEqual(r60, r120);

  // Large single-frame jumps across impact, release, and aftermath preserve chronological callback order
  const jumpEvs = [];
  const jumped = makeSkill({ onEvent: e => jumpEvs.push(`${e.type}:${e.beat}@${e.tMs}`) });
  assert.equal(jumped.update(1100), true);
  assert.deepEqual(jumpEvs, ['beat:0@0', 'beat:1@420', 'beat:2@600', 'impact:2@600', 'release:2@750', 'beat:3@1010']);
  assert.equal(jumped.update(2000), false);
  assert.deepEqual(jumpEvs, ['beat:0@0', 'beat:1@420', 'beat:2@600', 'impact:2@600', 'release:2@750', 'beat:3@1010', 'end:3@1590']);
  jumped.destroy();
});

test('hit-stop freezes impact visuals (fissure, slabs, burst, body residual) over [600, 750) ms', () => {
  const fx = makeSkill();
  fx.update(600);
  assert.equal(fx.frozen, true);
  const fissureWrap = fx.layerContainers[0].children[1];
  const fissureGlow = fissureWrap.children[1];
  const bodyResidual = fx.layerContainers[3].children[0];
  const frontChildren = fx.layerContainers[2].children;
  const impactBurst = frontChildren[frontChildren.length - 1];
  const snap600 = {
    fissureScaleX: fissureWrap.scale.x,
    fissureGlowAlpha: fissureGlow.alpha,
    burstScaleX: impactBurst.scale.x,
    bodyAlpha: bodyResidual.alpha,
    bodyScaleX: bodyResidual.scale.x,
    slabs: Array.from(fx.fissureSlabs.slabData),
  };

  fx.update(740);
  assert.equal(fx.frozen, true);
  assert.equal(fissureWrap.scale.x, snap600.fissureScaleX);
  assert.equal(fissureGlow.alpha, snap600.fissureGlowAlpha);
  assert.equal(impactBurst.scale.x, snap600.burstScaleX);
  assert.equal(bodyResidual.alpha, snap600.bodyAlpha);
  assert.equal(bodyResidual.scale.x, snap600.bodyScaleX);
  assert.deepEqual(Array.from(fx.fissureSlabs.slabData), snap600.slabs);

  fx.update(860);
  assert.equal(fx.frozen, false);
  assert.ok(impactBurst.scale.x > snap600.burstScaleX, 'burst expands after hit-stop release');
  assert.ok(fissureWrap.scale.x > snap600.fissureScaleX, 'fissure grows after hit-stop release');
  fx.destroy();
});

test('procedural SoA buffers: anti-formulaic telegraph, plasma ribbon bow, rear/front slabs, debris bounce, buffer reuse', () => {
  const fx = makeSkill();
  const impRef = fx.implosion.particleData;
  const barbRef = fx.implosion.barbData;
  const vertRef = fx.ribbon.vertices;
  const slabRef = fx.fissureSlabs.slabData;

  // Phase 1: telegraph implosion + directional pinning barbs (no circular foot decals)
  fx.update(260);
  assert.equal(fx.implosion.particleCount, 42);
  assert.equal(fx.implosion.barbCount, 4);
  let charcoal = 0;
  for (let i = 0; i < fx.implosion.particleCount; i++) {
    const o = i * rt.XV_IMPLOSION_FLOATS;
    assert.ok(Number.isFinite(fx.implosion.particleData[o]) && Number.isFinite(fx.implosion.particleData[o + 1]));
    if (fx.implosion.particleData[o + 6] === 1) charcoal++;
  }
  assert.ok(charcoal > 0 && charcoal < 42, 'mixes embers and burnt-carbon charcoal');

  // Phase 2: vertical overhead plasma ribbon + wake streaks
  fx.update(560);
  assert.ok(fx.ribbon.ribbonAlpha > 0.9);
  assert.ok(fx.ribbon.streakCount >= 4);
  assert.ok(fx.ribbon.bladeState[5] > 0.9);

  // Straight-down cast (x0 === tx) bows laterally so ribbon never collapses
  const straight = new rt.XVPlasmaRibbonBuffer(28, 10);
  straight.params.set([200, 48, 200, 260, 0.57735, 160, 180, 86, 175, 26, 1]);
  straight.evaluate(10);
  const midVo = 14 * 4;
  const midCenterX = (straight.vertices[midVo] + straight.vertices[midVo + 2]) * 0.5;
  assert.ok(Math.abs(midCenterX - 200) > 20, 'straight-down cast bows laterally');

  // Phase 3: impact, slabs split rear/front, ballistic debris burst
  fx.update(610);
  assert.equal(fx.frozen, true);
  assert.equal(fx.fissureSlabs.slabCount, 10);
  assert.equal(fx.debris.activeCount, 96);
  let rear = 0, front = 0;
  for (let i = 0; i < fx.fissureSlabs.slabCount; i++) {
    if (fx.fissureSlabs.slabData[i * rt.XV_SLAB_FLOATS + 6] === 0) rear++;
    else front++;
  }
  assert.ok(rear > 0 && front > 0, 'slabs split across REAR_VFX and FRONT_VFX');

  // Advance post-release so debris integrates and expires cleanly
  for (let t = 760; t <= 1590; t += 16.67) fx.update(t);
  assert.equal(fx.implosion.particleData, impRef);
  assert.equal(fx.implosion.barbData, barbRef);
  assert.equal(fx.ribbon.vertices, vertRef);
  assert.equal(fx.fissureSlabs.slabData, slabRef);

  fx.restart();
  assert.equal(fx.debris.activeCount, 0);
  assert.equal(fx.ribbon.ribbonAlpha, 0);
  fx.destroy();
});

test('determinism across independent casts and headings', () => {
  for (const headingDeg of [0, 45, 90, 180, 270]) {
    const a = makeSkill({ caster: undefined, headingDeg, seed: 7 });
    const b = makeSkill({ caster: undefined, headingDeg, seed: 7 });
    for (const t of [120, 380, 520, 620, 820, 1200]) {
      a.update(t); b.update(t);
      assert.deepEqual(a.implosion.particleData, b.implosion.particleData, `heading ${headingDeg} t=${t} implosion`);
      assert.deepEqual(a.ribbon.vertices, b.ribbon.vertices, `heading ${headingDeg} t=${t} ribbon`);
      assert.deepEqual(a.fissureSlabs.slabData, b.fissureSlabs.slabData, `heading ${headingDeg} t=${t} slabs`);
      assert.deepEqual(a.shake, b.shake, `heading ${headingDeg} t=${t} shake`);
    }
    a.destroy(); b.destroy();
  }
});

test('graceful missing-art nonfatal operation, optional impactTexture, and re-entrant destroy safety', async () => {
  // Works with zero art and no spec (uses SSOT defaults + anti-plastic fallbacks)
  const bare = new rt.XichViemDoatMenh({
    under: makeLayer(),
    over: makeLayer(),
    impact: { x: 100, y: 100 },
  });
  for (let t = 0; bare.update(t); t += 20) { /* step */ }
  bare.destroy();

  // Optional atlas loader returns {} without throwing when URL is unavailable
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  try {
    const missing = await rt.loadXichViemAtlas('http://local/missing.atlas.json', true);
    assert.deepEqual(missing, {});
  } finally {
    globalThis.fetch = realFetch;
  }

  // Re-entrant destroy() inside onEvent stops immediately and returns false without throwing
  let killed = false;
  const doomed = makeSkill({
    onEvent(ev) {
      if (ev.type === 'impact') {
        killed = true;
        doomed.destroy();
      }
    },
  });
  assert.equal(doomed.update(200), true);
  assert.equal(doomed.update(600), false);
  assert.equal(killed, true);
  assert.equal(doomed.update(650), false);
  // Idempotent second destroy()
  doomed.destroy();
});

test('XV_CELLS matches every shipped atlas frame and binds loaded atlas art without falling back', () => {
  const atlasManifest = JSON.parse(readFileSync(new URL('../../staging/xich-viem-doat-menh/xich-viem-main-atlas.atlas.json', import.meta.url), 'utf8'));
  const shippedFrames = Object.keys(atlasManifest.frames).sort();
  const cellValues = Object.values(rt.XV_CELLS).sort();
  assert.deepEqual(cellValues, shippedFrames);

  const mockArt = {};
  for (const name of shippedFrames) {
    const f = atlasManifest.frames[name].frame;
    mockArt[name] = { name, width: f.w, height: f.h, frame: { width: f.w, height: f.h } };
  }
  const fx = makeSkill({ art: mockArt });
  assert.equal(fx.layerContainers[1].children[0].texture, mockArt['rock-slab']);
  assert.equal(fx.layerContainers[3].children[0].texture, mockArt['flare']);
  assert.equal(fx.layerContainers[4].children[0].texture, mockArt['charcoal-flake']);
  const frontTexNames = new Set(fx.layerContainers[2].children.map(c => c.texture?.name).filter(Boolean));
  for (const key of ['flare', 'superheated-blade', 'spark', 'charcoal-flake', 'pin-barb', 'dash-streak', 'rock-slab', 'thermobaric-burst']) {
    assert.ok(frontTexNames.has(key), `FRONT_VFX binds shipped atlas frame ${key}`);
  }
  fx.destroy();
});
