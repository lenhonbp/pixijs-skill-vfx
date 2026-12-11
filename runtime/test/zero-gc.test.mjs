// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// ZeroGCPixiHelper (runtime/src/zero-gc.ts): behaviour of each block, with a Pixi stub and, for the anchor fold, real Pixi 8.
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

// Stub Pixi: plain fields, and a write log so a test can assert which setters a flush called.
const STUB = `
export const writes = [];
const pt = (owner, name) => ({ _x: 0, _y: 0, get x() { return this._x; }, get y() { return this._y; },
  set(x, y = x) { writes.push(owner.id + '.' + name); this._x = x; this._y = y; } });
let next = 0;
export class Container { constructor() { this.children = []; } addChild(c) { this.children.push(c); c.parent = this; return c; } }
export class Sprite extends Container {
  constructor(t) { super(); this.id = next++; this._texture = t; this._visible = true; this._alpha = 1; this._rotation = 0;
    this.anchor = pt(this, 'anchor'); this.position = pt(this, 'position'); this.scale = pt(this, 'scale'); this.destroyed = false; }
  get texture() { return this._texture; } set texture(t) { writes.push(this.id + '.texture'); this._texture = t; }
  get visible() { return this._visible; } set visible(v) { writes.push(this.id + '.visible'); this._visible = v; }
  get alpha() { return this._alpha; } set alpha(v) { writes.push(this.id + '.alpha'); this._alpha = v; }
  get rotation() { return this._rotation; } set rotation(v) { writes.push(this.id + '.rotation'); this._rotation = v; }
  destroy() { this.destroyed = true; }
}
export class Texture { constructor(w = 10, h = 20, a) { this.orig = { width: w, height: h }; this.frame = this.orig; this.defaultAnchor = a; } }`;
const compiled = await build({
  stdin: { contents: "export * from './runtime/src/zero-gc.ts'; export { Sprite, Container, Texture, writes } from 'pixi.js';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
  } }],
});
const z = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const { SpriteTable, TypedRing, IndexPool, TimelinePool, FramePasses, Sprite, Container, Texture, writes } = z;
const S = z.SPRITE_STRIDE;

test('SpriteTable: fixed capacity, one parent per sprite, anchor set once, hidden until written', () => {
  const a = new Container(), b = new Container(), frames = [new Texture(), new Texture()];
  const t = new SpriteTable({ frames, parents: [a, a, b], Sprite, anchor: { x: 0.25, y: 1 } });
  assert.equal(t.sprites.length, 3); assert.equal(a.children.length, 2); assert.equal(b.children.length, 1);
  for (const s of t.sprites) { assert.equal(s.anchor.x, 0.25); assert.equal(s.anchor.y, 1); assert.equal(s.alpha, 0); assert.equal(s.visible, true); }
  writes.length = 0; t.flush();
  assert.deepEqual(writes.filter(w => !w.endsWith('.alpha')), [], 'a hidden row writes nothing but alpha 0');
  assert.throws(() => new SpriteTable({ frames, parents: [a, b], capacity: 3, Sprite }), RangeError);
  assert.throws(() => new SpriteTable({ frames: [], parents: a, capacity: 1, Sprite }), RangeError);
});

test('SpriteTable.flush writes rows, swaps textures only on change, keeps rotation on NaN and KEEP_FRAME', () => {
  const frames = [new Texture(), new Texture()], t = new SpriteTable({ frames, parents: new Container(), capacity: 2, Sprite });
  const v = t.rows, s0 = t.sprites[0];
  v.set([10, 20, 0.5, 2, 3, 0.8], 0); t.frame[0] = 1;
  t.flush();
  assert.equal(s0.texture, frames[1]); assert.equal(s0.position.x, 10); assert.equal(s0.position.y, 20);
  assert.equal(s0.rotation, 0.5); assert.equal(s0.scale.x, 2); assert.equal(s0.scale.y, 3); assert.equal(s0.alpha, 0.8);
  writes.length = 0; v[z.COL_ROTATION] = NaN; t.frame[0] = z.KEEP_FRAME; t.flush();
  assert.ok(!writes.includes(`${s0.id}.texture`) && !writes.includes(`${s0.id}.rotation`));
  assert.equal(s0.rotation, 0.5); assert.equal(s0.texture, frames[1]);
  writes.length = 0; t.frame[0] = 1; t.flush();
  assert.ok(!writes.includes(`${s0.id}.texture`), 'same texture: no setter');
});

