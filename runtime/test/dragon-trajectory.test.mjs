import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { Container, Rectangle, Texture } from 'pixi.js';
import {
  DRAGON_AFTER_FADE_END_FRAME,
  DRAGON_BEAT1_END_FRAME,
  DRAGON_HEAD_TRANSFORM,
  DRAGON_IMPACT_FRAME,
  DRAGON_ISO_SQUASH,
  DragonEmberGeometry,
  DragonSpineGeometry,
  evaluateDragonPoint,
} from '../dist/dragon-trajectory.js';
import { FLAG_AFTER_ACTORS, InstancedPlayback, QUAD_BYTES, QUAD_FLOATS } from '../dist/instanced.js';

const DIRS = [0, 45, 90, 135, 180, 225, 270, 315];

test('Beat 1 (F000-F035) coils upward with lateral wave and Beat 2 (F036-F064) spirals into Impact at F065', () => {
  const pt = new Float32Array(6);
  const cx = 258, cy = 350, tx = 702, ty = 350;

  // F000 starts at caster with zero altitude and zero wave offset.
  evaluateDragonPoint(pt, 0, 0, cx, cy, tx, ty, 0);
  assert.ok(Math.abs(pt[0] - cx) < 1e-4);
  assert.ok(Math.abs(pt[1] - cy) < 1e-4);
  assert.equal(pt[2], 0);
  assert.equal(pt[3], 0);

  // Beat 1 peak at F035: significant upward arch and non-linear displacement.
  evaluateDragonPoint(pt, 0, DRAGON_BEAT1_END_FRAME, cx, cy, tx, ty, 0);
  const arch35 = pt[2];
  assert.ok(arch35 > 80, `Expected Beat 1 arch > 80 px, got ${arch35}`);
  assert.ok(Math.hypot(pt[4], pt[5]) > 60, 'Expected non-linear displacement at F035');

  // Beat 1 lateral wave reaches non-zero deflection mid-coil.
  evaluateDragonPoint(pt, 0, 10, cx, cy, tx, ty, 0);
  assert.ok(Math.abs(pt[3]) > 8, `Expected Beat 1 lateral coil wave, got ${pt[3]}`);

  // Beat 2 accelerates toward target (distance covered in F50..F65 > distance covered in F35..F50).
  const p35 = new Float32Array(6);
  const p50 = new Float32Array(6);
  const p65 = new Float32Array(6);
  evaluateDragonPoint(p35, 0, 35, cx, cy, tx, ty, 0);
  evaluateDragonPoint(p50, 0, 50, cx, cy, tx, ty, 0);
  evaluateDragonPoint(p65, 0, DRAGON_IMPACT_FRAME, cx, cy, tx, ty, 0);
  assert.ok((p65[0] - p50[0]) > (p50[0] - p35[0]), 'Beat 2 should accelerate into impact');

  // F065 arrives exactly at target coordinates with zero altitude and zero wave offset.
  assert.ok(Math.abs(p65[0] - tx) < 1e-3, `F065 x=${p65[0]} !== ${tx}`);
  assert.ok(Math.abs(p65[1] - ty) < 1e-3, `F065 y=${p65[1]} !== ${ty}`);
  assert.ok(Math.abs(p65[2]) < 1e-3);
  assert.ok(Math.abs(p65[3]) < 1e-3);
  assert.ok(Math.abs(p65[4]) < 1e-3);
  assert.ok(Math.abs(p65[5]) < 1e-3);
});

