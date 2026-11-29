// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// The first-load cameo's script: from any layout it is a ~15 s, continuous visit by a dummy small enough for the header bar that starts and ends
// inside the rift, walks at a walking pace along the ground in the direction it faces (so its footsteps never slide), is only in the rift's dark
// while the rift is wide open, stops where the logo is, and gives the same frame for the same time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({ entryPoints: [new URL('../src/intro/script.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' });
const { buildScript, layoutOf, newFrame, SQUASH, FLOOR_DEPTH, HELLO, LINE1, LINE2 } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

const logoAt = left => ({ left, top: 15, right: left + 122, bottom: 41 });
const LAYOUTS = [[320, 16], [375, 16], [390, 16], [768, 24], [1024, 24], [1440, 97], [1920, 337]].map(([vw, left]) => ({ vw, g: layoutOf(vw, 57, logoAt(left)) }));
const fr = () => newFrame();

test('every layout puts a small dummy in the header, the rift to the right of the logo inside the page, with room to walk', () => {
  for (const { vw, g } of LAYOUTS) {
    assert.ok(g.scale >= 0.32 && g.scale <= 0.45, `${vw}: scale ${g.scale}`);
    assert.ok(g.floor - 106 * g.scale >= 3 && g.floor <= 57, `${vw}: the figure does not fit in the 57 px header (feet ${g.floor}, top ${g.floor - 106 * g.scale})`);
    assert.ok(g.stop > g.logo.right && g.stop < g.rift, `${vw}: stop ${g.stop} between logo and rift ${g.rift}`);
    assert.ok(g.rift <= vw - 40, `${vw}: rift ${g.rift} off the page`);
    assert.ok(g.rift - g.stop >= 60, `${vw}: only ${g.rift - g.stop} px to walk`);
  }
});

test('the visit is about 15 seconds, starts hidden at the back of the rift and ends hidden again', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    assert.ok(s.duration > 13500 && s.duration < 16500, `${vw}: ${s.duration} ms`);
    s.frameAt(0, f); assert.equal(f.visible, false); assert.equal(f.x, g.rift + 6); assert.equal(f.y, g.floor - FLOOR_DEPTH); assert.equal(f.depth, 1);
    s.frameAt(s.duration, f); assert.equal(f.visible, false); assert.ok(f.rift.len < 0.01 && f.rift.open < 0.01, `${vw}: the rift is not sealed at the end`);
    assert.ok(s.bursts.every((b, i) => b >= 0 && b < s.duration && (i === 0 || b > s.bursts[i - 1])));
  }
});

test('position, heading and footsteps are continuous, and nothing is outside its range', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr(), prev = fr();
    s.frameAt(0, prev);
    for (let t = 4; t <= s.duration; t += 4) {
      s.frameAt(t, f);
      assert.ok(Math.abs(f.x - prev.x) <= 1 && Math.abs(f.y - prev.y) <= 1, `${vw}: position jumps at ${t}`);
      assert.ok(Math.abs(f.depth - prev.depth) <= 0.02 && Math.abs(f.alpha - prev.alpha) <= 0.05, `${vw}: depth or opacity jumps at ${t}`);
      assert.ok(Math.abs(f.facing - prev.facing) <= 3, `${vw}: heading jumps ${f.facing - prev.facing} at ${t}`);
      assert.ok(f.dist >= prev.dist - 1e-9, `${vw}: walks backwards at ${t}`);
      assert.ok(f.gait >= 0 && f.gait <= 1 && f.wave >= 0 && f.wave <= 1 && f.point >= 0 && f.point <= 1, `${vw}: out of range at ${t}`);
      assert.ok(f.rift.len >= 0 && f.rift.len <= 1 && f.rift.open >= 0 && f.rift.open <= 1 && f.rift.glow >= 0, `${vw}: rift out of range at ${t}`);
      assert.ok([...f.face].every(Number.isFinite) && Math.abs(f.face[9]) < 0.45, `${vw}: bad face at ${t}`);
      assert.ok(f.caption.alpha >= 0 && f.caption.alpha <= 1 && f.caption.chars1 <= LINE1.length && f.caption.chars2 <= LINE2.length && (f.caption.id !== 1 || f.caption.chars1 <= HELLO.length));
      prev.x = f.x; prev.y = f.y; prev.facing = f.facing; prev.dist = f.dist; prev.depth = f.depth; prev.alpha = f.alpha;
    }
  }
});

