// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// The first-load cameo's script: from any layout it is a ~15 s, continuous visit by a dummy small enough for the header bar that starts and ends
// inside the door, walks at a walking pace along the ground in the direction it faces (so its footsteps never slide), is only in the door's dark
// while the door is wide open, stops where the logo is, and gives the same frame for the same time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({ entryPoints: [new URL('../src/intro/script.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' });
const { buildScript, layoutOf, newFrame, SQUASH, FLOOR_DEPTH, LINE1, LINE2 } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

const logoAt = left => ({ left, top: 15, right: left + 122, bottom: 41 });
const LAYOUTS = [[320, 16], [375, 16], [390, 16], [768, 24], [1024, 24], [1440, 97], [1920, 337]].map(([vw, left]) => ({ vw, g: layoutOf(vw, 57, logoAt(left)) }));
const fr = () => newFrame();

test('every layout puts a small dummy in the header, the door to the right of the logo inside the page, with room to walk', () => {
  for (const { vw, g } of LAYOUTS) {
    assert.ok(g.scale >= 0.32 && g.scale <= 0.45, `${vw}: scale ${g.scale}`);
    assert.ok(g.floor - FLOOR_DEPTH - 106 * g.scale >= 2 && g.floor <= 57, `${vw}: the figure does not fit in the 57 px header (feet ${g.floor}, top at the back of the stage ${g.floor - FLOOR_DEPTH - 106 * g.scale})`);
    assert.ok(g.stop > g.logo.right && g.stop < g.door, `${vw}: stop ${g.stop} between logo and door ${g.door}`);
    assert.ok(g.door <= vw - 40, `${vw}: door ${g.door} off the page`);
    assert.ok(g.door - g.stop >= 60, `${vw}: only ${g.door - g.stop} px to walk`);
  }
});

test('the visit is about 15 seconds, starts hidden at the back of the door and ends hidden again', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    assert.ok(s.duration > 13500 && s.duration < 16500, `${vw}: ${s.duration} ms`);
    s.frameAt(0, f); assert.equal(f.visible, false); assert.equal(f.x, g.door + 2); assert.equal(f.y, g.floor - FLOOR_DEPTH); assert.equal(f.depth, 1);
    s.frameAt(s.duration, f); assert.equal(f.visible, false); assert.ok(f.door.rise < 0.01 && f.door.open < 0.01, `${vw}: the door is not sealed at the end`);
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
      assert.ok(f.door.rise >= 0 && f.door.rise <= 1 && f.door.open >= 0 && f.door.open <= 1 && f.door.glow >= 0, `${vw}: door out of range at ${t}`);
      assert.ok([...f.face].every(Number.isFinite) && Math.abs(f.face[9]) < 0.45, `${vw}: bad face at ${t}`);
      assert.ok(f.caption.alpha >= 0 && f.caption.alpha <= 1 && f.caption.chars1 <= LINE1.length && f.caption.chars2 <= LINE2.length && (f.caption.id === 0 || f.caption.id === 1));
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

test('the dummy is only in the doorway while the door is wide open: it steps out heading down-left and goes in heading up-right', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let cameOut = false, wentIn = false, deepest = 0;
    for (let t = 0; t <= s.duration; t += 8) {
      s.frameAt(t, f);
      if (!f.visible || f.depth <= 0.01) continue;
      assert.ok(f.door.open >= 0.9 && f.door.rise >= 0.99, `${vw}: at ${t} the dummy is in the mouth of a door that is open ${f.door.open}`);
      assert.ok(f.x <= g.door + 2.001 && f.x > g.door - 20, `${vw}: at ${t} the dummy is in the mouth but ${f.x - g.door} px from the door`);
      if (t < s.duration / 2) { cameOut = true; assert.ok(f.facing >= 134.5 && f.facing <= 180.5, `${vw}: steps out facing ${f.facing}`); }
      else { wentIn = true; assert.ok(f.facing >= -45.5 && f.facing <= 0.5, `${vw}: goes in facing ${f.facing}`); }
      deepest = Math.max(deepest, f.depth);
    }
    assert.ok(cameOut && wentIn && deepest > 0.99, `${vw}: ${JSON.stringify({ cameOut, wentIn, deepest })}`);
  }
});

test('it waves facing the page, stops at the logo to point at it, and each speech bubble is typed in full', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let waved = false, pointed = false, line1 = 0, line2 = 0, bubbles = new Set(), pulses = 0, wasPulse = false;
    for (let t = 0; t <= s.duration; t += 8) {
      s.frameAt(t, f);
      if (f.wave > 0.99) { waved = true; assert.ok(Math.abs(f.facing - 90) < 1, `${vw}: waves facing ${f.facing}`); assert.equal(f.gait, 0); assert.equal(f.depth, 0); }
      if (f.point > 0.99) { pointed = true; assert.ok(Math.abs(f.x - g.stop) < 0.5, `${vw}: points from ${f.x}, not the stop ${g.stop}`); assert.equal(f.gait, 0); assert.ok(f.aimX < -3 && Math.hypot(f.aimX, f.aimY + 80) < 36.01, `${vw}: aim ${f.aimX},${f.aimY} is not toward the logo on the left`); }
      if (f.caption.id) bubbles.add(f.caption.id);
      if (f.caption.id === 1) { line1 = Math.max(line1, f.caption.chars1); line2 = Math.max(line2, f.caption.chars2); }
      if (f.pulse >= 0 && !wasPulse) pulses++;
      wasPulse = f.pulse >= 0;
    }
    assert.ok(waved && pointed, `${vw}: no wave or no point`);
    assert.deepEqual([line1, line2, [...bubbles].join(), pulses], [LINE1.length, LINE2.length, '1', 1], `${vw}`);
  }
});