test('heading-dependent wave orientation distinguishes top-down (N/NE/NW) vs bottom-up (S/SE/SW) and cardinal/diagonal', () => {
  const pt = new Float32Array(6);
  const R = 360;
  const peakArch = new Map();
  const peakLat = new Map();
  const latAt40 = new Map();

  for (const dir of DIRS) {
    const rad = dir * Math.PI / 180;
    const vx = Math.cos(rad) * R;
    const vy = Math.sin(rad) * R * DRAGON_ISO_SQUASH;
    const cx = 480 - vx / 2, cy = 350 - vy / 2;
    const tx = 480 + vx / 2, ty = 350 + vy / 2;
    let maxZ = 0, maxL = 0;
    for (let f = 0; f <= DRAGON_IMPACT_FRAME; f++) {
      evaluateDragonPoint(pt, 0, f, cx, cy, tx, ty, dir);
      if (pt[2] > maxZ) maxZ = pt[2];
      if (Math.abs(pt[3]) > maxL) maxL = Math.abs(pt[3]);
      if (f === 40) latAt40.set(dir, pt[3]);
    }
    peakArch.set(dir, maxZ);
    peakLat.set(dir, maxL);
    // Every heading is C0-continuous across the Beat 1 -> Beat 2 handoff (F035 -> F035.01).
    const p35 = new Float32Array(6);
    const p35Next = new Float32Array(6);
    evaluateDragonPoint(p35, 0, DRAGON_BEAT1_END_FRAME, cx, cy, tx, ty, dir);
    evaluateDragonPoint(p35Next, 0, DRAGON_BEAT1_END_FRAME + 0.01, cx, cy, tx, ty, dir);
    assert.ok(Math.hypot(p35Next[0] - p35[0], p35Next[1] - p35[1]) < 0.5, `dir=${dir} jumped at F035 handoff`);

    // Every heading arrives cleanly at its target at F065.
    evaluateDragonPoint(pt, 0, DRAGON_IMPACT_FRAME, cx, cy, tx, ty, dir);
    assert.ok(Math.hypot(pt[0] - tx, pt[1] - ty) < 1e-3, `dir=${dir} missed target at F065`);
  }

  // Top-down N/NE/NW arch higher than bottom-up S/SE/SW.
  assert.ok(peakArch.get(270) > peakArch.get(90), 'N (270) should arch higher than S (90)');
  assert.ok(peakArch.get(225) > peakArch.get(45), 'NW (225) should arch higher than SE (45)');
  assert.ok(peakArch.get(315) > peakArch.get(135), 'NE (315) should arch higher than SW (135)');

  // Bottom-up S has stronger foreshortened lateral wave than top-down N.
  assert.ok(peakLat.get(90) > peakLat.get(270), 'S (90) should have wider lateral spiral than N (270)');

  // Left/right mirror polarity on opposite horizontal/diagonal headings.
  assert.equal(Math.sign(latAt40.get(0)), -Math.sign(latAt40.get(180)));
  assert.equal(Math.sign(latAt40.get(45)), -Math.sign(latAt40.get(135)));
  assert.equal(Math.sign(latAt40.get(315)), -Math.sign(latAt40.get(225)));
});

test('DragonSpineGeometry builds smooth Verlet-lagged triangle-strip ribbon in recycled Float32Array buffers', () => {
  const ribbon = new DragonSpineGeometry({ segments: 24, maxHalfWidth: 28, trailSpanFrames: 18 });
  const posRef = ribbon.positions;
  const uvRef = ribbon.uvs;
  const idxRef = ribbon.indices;
  const spineRef = ribbon.spine;
  const headTxRef = ribbon.headTransform;

  const aMid = ribbon.update(48, 258, 350, 702, 350, 0);
  assert.equal(aMid, 1);
  assert.equal(ribbon.positions, posRef);
  assert.equal(ribbon.uvs, uvRef);
  assert.equal(ribbon.indices, idxRef);
  assert.equal(ribbon.spine, spineRef);
  assert.equal(ribbon.headTransform, headTxRef);

  for (let i = 0; i < ribbon.positions.length; i++) {
    assert.ok(Number.isFinite(ribbon.positions[i]), `Non-finite vertex at ${i}`);
  }
  // Ribbon has positive width near head/body and tapers to 0 at tail.
  const bodyIdx = 6 * 4;
  const bodyWidth = Math.hypot(
    ribbon.positions[bodyIdx] - ribbon.positions[bodyIdx + 2],
    ribbon.positions[bodyIdx + 1] - ribbon.positions[bodyIdx + 3],
  );
  const tailIdx = (ribbon.segments - 1) * 4;
  const tailWidth = Math.hypot(
    ribbon.positions[tailIdx] - ribbon.positions[tailIdx + 2],
    ribbon.positions[tailIdx + 1] - ribbon.positions[tailIdx + 3],
  );
  assert.ok(bodyWidth > 20, `Expected visible body width > 20, got ${bodyWidth}`);
  assert.ok(tailWidth < 1e-4, `Expected tapered tail width 0, got ${tailWidth}`);

  // Aftermath fade reaches 0 by DRAGON_AFTER_FADE_END_FRAME.
  assert.equal(ribbon.update(DRAGON_AFTER_FADE_END_FRAME, 258, 350, 702, 350, 0), 0);
});

