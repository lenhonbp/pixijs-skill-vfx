// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// The stick figure's renderer-free core: walking never slides a foot, the same inputs always solve to the same joints, the limbs layer by facing,
// the face shows only where it faces the camera, and a cast's right hand reaches the pack's anchor in all eight facings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = async entry => {
  const out = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
};
const core = await bundle('../src/stick-core.ts');
const { createFigure, walk, wave, RELAXED, STRIDE, FACES, ANR, ANL, HDR, SHR, BACK, MID, FRONT, FR, FL } = core;
const SQUASH = 1 / Math.sqrt(3);
const DIRS = [0, 45, 90, 135, 180, -135, -90, -45];
const solved = (facing, fill) => { const f = createFigure(SQUASH); f.setFacing(facing); fill(f); f.solve(); return f; };

test('walking: stance feet stay planted while the body goes by (no sliding), and no foot sinks into the ground', () => {
  const f = createFigure(SQUASH); f.setFacing(0);
  const worldR = new Map(), worldL = new Map(); // stance number -> where that foot is on the ground
  const note = (m, n, x) => m.set(n, [...(m.get(n) ?? []), x]);
  for (let d = 0; d < STRIDE * 3; d += 0.5) {
    walk(f.pose, d, 1); f.solve();
    assert.ok(f.pose[FR + 2] >= 0 && f.pose[FL + 2] >= 0, 'foot below the ground at ' + d);
    assert.ok(f.pose[FR + 2] <= 11.001 && f.pose[FL + 2] <= 11.001, 'foot lifted too high at ' + d);
    const phase = d % STRIDE;
    if (phase >= STRIDE / 2 + 0.5 && phase < STRIDE - 0.5) note(worldR, Math.floor(d / STRIDE), d + f.JX[ANR]); // right foot on the ground
    if (phase >= 0.5 && phase < STRIDE / 2 - 0.5) note(worldL, Math.floor(d / STRIDE), d + f.JX[ANL]);          // left foot on the ground
  }
  for (const [name, stances] of [['right', worldR], ['left', worldL]]) {
    assert.equal(stances.size, 3);
    for (const xs of stances.values()) assert.ok(Math.max(...xs) - Math.min(...xs) < 0.6, `${name} foot slides ${Math.max(...xs) - Math.min(...xs)} px over a stance`);
  }
});

test('walking: zero stride is the relaxed stance, and the same distance is always the same step', () => {
  const p = new Float64Array(19); walk(p, 123.4, 0);
  assert.deepEqual([...p], [...RELAXED]);
  const a = new Float64Array(19), b = new Float64Array(19);
  walk(a, 77.7, 0.8); walk(b, 3.1, 0.2); walk(b, 77.7, 0.8);
  assert.deepEqual([...a], [...b]);
  const f1 = solved(0, f => walk(f.pose, 40, 1)), f2 = solved(0, f => walk(f.pose, 40, 1));
  assert.deepEqual([...f1.JX], [...f2.JX]); assert.deepEqual([...f1.JY], [...f2.JY]);
});

test('waving: the hand goes above the shoulder and waves from side to side; with no wave the pose is untouched', () => {
  const rest = solved(90, f => f.pose.set(RELAXED));
  const up = solved(90, f => { f.pose.set(RELAXED); wave(f.pose, 0, 1); });
  assert.ok(up.JY[HDR] < up.JY[SHR] - 15, 'hand is not raised');
  const xs = Array.from({ length: 17 }, (_, i) => i * 25).map(t => solved(90, f => { f.pose.set(RELAXED); wave(f.pose, t, 1); }).JX[HDR]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 12, 'hand does not wave');
  const none = solved(90, f => { f.pose.set(RELAXED); wave(f.pose, 50, 0); });
  assert.deepEqual([...none.JX], [...rest.JX]);
});

test('layers follow the facing: the arm toward the camera is in front, and facing the camera both arms are, with the legs beside the torso', () => {
  const at = deg => { const f = createFigure(SQUASH); f.setFacing(deg); return f.layer; };
  assert.equal(at(0).armR, FRONT); assert.equal(at(0).armL, BACK);
  assert.equal(at(180).armR, BACK); assert.equal(at(180).armL, FRONT);
  assert.deepEqual([at(90).armR, at(90).armL, at(90).legR, at(90).legL], [FRONT, FRONT, MID, MID]);
  assert.deepEqual([at(-90).armR, at(-90).armL, at(-90).legR, at(-90).legL], [BACK, BACK, MID, MID]);
});