test('SpriteTable hide modes: alpha (default, never writes visible) and visible; threshold', () => {
  const frames = [new Texture()];
  const byAlpha = new SpriteTable({ frames, parents: new Container(), capacity: 1, Sprite });
  byAlpha.rows[z.COL_ALPHA] = 0.004; writes.length = 0; byAlpha.flush();
  assert.equal(byAlpha.sprites[0].alpha, 0); assert.ok(!writes.some(w => w.endsWith('.visible')));
  byAlpha.rows[z.COL_ALPHA] = 0.5; byAlpha.flush(); assert.equal(byAlpha.sprites[0].alpha, 0.5);
  const byVisible = new SpriteTable({ frames, parents: new Container(), capacity: 1, Sprite, hide: 'visible', hideAlpha: -1 });
  const s = byVisible.sprites[0];
  assert.equal(s.visible, false);
  byVisible.rows[z.COL_ALPHA] = 0; byVisible.flush(); assert.equal(s.visible, true); assert.equal(s.alpha, 0);
  byVisible.hideAll(); byVisible.flush(); assert.equal(s.visible, false);
});

test('SpriteTable adopt drives existing sprites and leaves their anchors, parents and lifetime alone', () => {
  const p = new Container(), mine = [new Sprite(new Texture()), new Sprite(new Texture())];
  mine.forEach(s => { s.anchor.set(0.1, 0.9); p.addChild(s); });
  const t = new SpriteTable({ adopt: mine });
  t.rows.set([5, 6, NaN, 1, 1, 0.7], S); t.flush();
  assert.equal(mine[1].position.x, 5); assert.equal(mine[1].alpha, 0.7); assert.equal(mine[1].anchor.x, 0.1); assert.equal(p.children.length, 2);
  t.destroy(); assert.ok(!mine[0].destroyed);
  assert.throws(() => new SpriteTable({ adopt: mine, anchorMode: 'fold' }), RangeError);
});

// Corners of a sprite with anchor (ax, ay), size (w, h), position, rotation and scale, as Pixi computes them (no skew, no pivot).
function corners(px, py, rot, sx, sy, ax, ay, w, h) {
  const c = Math.cos(rot), n = Math.sin(rot), out = [];
  for (const [u, v] of [[0, 0], [w, 0], [0, h], [w, h]]) {
    const lx = (u - ax * w) * sx, ly = (v - ay * h) * sy;
    out.push(px + c * lx - n * ly, py + n * lx + c * ly);
  }
  return out;
}
test('SpriteTable fold: a frame anchor becomes a position offset with identical corners; no anchor setter per frame', () => {
  const frames = [new Texture(40, 80, { x: 0.5, y: 1 }), new Texture(30, 10, { x: 0.2, y: 0.3 }), new Texture(16, 16)];
  const t = new SpriteTable({ frames, parents: new Container(), capacity: 1, Sprite, anchorMode: 'fold', frameAnchors: [undefined, undefined, { x: 0, y: 0.5 }] });
  const s = t.sprites[0];
  assert.equal(s.anchor.x, 0); assert.equal(s.anchor.y, 0);
  const anchors = [[0.5, 1], [0.2, 0.3], [0, 0.5]];
  for (const [f, rot, sx, sy] of [[0, 0, 1, 1], [1, 0.7, 2, 0.5], [2, -2.1, -1, 1.5], [0, 3, 0.3, -0.8]]) {
    t.frame[0] = f; t.rows.set([100, -50, rot, sx, sy, 1], 0);
    writes.length = 0; t.flush();
    assert.ok(!writes.includes(`${s.id}.anchor`));
    const w = frames[f].orig.width, h = frames[f].orig.height, [ax, ay] = anchors[f];
    const want = corners(100, -50, rot, sx, sy, ax, ay, w, h), got = corners(s.position.x, s.position.y, s.rotation, s.scale.x, s.scale.y, 0, 0, w, h);
    for (let i = 0; i < 8; i++) assert.ok(Math.abs(want[i] - got[i]) < 1e-9, `frame ${f} corner ${i}: ${got[i]} vs ${want[i]}`);
  }
  // KEEP_FRAME folds the anchor of the frame the sprite still shows (frame 0: anchor 0.5, 1 of 40 x 80).
  t.frame[0] = z.KEEP_FRAME; t.rows.set([0, 0, 0, 1, 1, 1], 0); t.flush();
  assert.equal(s.position.x, -20); assert.equal(s.position.y, -80);
});