test('Verlet spine lags and whips off the rigid sine rail, freezes on hit-stop, and resets cleanly on loop', () => {
  const ribbon = new DragonSpineGeometry({ segments: 24, maxHalfWidth: 28, trailSpanFrames: 18 });
  const cx = 258, cy = 350, tx = 702, ty = 350;
  const rigidPt = new Float32Array(6);

  // Step frame-by-frame through Beat 1 into Beat 2 spiral dive.
  let maxDeviation = 0;
  for (let f = 0; f <= 52; f++) {
    ribbon.update(f, cx, cy, tx, ty, 0);
    if (f >= 20) {
      // Compare mid-tail node (segment 14) against rigid mathematical sine-rail sampling.
      const u = 14 / (ribbon.segments - 1);
      evaluateDragonPoint(rigidPt, 0, Math.max(0, f - u * 18), cx, cy, tx, ty, 0);
      const sx = ribbon.spine[14 * 6];
      const sy = ribbon.spine[14 * 6 + 1];
      const dev = Math.hypot(sx - rigidPt[0], sy - rigidPt[1]);
      if (dev > maxDeviation) maxDeviation = dev;
    }
  }
  assert.ok(maxDeviation > 10, `Expected Verlet inertia/centrifugal deviation > 10 px from rigid rail, got ${maxDeviation}`);

  // Hit-stop freeze: calling update repeatedly with the same frame (F065) must not mutate spine positions.
  for (let f = 53; f <= DRAGON_IMPACT_FRAME; f++) ribbon.update(f, cx, cy, tx, ty, 0);
  const frozen = Float32Array.from(ribbon.positions);
  for (let k = 0; k < 6; k++) ribbon.update(DRAGON_IMPACT_FRAME, cx, cy, tx, ty, 0);
  for (let i = 0; i < frozen.length; i++) {
    assert.equal(ribbon.positions[i], frozen[i], `Spine moved during hit-stop at vertex index ${i}`);
  }

  // Loop restart at F000 resets spine cleanly back to caster.
  ribbon.update(0, cx, cy, tx, ty, 0);
  assert.ok(Math.abs(ribbon.spine[0] - cx) < 1e-3);
  assert.ok(Math.abs(ribbon.spine[1] - cy) < 1e-3);
  assert.equal(ribbon.headTransform[DRAGON_HEAD_TRANSFORM.A], 1);
  assert.equal(ribbon.headTransform[DRAGON_HEAD_TRANSFORM.D], 1);
});

test('Dynamic squash/stretch (Beat 1 squash vs Beat 2 stretch) and isometric 0.577 head banking/pitch shear across all 8 directions', () => {
  const ribbon = new DragonSpineGeometry({ segments: 24, maxHalfWidth: 28, trailSpanFrames: 18 });
  const R = 360;

  for (const dir of DIRS) {
    const rad = dir * Math.PI / 180;
    const vx = Math.cos(rad) * R;
    const vy = Math.sin(rad) * R * DRAGON_ISO_SQUASH;
    const cx = 480 - vx / 2, cy = 350 - vy / 2;
    const tx = 480 + vx / 2, ty = 350 + vy / 2;

    let minBeat1Stretch = 1;
    let maxBeat1Perp = 1;
    let maxBeat2Stretch = 1;
    let minBeat2Perp = 1;
    let maxAbsBank = 0;
    let maxAbsPitch = 0;
    let maxOffDiag = 0;

    for (let f = 0; f <= DRAGON_IMPACT_FRAME; f++) {
      ribbon.update(f, cx, cy, tx, ty, dir, DRAGON_ISO_SQUASH);
      const ht = ribbon.headTransform;
      for (let j = 0; j < ht.length; j++) {
        assert.ok(Number.isFinite(ht[j]), `Non-finite headTransform[${j}] at dir=${dir} f=${f}`);
      }
      const stretch = ht[DRAGON_HEAD_TRANSFORM.STRETCH_ALONG];
      const perp = ht[DRAGON_HEAD_TRANSFORM.SQUASH_PERP];
      const bank = Math.abs(ht[DRAGON_HEAD_TRANSFORM.BANK_RAD]);
      const pitch = Math.abs(ht[DRAGON_HEAD_TRANSFORM.PITCH_SHEAR]);
      const offDiag = Math.max(Math.abs(ht[DRAGON_HEAD_TRANSFORM.B]), Math.abs(ht[DRAGON_HEAD_TRANSFORM.C]));

      if (f >= 5 && f <= DRAGON_BEAT1_END_FRAME - 5) {
        if (stretch < minBeat1Stretch) minBeat1Stretch = stretch;
        if (perp > maxBeat1Perp) maxBeat1Perp = perp;
      }
      if (f >= DRAGON_BEAT1_END_FRAME + 5 && f <= DRAGON_IMPACT_FRAME - 5) {
        if (stretch > maxBeat2Stretch) maxBeat2Stretch = stretch;
        if (perp < minBeat2Perp) minBeat2Perp = perp;
      }
      if (bank > maxAbsBank) maxAbsBank = bank;
      if (pitch > maxAbsPitch) maxAbsPitch = pitch;
      if (offDiag > maxOffDiag) maxOffDiag = offDiag;
    }

    // Beat 1: subtle squash along travel axis (< 1) and expansion perpendicular (> 1).
    assert.ok(minBeat1Stretch < 0.92, `dir=${dir} Beat 1 stretchAlong=${minBeat1Stretch} should squash < 0.92`);
    assert.ok(maxBeat1Perp > 1.08, `dir=${dir} Beat 1 squashPerp=${maxBeat1Perp} should expand > 1.08`);

    // Beat 2: stretch along velocity vector (> 1) and volume-preserving narrowing (< 1).
    assert.ok(maxBeat2Stretch > 1.12, `dir=${dir} Beat 2 stretchAlong=${maxBeat2Stretch} should stretch > 1.12`);
    assert.ok(minBeat2Perp < 0.95, `dir=${dir} Beat 2 squashPerp=${minBeat2Perp} should narrow < 0.95`);

    // Isometric banking/tilt & pitch shear are active and safely bounded.
    assert.ok(maxAbsBank > 0.02 && maxAbsBank <= 0.27, `dir=${dir} bank=${maxAbsBank}`);
    assert.ok(maxAbsPitch > 0.02 && maxAbsPitch <= 0.23, `dir=${dir} pitch=${maxAbsPitch}`);
    assert.ok(maxOffDiag > 0.02, `dir=${dir} expected non-zero skew/shear matrix entries, got ${maxOffDiag}`);

    // Impact frame F065 returns cleanly to identity matrix.
    const ht = ribbon.headTransform;
    assert.ok(Math.abs(ht[DRAGON_HEAD_TRANSFORM.A] - 1) < 1e-4, `dir=${dir} F065 A=${ht[0]}`);
    assert.ok(Math.abs(ht[DRAGON_HEAD_TRANSFORM.B]) < 1e-4, `dir=${dir} F065 B=${ht[1]}`);
    assert.ok(Math.abs(ht[DRAGON_HEAD_TRANSFORM.C]) < 1e-4, `dir=${dir} F065 C=${ht[2]}`);
    assert.ok(Math.abs(ht[DRAGON_HEAD_TRANSFORM.D] - 1) < 1e-4, `dir=${dir} F065 D=${ht[3]}`);
  }
});