test('the face shows from the front and in profile, and not from behind', () => {
  for (const deg of DIRS) {
    const f = solved(deg, fig => { fig.pose.set(RELAXED); fig.look.set(FACES.hello); });
    const shown = f.face.eyeR || f.face.eyeL || f.face.mouth;
    assert.equal(shown, deg !== -135 && deg !== -90 && deg !== -45, 'facing ' + deg);
  }
});

test('a cast brings the right hand to the pack anchor in all eight facings', () => {
  for (const deg of DIRS) {
    const a = deg * Math.PI / 180, ax = 26 * Math.cos(a) - 4 * Math.sin(a), ay = (26 * Math.sin(a) + 4 * Math.cos(a)) * SQUASH - 62;
    const f = createFigure(SQUASH); f.setTimeline({ move: 'thrust', windup: 0, release: 100 }); f.setFacing(deg); f.cast(250, 250, ax, ay);
    assert.ok(Math.hypot(f.JX[HDR] - ax, f.JY[HDR] - ay) < 1.5, 'hand missed the anchor facing ' + deg);
  }
});

test('moves, moods and cue timing are chosen from the skill', () => {
  const { moveFor, moodFor, timelineOf, facingOf } = core;
  assert.deepEqual(['attack', 'channel', 'aoe', 'buff', 'control', 'debuff'].map(c => moveFor(c, 'x')), ['thrust', 'thrust', 'slam', 'open', 'point', 'point']);
  assert.deepEqual(['attack', 'channel', 'aoe', 'buff', 'control', 'debuff'].map(c => moodFor(c, 'x')), ['fierce', 'focus', 'roar', 'joy', 'smirk', 'sneer']);
  assert.equal(moveFor('control', 'phong-whirlwind'), 'lunge'); assert.equal(moodFor('control', 'phong-whirlwind'), 'fierce');
  assert.equal(moodFor('constructor', 'x'), 'smirk'); // an unknown category never reads the prototype
  const { timeline, hits } = timelineOf([{ type: 'sound', id: 'windup', t: 40 }, { type: 'hit', t: 500 }, { type: 'sound', id: 'release', t: 300 }, { type: 'hit', t: 420 }], 'attack', 'x');
  assert.deepEqual(timeline, { move: 'thrust', mood: 'fierce', windup: 40, release: 300 });
  assert.deepEqual([...hits], [420, 500]);
  assert.equal(timelineOf([], 'buff', 'x').timeline.release, 250);
  assert.equal(facingOf(0, -1, 0, 100, 50), 180); assert.equal(facingOf(180, -1, 100, 0, 50), 180); assert.equal(facingOf(0, -1, 0, 100, 0), 0);
});

test('the ponytail trails behind the head, shows over it from behind and the side and behind it from the front, and swings deterministically', () => {
  const { TAIL_N, HEAD, KNOT } = core;
  const at = (deg, clock = 0, amp = 0) => { const f = createFigure(SQUASH); f.pose.set(RELAXED); f.look.set(FACES.calm); f.setFacing(deg); f.clock = clock; f.bounceAmp = amp; f.solve(); return f; };
  for (const deg of [0, 180]) { // in profile the tip is on the side the figure is not facing
    const f = at(deg), tipX = f.tail[(TAIL_N - 1) * 3], headX = f.JX[HEAD];
    assert.ok(deg === 0 ? tipX < headX - 8 : tipX > headX + 8, `facing ${deg}: tip at ${tipX - headX} from the head`);
  }
  assert.deepEqual(DIRS.map(d => at(d).tailFront), [true, false, false, false, true, true, true, true]); // seen over the head except when the figure faces the camera
  const a = at(90, 1234, 0.5), b = at(90, 1234, 0.5), c = at(90, 2000, 0.5);
  assert.deepEqual([...a.tail], [...b.tail]); assert.notDeepEqual([...a.tail], [...c.tail]);
  // it is tied at the top of the head, tapers to the tip, and never stretches or shrinks much however hard it swings
  const len = f => { let n = 0; for (let k = 1; k < TAIL_N; k++) n += Math.hypot(f.tail[k * 3] - f.tail[(k - 1) * 3], f.tail[k * 3 + 1] - f.tail[(k - 1) * 3 + 1]); return n; };
  assert.ok(a.JY[KNOT] < a.JY[HEAD] - 4, 'the tie is not on top of the head');
  assert.ok(a.tail[2] > a.tail[(TAIL_N - 1) * 3 + 2] + 2, 'it does not taper');
  const calm = len(at(90, 0, 0)), whip = Math.max(...Array.from({ length: 40 }, (_, i) => len(at(90, i * 50, 1.2))));
  assert.ok(whip > calm * 0.85 && whip < calm * 1.2, `length ${calm} -> ${whip}`);
});