test('TypedRing: O(1) commit from input, newest first, wraps, truncates without moving data', () => {
  const r = new TypedRing(3, 2);
  for (let i = 1; i <= 5; i++) { r.input[0] = i; r.input[1] = -i; r.commit(); }
  assert.equal(r.count, 3);
  assert.deepEqual([0, 1, 2].map(i => r.data[r.offset(i)]), [5, 4, 3]);
  assert.deepEqual([0, 1, 2].map(i => r.data[r.offset(i) + 1]), [-5, -4, -3]);
  r.truncate(1); assert.equal(r.count, 1); assert.equal(r.data[r.offset(0)], 5);
  r.clear(); assert.equal(r.count, 0); r.input[0] = 9; r.commit(); assert.equal(r.data[r.offset(0)], 9);
  assert.throws(() => new TypedRing(0, 1), RangeError);
});

test('IndexPool hands out each slot once and refuses a double release', () => {
  const p = new IndexPool(3), got = [p.acquire(), p.acquire(), p.acquire()];
  assert.deepEqual(got, [0, 1, 2]); assert.equal(p.acquire(), -1);
  p.release(1); assert.equal(p.available, 1); assert.equal(p.acquire(), 1);
  p.release(2); assert.throws(() => p.release(2), RangeError);
});

test('TimelinePool: spawn from input, advance by dt x speed, ended list, swap-remove release', () => {
  const tl = new TimelinePool(2);
  tl.input[0] = 100; tl.input[1] = 1; const a = tl.spawn();
  tl.input[0] = 50; tl.input[1] = 2; const b = tl.spawn();
  tl.input[0] = 10; assert.equal(tl.spawn(), -1, 'full');
  tl.dt[0] = 20; tl.advance();
  assert.equal(tl.time[a], 20); assert.equal(tl.time[b], 40); assert.equal(tl.endedCount, 0);
  tl.advance();
  assert.equal(tl.endedCount, 1); assert.equal(tl.ended[0], b); assert.equal(tl.time[b], 50); assert.equal(tl.state[b], z.SLOT_ENDED);
  tl.advance(); assert.equal(tl.endedCount, 0, 'an ended slot is reported once');
  tl.release(b); assert.equal(tl.liveCount, 1); assert.equal(tl.live[0], a);
  tl.input[0] = 30; tl.input[1] = 1; assert.equal(tl.spawn(), b, 'released slot is reused');
  assert.throws(() => { tl.input[0] = 0; tl.spawn(); }, RangeError);
});

test('IndexPool.releaseSlots returns a list of slots and refuses one not in use', () => {
  const p = new IndexPool(4); p.acquire(); p.acquire(); p.acquire();
  p.releaseSlots(Int32Array.of(2, 0, 9), 2); assert.equal(p.available, 3, 'only count entries');
  assert.equal(p.inUse(0), false); assert.equal(p.inUse(1), true); assert.equal(p.inUse(2), false);
  p.releaseSlots(new Int32Array(0), 0);
  assert.throws(() => p.releaseSlots(Int32Array.of(0), 1), RangeError);
});

test('TimelinePool.releaseEnded releases the ended slots, skips ones released by hand, and clears the list', () => {
  const tl = new TimelinePool(3);
  const spawn = d => { tl.input[0] = d; tl.input[1] = 1; return tl.spawn(); };
  const a = spawn(10), b = spawn(100), c = spawn(20);
  tl.releaseEnded(); assert.equal(tl.liveCount, 3, 'nothing ended: no-op');
  tl.dt[0] = 25; tl.advance(); assert.equal(tl.endedCount, 2);
  tl.release(c); // by hand, between advance and releaseEnded
  tl.releaseEnded();
  assert.equal(tl.endedCount, 0); assert.equal(tl.liveCount, 1); assert.equal(tl.live[0], b);
  assert.equal(tl.state[a], z.SLOT_FREE); assert.equal(tl.state[c], z.SLOT_FREE);
  assert.notEqual(spawn(5), -1); assert.notEqual(spawn(5), -1); assert.equal(spawn(5), -1, 'both slots back, no double free');
});