test('DragonEmberGeometry sheds embers from neck & spine in preallocated buffers, freezes on hit-stop, and decays cleanly', () => {
  const ribbon = new DragonSpineGeometry({ segments: 24, maxHalfWidth: 28, trailSpanFrames: 18 });
  const embers = new DragonEmberGeometry(48);
  const posRef = embers.positions;
  const cx = 258, cy = 350, tx = 702, ty = 350;

  let peakActive = 0;
  for (let f = 0; f <= 50; f++) {
    ribbon.update(f, cx, cy, tx, ty, 0);
    const active = embers.update(ribbon, f);
    if (active > peakActive) peakActive = active;
  }
  assert.equal(embers.positions, posRef);
  assert.ok(peakActive >= 12, `Expected active shed embers >= 12, got ${peakActive}`);
  for (let i = 0; i < embers.positions.length; i++) {
    assert.ok(Number.isFinite(embers.positions[i]), `Non-finite ember vertex at ${i}`);
  }

  // Hit-stop freeze: repeated frame keeps ember quads identical.
  const frozen = Float32Array.from(embers.positions);
  for (let k = 0; k < 5; k++) embers.update(ribbon, 50);
  for (let i = 0; i < frozen.length; i++) {
    assert.equal(embers.positions[i], frozen[i], `Ember moved during hit-stop at ${i}`);
  }

  // After impact + aftermath, embers stop emitting and decay to 0.
  for (let f = 51; f <= 95; f++) {
    ribbon.update(f, cx, cy, tx, ty, 0);
    embers.update(ribbon, f);
  }
  assert.equal(embers.activeCount, 0, 'Expected all embers to expire after aftermath');

  // Loop restart at F000 resets cleanly.
  ribbon.update(0, cx, cy, tx, ty, 0);
  assert.equal(embers.update(ribbon, 0), 0);
});