test('Golden Edge V4 plants both feet and lowers its striking hand on two distinct beats in all eight facings', () => {
  for (const deg of DIRS) {
    const f = createFigure(SQUASH);
    f.setFacing(deg);
    f.setTimeline({ move: 'dao', windup: 0, release: 1367, dao: { first: 1533, second: 1900 } });
    const sample = time => {
      f.cast(time, time, 300, 300);
      return { hand: f.JY[HDR], feet: [f.JX[ANR], f.JY[ANR], f.JX[ANL], f.JY[ANL]] };
    };
    const ready = sample(1367), first = sample(1533), raised = sample(1785), second = sample(1900);
    for (const state of [first, raised, second]) {
      assert.deepEqual(state.feet, ready.feet, 'feet moved facing ' + deg);
    }
    assert.ok(first.hand > ready.hand + 10, 'first strike facing ' + deg);
    assert.ok(raised.hand < first.hand - 10, 'second chamber facing ' + deg);
    assert.ok(second.hand > first.hand + 10, 'deeper second strike facing ' + deg);
  }
});

test('Trảm Ma receiver takes a planted push, stays still during hit-stop, then steps back without dragging the other foot', async () => {
  const { sampleTramMaReceiver } = await bundle('../src/tram-ma-receiver.ts');
  const f = createFigure(SQUASH), contact = 3933.333, release = contact + 150;
  f.setFacing(225);
  const sample = t => {
    sampleTramMaReceiver(f.pose, f.look, t, contact, release);
    f.solve();
    return [...f.JY, ...f.JX];
  };
  const idle = sample(contact - 1), press = sample(contact);
  assert.ok(press[core.HEAD] - idle[core.HEAD] > 10, 'head visibly drops on contact');
  assert.deepEqual(press, sample(release - 1));
  for (const j of [ANR, ANL]) {
    assert.ok(Math.hypot(idle[j] - press[j], idle[f.JY.length + j] - press[f.JY.length + j]) < .001);
  }
  for (let age = 0; age <= 580; age += 5) {
    const at = sample(release + age);
    assert.ok(f.pose[FR + 2] >= 0 && f.pose[FL + 2] >= 0);
    const planted = age < 260 ? ANL : ANR;
    const point = age < 260 ? press : sample(release + 250);
    assert.ok(Math.hypot(at[planted] - point[planted], at[f.JY.length + planted] - point[f.JY.length + planted]) < .01,
      'planted foot moved at release +' + age);
  }
  const end = sample(release + 580);
  assert.ok(end[core.HEAD] < press[core.HEAD] - 10, 'the receiver rises back to stance');
  assert.ok(end[f.JY.length + ANR] > idle[f.JY.length + ANR] + 15, 'the rear step moves away along the 45° cast');
  assert.deepEqual(idle, sample(contact - 1), 'rewinding restores the stance');
});

test('Trảm Ma caster rises with hands spread, then guides the flying blades with both hands ahead', async () => {
  const { sampleTramMaCaster } = await bundle('../src/tram-ma-caster.ts');
  const { tramMaCasterLift } = await bundle('../../runtime/src/tram-ma-cadence.ts');
  const f = createFigure(SQUASH);
  assert.equal(tramMaCasterLift(0), 0);
  assert.ok(tramMaCasterLift(640) > 12 && tramMaCasterLift(1110) > 35);
  sampleTramMaCaster(f.pose, f.look, 1150);
  const { HR, HL } = core;
  assert.ok(f.pose[HR + 1] - f.pose[HL + 1] > 80);
  f.setFacing(45); f.solve();
  assert.ok(Math.abs(f.JY[HDR] - f.JY[core.HDL]) < 16, "the spread reads level at 45 degrees");
  sampleTramMaCaster(f.pose, f.look, 1770);
  assert.ok(f.pose[HR] > 34 && f.pose[HL] > 34 && f.pose[HR + 1] - f.pose[HL + 1] < 24);
  assert.ok(tramMaCasterLift(3933) === 0 && tramMaCasterLift(1630) === tramMaCasterLift(1770));
  for (const angle of DIRS) {
    f.setFacing(angle); f.solve();
    assert.ok([...f.JX, ...f.JY].every(Number.isFinite));
  }
  sampleTramMaCaster(f.pose, f.look, 3500);
  assert.deepEqual(f.pose, core.IDLE);
});