test('the only words are one greeting by name: "Hi, I\'m Nhơn." then "Welcome to lenhon.dev" (no "Hello!", no Bon)', () => {
  assert.equal(LINE1, "Hi, I'm Nhơn.");
  assert.equal(LINE2, 'Welcome to lenhon.dev');
  assert.doesNotMatch(LINE1 + LINE2, /Bon|Hello/);
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let first = -1, last = -1;
    for (let t = 0; t <= s.duration; t += 5) { s.frameAt(t, f); if (f.caption.id) { if (first < 0) first = t; last = t; } }
    // a single bubble, up for a bit over four seconds, beginning once Bon has reached the logo (well after the wave)
    assert.ok(first > 7000 && last - first > 3000 && last - first < 5200, `${vw}: bubble from ${first} to ${last}`);
  }
});

test('the same time always gives the same frame, however it was reached', () => {
  const g = LAYOUTS[5].g, s = buildScript(g), a = fr(), b = fr();
  s.frameAt(4321, a); s.frameAt(100, b); s.frameAt(6500, b); s.frameAt(4321, b);
  assert.deepEqual({ ...a, face: [...a.face] }, { ...b, face: [...b.face] });
});

test('the logo goes soft like a television losing its picture, stays soft, and snaps sharp the instant Bon touches it, with a flash', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let peak = 0, from = -1, until = -1, prev = 0, pulseAt = -1, snaps = 0, snapAt = -1, flashFrom = -1, flashTo = -1;
    for (let t = 0; t <= s.duration; t += 5) {
      s.frameAt(t, f);
      assert.ok(f.blur >= 0 && f.blur <= 1 && f.flash >= 0 && f.flash <= 1, `${vw}@${t}: blur ${f.blur} flash ${f.flash}`);
      if (f.blur < prev - 0.5) { snaps++; snapAt = t; } // the one deliberate jump: sharp at once
      else assert.ok(f.blur >= prev - 0.08 || f.blur === 0, `${vw}@${t}: blur falls gradually ${prev} -> ${f.blur}`);
      assert.ok(f.blur < prev + 0.08, `${vw}@${t}: blur jumps up ${prev} -> ${f.blur}`);
      prev = f.blur; peak = Math.max(peak, f.blur);
      if (f.blur > 0.02) { if (from < 0) from = t; until = t; }
      if (f.flash > 0) { if (flashFrom < 0) flashFrom = t; flashTo = t; }
      if (pulseAt < 0 && f.pulse >= 0) pulseAt = t;
      if (f.pulse >= 0) assert.equal(f.blur, 0, `${vw}@${t}: still soft while the highlight is on`);
      if (t < 1100 || t > s.duration - 4000) assert.equal(f.blur, 0, `${vw}@${t}: soft with no Bon on stage`);
      if (f.flash > 0) assert.equal(f.blur, 0, `${vw}@${t}: flash while still soft`);
    }
    assert.ok(peak > 0.95, `${vw}: never really soft (${peak})`);
    assert.equal(snaps, 1, `${vw}: ${snaps} sudden changes of focus`);
    assert.ok(Math.abs(snapAt - pulseAt) <= 10, `${vw}: snaps sharp at ${snapAt}, the gold frame starts at ${pulseAt}`);
    assert.ok(Math.abs(flashFrom - pulseAt) <= 10 && flashTo - flashFrom <= 230 && flashTo - flashFrom >= 150, `${vw}: flash ${flashFrom}..${flashTo} against the touch at ${pulseAt}`);
    assert.ok(until - from < 4400 && until - from > 2500, `${vw}: soft for ${until - from} ms`);
  }
  { const s = buildScript(LAYOUTS[0].g), f = fr(); s.frameAt(0, f); assert.equal(f.blur, 0); s.frameAt(s.duration, f); assert.equal(f.blur, 0); }
});

test('the ink wash blooms once, while the highlight is on, and is at rest (0) everywhere else', () => {
  for (const { vw, g } of LAYOUTS) {
    const s = buildScript(g), f = fr();
    let peak = 0, from = -1, until = -1, prev = 0, pulseAt = -1;
    for (let t = 0; t <= s.duration; t += 10) {
      s.frameAt(t, f);
      assert.ok(f.bloom >= 0 && f.bloom <= 1, `${vw}@${t}: bloom ${f.bloom}`);
      assert.ok(Math.abs(f.bloom - prev) < 0.06, `${vw}@${t}: bloom jumps ${prev} -> ${f.bloom}`);
      prev = f.bloom; peak = Math.max(peak, f.bloom);
      if (f.bloom > 0) { if (from < 0) from = t; until = t; }
      if (pulseAt < 0 && f.pulse >= 0) pulseAt = t;
    }
    assert.ok(peak > 0.98, `${vw}: never really blooms (${peak})`);
    assert.ok(from >= pulseAt - 300 && until <= pulseAt + 2000, `${vw}: bloom ${from}..${until} is not around the highlight at ${pulseAt}`);
    s.frameAt(0, f); assert.equal(f.bloom, 0); s.frameAt(s.duration, f); assert.equal(f.bloom, 0);
  }
});