test('Zero-GC compliance: DragonSpineGeometry.step() + DragonEmberGeometry.step() triggers 0 GC events across 200,000 warmed frames', () => {
  const script = `
    import { DRAGON_ISO_SQUASH, DragonSpineGeometry, DragonEmberGeometry } from './runtime/dist/dragon-trajectory.js';
    const ribbon = new DragonSpineGeometry({ segments: 24, maxHalfWidth: 28, trailSpanFrames: 18 });
    const embers = new DragonEmberGeometry(48);
    const dirs = [0, 45, 90, 135, 180, 225, 270, 315];
    const p = ribbon.params;
    p[1] = 258; p[2] = 350; p[3] = 702; p[4] = 350; p[6] = DRAGON_ISO_SQUASH;
    function run(n) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        p[0] = i % 85;
        p[5] = dirs[(i / 85 | 0) & 7];
        ribbon.step();
        sum += ribbon.alphaBuf[0] + embers.step(ribbon);
      }
      return sum;
    }
    run(20000);
    global.gc();
    process.stdout.write('---WARMUP_DONE---\\n');
    const sum = run(200000);
    process.stdout.write('---MEASURE_DONE---\\n');
    if (!Number.isFinite(sum)) throw new Error('NaN');
  `;
  const out = execFileSync(process.execPath, ['--expose-gc', '--trace-gc', '--input-type=module', '-e', script], {
    cwd: new URL('../..', import.meta.url),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  const between = (out.split('---WARMUP_DONE---')[1] ?? '').split('---MEASURE_DONE---')[0] ?? '';
  const gcLines = between.split('\n').filter(line => /Scavenge|Mark-Compact|MinorMS/i.test(line));
  assert.equal(gcLines.length, 0, `Unexpected GC events during steady-state ribbon+ember updates:\n${gcLines.join('\n')}`);
});

test('InstancedPlayback.setAnchorMatrix transforms multi-tile sprites around a shared pivot without seam tearing', () => {
  const tileW = 128, tileH = 128;
  const tex = new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, tileW, tileH) });
  // 5 quads on frame 0: 1 ground quad (after=0) + 2x2 adjacent tiled dragon quads (after=1) sharing edges at x=140, y=-123.
  const rows = 5;
  const floats = new Float32Array(rows * QUAD_FLOATS);
  const bytes = new Uint8Array(rows * QUAD_BYTES);
  const specs = [
    { x: -74, y: -66, ax: 128, ay: 0, bx: 0, by: 109, flags: 0 },
    { x: 12, y: -251, ax: 128, ay: 0, bx: 0, by: 128, flags: FLAG_AFTER_ACTORS },
    { x: 140, y: -251, ax: 107, ay: 0, bx: 0, by: 128, flags: FLAG_AFTER_ACTORS },
    { x: 12, y: -123, ax: 128, ay: 0, bx: 0, by: 106, flags: FLAG_AFTER_ACTORS },
    { x: 140, y: -123, ax: 59, ay: 0, bx: 0, by: 106, flags: FLAG_AFTER_ACTORS },
  ];
  for (let r = 0; r < rows; r++) {
    const q = r * QUAD_FLOATS, b = r * QUAD_BYTES, s = specs[r];
    floats[q] = s.x; floats[q + 1] = s.y;
    floats[q + 2] = s.ax; floats[q + 3] = s.ay;
    floats[q + 4] = s.bx; floats[q + 5] = s.by;
    floats[q + 6] = 0; floats[q + 7] = 0; floats[q + 8] = 1; floats[q + 9] = 1;
    floats[q + 10] = 1;
    bytes[b] = 0; // anchor 0 (caster)
    bytes[b + 2] = s.flags;
  }
  const fakePack = {
    manifest: {
      durationMs: 1000,
      target: { x: 444, y: 0 },
      local: { peakQuads: rows },
      viewport: { peakQuads: 0 },
    },
    bakedRange: 444,
    frames: [tex],
    rowFrames: [new Uint32Array(rows), new Uint32Array(0)],
    track: {
      frameCount: 1,
      tMs: new Float64Array([0]),
      local: { offsets: new Uint32Array([0, rows]), floats, bytes, rows },
      viewport: { offsets: new Uint32Array([0, 0]), floats: new Float32Array(0), bytes: new Uint8Array(0), rows: 0 },
      shake: new Float32Array([0, 0]),
    },
    castMs: () => 1000,
  };

  const under = new Container(), over = new Container();
  const playback = new InstancedPlayback(fakePack, { caster: { x: 258, y: 350 }, target: { x: 702, y: 350 }, under, over, scale: 1 });
  // Non-identity banking + stretch + shear matrix matching a mid-dive headTransform.
  const diveMat = new Float32Array([1.18, 0.21, -0.17, 0.86]);
  playback.setAnchorOffset(0, 15, -24, true);
  playback.setAnchorMatrix(0, diveMat, 0, true);
  playback.update(0);

  const corner = (sprite, u, v) => {
    sprite.updateLocalTransform();
    const m = sprite.localTransform;
    const lx = u * tileW, ly = v * tileH;
    return [m.a * lx + m.c * ly + m.tx, m.b * lx + m.d * ly + m.ty];
  };
  const close = (p1, p2, label) => {
    assert.ok(Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) < 1e-4, `${label}: seam torn (${p1}) vs (${p2})`);
  };

  // Ground quad (under) must be untouched by afterActorsOnly offset and linear matrix.
  const ground = under.children[0];
  assert.equal(ground.visible, true);
  close(corner(ground, 0, 0), [258 - 74, 350 - 66], 'ground TL');
  close(corner(ground, 1, 1), [258 - 74 + 128, 350 - 66 + 109], 'ground BR');

  // 2x2 dragon tiles (over): shared seams must coincide with < 1e-4 px error.
  const [tl, tr, bl, br] = over.children;
  close(corner(tl, 1, 0), corner(tr, 0, 0), 'TL.TR vs TR.TL');
  close(corner(tl, 1, 1), corner(tr, 0, 1), 'TL.BR vs TR.BL');
  close(corner(tl, 0, 1), corner(bl, 0, 0), 'TL.BL vs BL.TL');
  close(corner(tl, 1, 1), corner(bl, 1, 0), 'TL.BR vs BL.TR');
  close(corner(tr, 0, 1), corner(br, 0, 0), 'TR.BL vs BR.TL');
  close(corner(bl, 1, 1), corner(br, 0, 1), 'BL.BR vs BR.BL');
  playback.destroy();
});