test('TimelinePool.begin starts a speed-1 play with an integer duration, reads no input, and shares the pool with spawn', () => {
  const tl = new TimelinePool(2);
  tl.input[0] = 0; tl.input[1] = 0; // ignored by begin (spawn would throw on these)
  const a = tl.begin(40);
  assert.equal(tl.time[a], 0); assert.equal(tl.duration[a], 40); assert.equal(tl.speed[a], 1); assert.equal(tl.state[a], z.SLOT_LIVE);
  tl.input[0] = 10; tl.input[1] = 2; const b = tl.spawn();
  assert.equal(tl.begin(5), -1, 'full');
  tl.dt[0] = 10; tl.advance(); assert.equal(tl.endedCount, 1); assert.equal(tl.ended[0], b); tl.releaseEnded(); // every frame
  tl.duration[a] = 15; tl.advance(); assert.equal(tl.state[a], z.SLOT_ENDED, 'duration set after begin applies');
  tl.releaseEnded(); assert.equal(tl.liveCount, 0); assert.notEqual(tl.begin(1), -1);
});

test('FramePasses runs every pass in order from one site', () => {
  const seen = [], p = new FramePasses().add(() => seen.push(1)).add(() => seen.push(2));
  p.run(); p.run(); assert.deepEqual(seen, [1, 2, 1, 2]); assert.equal(p.size, 2);
});