test('walking is at a walking pace, along the ground in the direction it faces, with footsteps that cover exactly the ground it covers', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), a = fr(), b = fr();
    let walked = 0, fastest = 0;
    for (let t = 0; t < s.duration; t += 4) {
      s.frameAt(t, a); s.frameAt(t + 4, b);
      fastest = Math.max(fastest, (b.dist - a.dist) / 0.004);
      if (a.gait < 0.9 || b.gait < 0.9) continue;
      const dx = b.x - a.x, dy = b.y - a.y, move = Math.hypot(dx, dy / SQUASH) / g.scale;
      if (move < 0.01) continue;
      walked += move;
      const th = a.facing * Math.PI / 180, hx = Math.cos(th), hy = Math.sin(th) * SQUASH;
      assert.ok((dx * hx + dy * hy) / (Math.hypot(dx, dy) * Math.hypot(hx, hy)) > Math.cos(12 * Math.PI / 180), `${vw}: at ${t} it moves (${dx.toFixed(3)}, ${dy.toFixed(3)}) while facing ${a.facing.toFixed(1)}`);
      assert.ok(Math.abs((b.dist - a.dist) - move) <= 0.02 * move + 1e-6, `${vw}: at ${t} the feet cover ${b.dist - a.dist} but the body ${move}`);
    }
    assert.ok(walked > 250, `${vw}: only ${walked} figure px walked`);
    assert.ok(fastest <= 85, `${vw}: it hurries at ${fastest} figure px/s`);
  }
});

test('the dummy is only in the rifts dark while the rift is wide open, steps out heading down-left and goes in heading up-right', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let cameOut = false, wentIn = false, deepest = 0;
    for (let t = 0; t <= s.duration; t += 8) {
      s.frameAt(t, f);
      if (f.visible && f.depth > 0.01) {
        assert.ok(f.rift.open >= 0.9 && f.rift.len >= 0.99, `${vw}: at ${t} the dummy is ${f.depth} deep in a rift that is open ${f.rift.open}`);
        if (f.depth > 0.4) assert.ok(Math.abs(f.x - g.rift) <= 13, `${vw}: at ${t} the dummy is ${f.depth} deep but ${f.x - g.rift} px from the middle of the rift`);
        if (f.depth < 0.7 && f.facing > 0) { cameOut = true; assert.ok(Math.abs(f.facing - 135) < 0.5, `${vw}: comes out facing ${f.facing}`); }
        if (f.depth < 0.7 && f.facing < 0) { wentIn = true; assert.ok(Math.abs(f.facing + 45) < 0.5, `${vw}: goes in facing ${f.facing}`); }
        deepest = Math.max(deepest, f.depth);
      }
    }
    assert.ok(cameOut && wentIn && deepest > 0.99, `${vw}: ${JSON.stringify({ cameOut, wentIn, deepest })}`);
  }
});

test('it waves facing the page, stops at the logo to point at it, and each speech bubble is typed in full', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let waved = false, pointed = false, hello = 0, line1 = 0, line2 = 0, bubbles = new Set(), pulses = 0, wasPulse = false;
    for (let t = 0; t <= s.duration; t += 8) {
      s.frameAt(t, f);
      if (f.wave > 0.99) { waved = true; assert.ok(Math.abs(f.facing - 90) < 1, `${vw}: waves facing ${f.facing}`); assert.equal(f.gait, 0); assert.equal(f.depth, 0); }
      if (f.point > 0.99) { pointed = true; assert.ok(Math.abs(f.x - g.stop) < 0.5, `${vw}: points from ${f.x}, not the stop ${g.stop}`); assert.equal(f.gait, 0); assert.ok(f.aimX < -3 && Math.hypot(f.aimX, f.aimY + 80) < 36.01, `${vw}: aim ${f.aimX},${f.aimY} is not toward the logo on the left`); }
      if (f.caption.id) bubbles.add(f.caption.id);
      if (f.caption.id === 1) hello = Math.max(hello, f.caption.chars1);
      if (f.caption.id === 2) { line1 = Math.max(line1, f.caption.chars1); line2 = Math.max(line2, f.caption.chars2); }
      if (f.pulse >= 0 && !wasPulse) pulses++;
      wasPulse = f.pulse >= 0;
    }
    assert.ok(waved && pointed, `${vw}: no wave or no point`);
    assert.deepEqual([hello, line1, line2, [...bubbles].join(), pulses], [HELLO.length, LINE1.length, LINE2.length, '1,2', 1], `${vw}`);
  }
});

test('the same time always gives the same frame, however it was reached', () => {
  const g = LAYOUTS[5].g, s = buildScript(g), a = fr(), b = fr();
  s.frameAt(4321, a); s.frameAt(100, b); s.frameAt(6500, b); s.frameAt(4321, b);
  assert.deepEqual({ ...a, face: [...a.face] }, { ...b, face: [...b.face] });
});