test('InstancedPlayback.setAnchorMatrix strictly scopes by afterActorsOnly, layerIndex, and spriteIndex independently of setAnchorOffset', () => {
  const tileW = 128, tileH = 128;
  const tex = new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, tileW, tileH) });
  // 4 quads on anchor 0:
  // row 0: ground ring (layer 0, after=0)
  // row 1: dragon head tile A (layer 1, after=1)
  // row 2: dragon head tile B (layer 1, after=1)
  // row 3: separate foreground aura on layer 2 (layer 2, after=1)
  const rows = 4;
  const floats = new Float32Array(rows * QUAD_FLOATS);
  const bytes = new Uint8Array(rows * QUAD_BYTES);
  const specs = [
    { x: -74, y: -66, ax: 128, ay: 0, bx: 0, by: 109, layer: 0, flags: 0 },
    { x: 12, y: -251, ax: 128, ay: 0, bx: 0, by: 128, layer: 1, flags: FLAG_AFTER_ACTORS },
    { x: 140, y: -251, ax: 107, ay: 0, bx: 0, by: 128, layer: 1, flags: FLAG_AFTER_ACTORS },
    { x: -40, y: -120, ax: 96, ay: 0, bx: 0, by: 96, layer: 2, flags: FLAG_AFTER_ACTORS },
  ];
  for (let r = 0; r < rows; r++) {
    const q = r * QUAD_FLOATS, b = r * QUAD_BYTES, s = specs[r];
    floats[q] = s.x; floats[q + 1] = s.y;
    floats[q + 2] = s.ax; floats[q + 3] = s.ay;
    floats[q + 4] = s.bx; floats[q + 5] = s.by;
    floats[q + 6] = 0; floats[q + 7] = 0; floats[q + 8] = 1; floats[q + 9] = 1;
    floats[q + 10] = 1;
    bytes[b] = 0; bytes[b + 1] = s.layer; bytes[b + 2] = s.flags;
  }
  const fakePack = {
    manifest: { durationMs: 1000, target: { x: 444, y: 0 }, local: { peakQuads: rows }, viewport: { peakQuads: 0 }, layers: ['ground', 'foreground', 'aura'] },
    bakedRange: 444,
    frames: [tex],
    rowFrames: [new Uint32Array(rows), new Uint32Array(0)],
    track: {
      frameCount: 1,
      tMs: new Float64Array([0]),
      local: { offsets: new Uint32Array([0, rows]), floats, bytes, rows },
      viewport: { offsets: new Uint32Array([0, 0]), floats: new Float32Array(0), bytes: new Uint8Array(0), rows: 0 },
      shake: new Float32Array([0, 0]),
    },
    castMs: () => 1000,
  };
  const under = new Container(), over = new Container();
  const playback = new InstancedPlayback(fakePack, { caster: { x: 258, y: 350 }, target: { x: 702, y: 350 }, under, over, scale: 1 });
  const diveMat = new Float32Array([1.18, 0.21, -0.17, 0.86]);
  const corner = (sprite, u, v) => {
    sprite.updateLocalTransform();
    const m = sprite.localTransform;
    const lx = u * tileW, ly = v * tileH;
    return [m.a * lx + m.c * ly + m.tx, m.b * lx + m.d * ly + m.ty];
  };
  const close = (p1, p2, label) => {
    assert.ok(Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) < 1e-4, `${label}: (${p1}) vs (${p2})`);
  };

  // Case A: afterActorsOnly=true + layerIndex=1 WITHOUT calling setAnchorOffset at all.
  playback.setAnchorMatrix(0, diveMat, 0, true, 1);
  playback.update(0);
  const ground = under.children[0];
  const [headA, headB, aura] = over.children;
  // Ground (layer 0, under) and aura (layer 2, over) must be completely untouched.
  close(corner(ground, 0, 0), [258 - 74, 350 - 66], 'layer filter keeps ground TL untouched');
  close(corner(ground, 1, 1), [258 - 74 + 128, 350 - 66 + 109], 'layer filter keeps ground BR untouched');
  close(corner(aura, 0, 0), [258 - 40, 350 - 120], 'layer filter keeps aura TL untouched');
  close(corner(aura, 1, 1), [258 - 40 + 96, 350 - 120 + 96], 'layer filter keeps aura BR untouched');
  // Dragon head tiles A & B (layer 1, over) must both be transformed and remain seam-locked.
  assert.ok(Math.hypot(corner(headA, 0, 0)[0] - (258 + 12), corner(headA, 0, 0)[1] - (350 - 251)) > 5, 'headA must be transformed');
  close(corner(headA, 1, 0), corner(headB, 0, 0), 'headA.TR vs headB.TL seam');
  close(corner(headA, 1, 1), corner(headB, 0, 1), 'headA.BR vs headB.BL seam');

  // Case B: spriteIndex=1 targets ONLY row 1 (headA); row 2 (headB), ground, and aura stay untouched.
  playback.setAnchorMatrix(0, diveMat, 0, true, 1, 1);
  playback.update(0);
  close(corner(ground, 0, 0), [258 - 74, 350 - 66], 'spriteIndex filter keeps ground untouched');
  close(corner(headB, 0, 0), [258 + 140, 350 - 251], 'spriteIndex=1 keeps headB TL untouched');
  close(corner(headB, 1, 1), [258 + 140 + 107, 350 - 251 + 128], 'spriteIndex=1 keeps headB BR untouched');
  close(corner(aura, 0, 0), [258 - 40, 350 - 120], 'spriteIndex=1 keeps aura untouched');
  assert.ok(Math.hypot(corner(headA, 1, 0)[0] - (258 + 12 + 128), corner(headA, 1, 0)[1] - (350 - 251)) > 5, 'spriteIndex=1 transforms headA');

  // Case C: clearing matrix restores identity for all rows.
  playback.setAnchorMatrix(0, null);
  playback.update(0);
  close(corner(headA, 0, 0), [258 + 12, 350 - 251], 'cleared matrix restores headA TL');
  playback.destroy();
});