// Real Pixi 8: the folded sprite's world-space vertices equal those of an anchored sprite. Skipped when pixi.js is absent.
let pixi = null;
try { pixi = await import('pixi.js'); } catch {}
test('SpriteTable fold matches an anchored Pixi 8 sprite vertex for vertex', { skip: !pixi && 'pixi.js not installed' }, async () => {
  const real = await build({ stdin: { contents: "export * from './runtime/src/zero-gc.ts';", resolveDir: '.', loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', external: ['pixi.js'] });
  const zr = await import(`data:text/javascript;base64,${Buffer.from(real.outputFiles[0].contents).toString('base64')}`);
  const { Container: C, Sprite: Sp, Texture: T, TextureSource, Rectangle } = pixi;
  const source = new TextureSource({ width: 128, height: 128 });
  const frames = [new T({ source, frame: new Rectangle(0, 0, 40, 80), defaultAnchor: { x: 0.5, y: 1 } }), new T({ source, frame: new Rectangle(40, 0, 30, 12), defaultAnchor: { x: 0.2, y: 0.3 } })];
  const root = new C(), t = new zr.SpriteTable({ frames, parents: root, capacity: 1, Sprite: Sp, anchorMode: 'fold' });
  const ref = new Sp(frames[0]); root.addChild(ref);
  const verts = s => { s.updateLocalTransform?.(); const m = s.localTransform, b = new Float32Array(8), w = s.texture.orig.width, h = s.texture.orig.height;
    const pts = [[0, 0], [w, 0], [0, h], [w, h]].map(([u, v]) => [u - s.anchor.x * w, v - s.anchor.y * h]);
    pts.forEach(([x, y], i) => { b[i * 2] = m.a * x + m.c * y + m.tx; b[i * 2 + 1] = m.b * x + m.d * y + m.ty; }); return b; };
  for (const [f, rot, sx, sy] of [[0, 0.4, 1.5, 0.75], [1, -1.2, -1, 2]]) {
    t.frame[0] = f; t.rows.set([33, 44, rot, sx, sy, 1], 0); t.flush();
    ref.texture = frames[f]; ref.anchor.set(frames[f].defaultAnchor.x, frames[f].defaultAnchor.y); ref.position.set(33, 44); ref.rotation = rot; ref.scale.set(sx, sy);
    const a = verts(t.sprites[0]), b = verts(ref);
    for (let i = 0; i < 8; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-3, `frame ${f} vertex ${i}: ${a[i]} vs ${b[i]}`);
  }
});

test('SpriteTable on Pixi 8 fields leaves every sprite exactly as the public setters do', { skip: !pixi && 'pixi.js not installed' }, async () => {
  const real = await build({ stdin: { contents: "export * from './runtime/src/zero-gc.ts';", resolveDir: '.', loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', external: ['pixi.js'] });
  const zr = await import(`data:text/javascript;base64,${Buffer.from(real.outputFiles[0].contents).toString('base64')}`);
  const { Container: C, Sprite: Sp, Texture: T, TextureSource, Rectangle } = pixi;
  const source = new TextureSource({ width: 128, height: 128 });
  const frames = [0, 1, 2].map(i => new T({ source, frame: new Rectangle(i * 30, 0, 30, 20 + i * 10), defaultAnchor: { x: 0.5, y: 0.9 } }));
  for (const mode of [{ anchorMode: 'fixed' }, { anchorMode: 'fold' }, { hide: 'visible', hideAlpha: -1 }]) {
    const n = 6, make = pixiFields => new zr.SpriteTable({ frames, parents: new C(), capacity: n, Sprite: Sp, pixiFields, ...mode });
    const a = make(true), b = make(false);
    assert.equal(a.direct, true, 'Pixi 8.x fields present'); assert.equal(b.direct, false);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let f = 0; f < 200; f++) {
      for (let i = 0; i < n; i++) {
        const o = i * zr.SPRITE_STRIDE, r = rnd();
        const row = [rnd() * 400 - 200, rnd() * 300, r < 0.2 ? NaN : rnd() * 6 - 3, rnd() * 2, 0.5 + rnd(), r > 0.85 ? -1 : r > 0.75 ? 0 : rnd()];
        a.rows.set(row, o); b.rows.set(row, o);
        a.frame[i] = b.frame[i] = rnd() < 0.3 ? zr.KEEP_FRAME : (rnd() * 3) | 0;
      }
      a.flush(); b.flush();
      for (let i = 0; i < n; i++) {
        const x = a.sprites[i], y = b.sprites[i];
        x.updateLocalTransform(); y.updateLocalTransform();
        const at = `${JSON.stringify(mode)} frame ${f} sprite ${i}`;
        for (const k of ['a', 'b', 'c', 'd', 'tx', 'ty']) assert.equal(x.localTransform[k], y.localTransform[k], `${at} ${k}`);
        assert.equal(x.alpha, y.alpha, `${at} alpha`); assert.equal(x.visible, y.visible, `${at} visible`); assert.equal(x.texture, y.texture, `${at} texture`);
        assert.equal(x._updateFlags, y._updateFlags, `${at} update flags`); assert.equal(x.didChange, y.didChange, `${at} didChange`);
        assert.equal(x._didContainerChangeTick, y._didContainerChangeTick, `${at} change tick`);
      }
    }
  }
});

test('lint-zero-gc rejects allocating syntax and setters in hot regions, accepts flush regions and waivers', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs'), { spawnSync } = await import('node:child_process');
  const { join } = await import('node:path'), { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'zgc-lint-')), file = join(dir, 'hot.ts');
  const lint = src => { writeFileSync(file, src); const r = spawnSync(process.execPath, ['scripts/lint-zero-gc.mjs', file], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
  for (const [bad, rule] of [['const p = { x: 1 };', 'Z1'], ['const a = [x, y];', 'Z1'], ['v.forEach(f => f());', 'Z2'], ['const n = Math.hypot(dx, dy);', 'Z4'],
    ['h.copyWithin(2, 0);', 'Z4'], ['s.anchor.set(0.5, 1);', 'Z5'], ['s.position.set(x, y);', 'Z6'], ['s.alpha = a;', 'Z6'], ['for (const s of list) s.x = 0;', 'Z3'], ['const m = new Matrix();', 'Z1']]) {
    const r = lint(`function f() {\n  /* zero-gc:begin T */\n  ${bad}\n  /* zero-gc:end */\n}\n`);
    assert.equal(r.code, 1, bad); assert.match(r.out, new RegExp(rule), bad);
  }
  assert.equal(lint('/* zero-gc:flush T */\ns.position.set(x, y); s.alpha = a;\n/* zero-gc:end */\n').code, 0, 'setters allowed in a flush region');
  assert.equal(lint('/* zero-gc:begin T */\nv[0] = x; if (a === b) v[1] = 0; // a comment with new Foo() and [1, 2]\nconst s = "{ x }";\n/* zero-gc:end */\n').code, 0, 'comments and strings ignored');
  const w = lint('/* zero-gc:begin T */\ns.alpha = 0; // zero-gc-ok: once per cast on restart\n/* zero-gc:end */\n');
  assert.equal(w.code, 0); assert.match(w.out, /waived \(once per cast on restart\)/);
  assert.equal(lint('/* zero-gc:begin T */\nv[0] = 1;\n').code, 1, 'unclosed region');
});