test('Zero-GC compliance: DragonRibbonMesh.update() and InstancedPlayback.draw() with setAnchorMatrix allocate 0 B/frame and trigger 0 GC events across 100,000 warmed frames', () => {
  const script = `
    import v8 from 'node:v8';
    import { Container, Rectangle, Texture } from 'pixi.js';
    import { DRAGON_ISO_SQUASH, DragonRibbonMesh } from './runtime/dist/dragon-trajectory.js';
    import { FLAG_AFTER_ACTORS, InstancedPlayback, QUAD_BYTES, QUAD_FLOATS } from './runtime/dist/instanced.js';

    function newSpaceUsed() {
      for (const s of v8.getHeapSpaceStatistics()) {
        if (s.space_name === 'new_space') return s.space_used_size;
      }
      return 0;
    }

    const ribbonMesh = new DragonRibbonMesh({ segments: 24, maxHalfWidth: 28, trailSpanFrames: 18, emberCount: 48 });
    const dirs = [0, 45, 90, 135, 180, 225, 270, 315];

    const tex = new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, 128, 128) });
    const rows = 5;
    const floats = new Float32Array(rows * QUAD_FLOATS);
    const bytes = new Uint8Array(rows * QUAD_BYTES);
    const specs = [
      { x: -74, y: -66, ax: 128, ay: 0, bx: 0, by: 109, layer: 0, flags: 0 },
      { x: 12, y: -251, ax: 128, ay: 0, bx: 0, by: 128, layer: 1, flags: FLAG_AFTER_ACTORS },
      { x: 140, y: -251, ax: 107, ay: 0, bx: 0, by: 128, layer: 1, flags: FLAG_AFTER_ACTORS },
      { x: 12, y: -123, ax: 128, ay: 0, bx: 0, by: 106, layer: 1, flags: FLAG_AFTER_ACTORS },
      { x: 140, y: -123, ax: 59, ay: 0, bx: 0, by: 106, layer: 1, flags: FLAG_AFTER_ACTORS },
    ];
    for (let r = 0; r < rows; r++) {
      const q = r * QUAD_FLOATS, b = r * QUAD_BYTES, s = specs[r];
      floats[q] = s.x; floats[q + 1] = s.y;
      floats[q + 2] = s.ax; floats[q + 3] = s.ay;
      floats[q + 4] = s.bx; floats[q + 5] = s.by;
      floats[q + 6] = 0; floats[q + 7] = 0; floats[q + 8] = 1; floats[q + 9] = 1;
      floats[q + 10] = 1;
      bytes[b] = 0; bytes[b + 1] = s.layer; bytes[b + 2] = s.flags;
    }
    const fakePack = {
      manifest: { durationMs: 1800, target: { x: 444, y: 0 }, local: { peakQuads: rows }, viewport: { peakQuads: 0 }, layers: ['ground', 'foreground'] },
      bakedRange: 444,
      frames: [tex],
      rowFrames: [new Uint32Array(rows), new Uint32Array(0)],
      track: {
        frameCount: 1,
        tMs: new Float64Array([0]),
        local: { offsets: new Uint32Array([0, rows]), floats, bytes, rows },
        viewport: { offsets: new Uint32Array([0, 0]), floats: new Float32Array(0), bytes: new Uint8Array(0), rows: 0 },
        shake: new Float32Array([0, 0]),
      },
      castMs: () => 1800,
    };
    const under = new Container(), over = new Container();
    const playback = new InstancedPlayback(fakePack, { caster: { x: 258, y: 350 }, target: { x: 702, y: 350 }, under, over, scale: 1 });
    const diveMat = new Float32Array([1.18, 0.21, -0.17, 0.86]);

    function stepRibbon(n) {
      for (let i = 0; i < n; i++) {
        ribbonMesh.update(i % 85, 258, 350, 702, 350, dirs[(i / 85 | 0) & 7], DRAGON_ISO_SQUASH);
      }
    }
    function stepDrawMatrix(n) {
      for (let i = 0; i < n; i++) {
        playback.setAnchorOffset(0, 15, -24, true);
        playback.setAnchorMatrix(0, diveMat, 0, true, 1);
        playback.update(0);
      }
    }
    function stepCombined(n) {
      for (let i = 0; i < n; i++) {
        const f = i % 85;
        ribbonMesh.update(f, 258, 350, 702, 350, dirs[(i / 85 | 0) & 7], DRAGON_ISO_SQUASH);
        const hs = ribbonMesh.spine.headSample;
        if (f < 65) {
          playback.setAnchorOffset(0, hs[4] * 0.65, hs[5] * 0.65, true);
          playback.setAnchorMatrix(0, ribbonMesh.spine.headTransform, 0, true, 1);
        } else {
          playback.setAnchorOffset(0, 0, 0, true);
          playback.setAnchorMatrix(0, null);
        }
        playback.update(0);
      }
    }

    stepRibbon(30000);
    stepDrawMatrix(30000);
    stepCombined(30000);
    global.gc();

    const p0 = newSpaceUsed(); const p1 = newSpaceUsed(); const p2 = newSpaceUsed();
    const probeOverhead = p2 - p1;
    const N = 100000;

    function measure(tag, fn) {
      global.gc();
      fn(N); // discard first window after GC
      process.stdout.write('---' + tag + '_START---\\n');
      const a = newSpaceUsed();
      fn(N);
      const b = newSpaceUsed();
      process.stdout.write('---' + tag + '_END---\\n');
      const net = Math.max(0, (b - a) - probeOverhead);
      process.stdout.write('METRIC ' + tag + ' ' + net + ' ' + (net / N).toFixed(6) + '\\n');
    }

    measure('RIBBON', stepRibbon);
    measure('DRAW_MATRIX', stepDrawMatrix);
    measure('COMBINED', stepCombined);
  `;
  const out = execFileSync(process.execPath, ['--expose-gc', '--trace-gc', '--max-semi-space-size=64', '--input-type=module', '-e', script], {
    cwd: new URL('../..', import.meta.url),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  for (const tag of ['RIBBON', 'DRAW_MATRIX', 'COMBINED']) {
    const between = (out.split(`---${tag}_START---`)[1] ?? '').split(`---${tag}_END---`)[0] ?? '';
    const gcLines = between.split('\n').filter(line => /Scavenge|Mark-Compact|MinorMS/i.test(line));
    assert.equal(gcLines.length, 0, `Unexpected GC events during ${tag}:\n${gcLines.join('\n')}`);
    const m = out.match(new RegExp(`METRIC ${tag} (\\d+) ([0-9.]+)`));
    assert.ok(m, `Missing metric line for ${tag}`);
    const bPerFrame = Number(m[2]);
    assert.ok(bPerFrame < 0.05, `${tag} allocated ${bPerFrame} B/frame (>= 0.05 B/frame)`);
  }
});
