// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// Skill factory (runtime/src/skill-factory): recipe rules, the compiled timeline, the per-frame state and the .vfxb container.
// The Pixi side (SpriteTable, meshes) is exercised on real Pixi by the zero-GC gate scenarios (xianxia-*.ts).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const STUB = `
export const VERSION = '8.23.0';
export class Rectangle { constructor(x, y, w, h) { Object.assign(this, { x, y, width: w, height: h }); } }
export class Texture { constructor(o = {}) { Object.assign(this, o); } }
export class Matrix {}`;
const compiled = await build({
  stdin: { contents: "export * from './runtime/src/skill-factory/recipe.ts'; export * from './runtime/src/skill-factory/state.ts'; export * from './runtime/src/skill-factory/vfxb.ts'; export { COL_ALPHA, SPRITE_STRIDE } from './runtime/src/zero-gc.ts';", resolveDir: '.', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'stub-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
  } }],
});
const f = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const DIR = 'runtime/recipes/xianxia/';
const recipes = readdirSync(DIR).filter(n => n.endsWith('.skill.json')).sort().map(n => JSON.parse(readFileSync(DIR + n, 'utf8')));
const byId = Object.fromEntries(recipes.map(r => [r.id, r]));
const clone = r => JSON.parse(JSON.stringify(r));
const codes = r => f.checkRecipe(r).map(i => i.code);

test('the five xianxia recipes pass every rule and compile', () => {
  assert.deepEqual(recipes.map(r => r.id).sort(), ['bang-phong-tuyet-vuc', 'hoa-phuong-lieu-nguyen', 'hu-khong-pha', 'kim-cang-ho-the', 'loi-kiem-tram']);
  for (const r of recipes) {
    assert.deepEqual(f.checkRecipe(r), [], r.id);
    const s = f.compileRecipe(r);
    assert.ok(s.decodedBytes < f.VRAM_LIMIT_BYTES && s.decodedBytes <= r.vram.budgetBytes, r.id);
    assert.equal(s.contactMs, r.beats.telegraph + r.beats.release);
    assert.equal(s.castMs, r.beats.telegraph + r.beats.release + r.hitStopMs + r.beats.impact + r.beats.dissipate);
    // Ownership split: every flipbook is Dot's, everything else Devin's (HR-1).
    for (const m of r.modules) assert.equal(m.owner, m.type === 'flipbook' ? 'dot' : 'devin', `${r.id}/${m.id}`);
  }
});

test('every recipe names its VRAM class and budgets exactly that ceiling: 22,000,000 B standard, 26,000,000 B climax', () => {
  assert.deepEqual(f.VRAM_CEILING_BYTES, { standard: 22_000_000, climax: 26_000_000 });
  assert.equal(f.VAN_KIEM_VRAM_CLASS, 'climax');
  assert.deepEqual(Object.fromEntries(recipes.map(r => [r.id, [r.vram.class, r.vram.budgetBytes]])), {
    'bang-phong-tuyet-vuc': ['standard', 22_000_000], 'hoa-phuong-lieu-nguyen': ['climax', 26_000_000], 'hu-khong-pha': ['standard', 22_000_000],
    'kim-cang-ho-the': ['standard', 22_000_000], 'loi-kiem-tram': ['standard', 22_000_000],
  });
  for (const r of recipes) assert.ok(f.decodedBytes(r.vram.pages) <= f.VRAM_CEILING_BYTES[r.vram.class], r.id);
  assert.ok(recipes.every(r => r.vram.budgetBytes !== 22_500_000), 'the old shared 22,500,000 B budget is gone');
});

test('the class ceilings are enforced: SKF-055 for a missing class or a plan above it, SKF-053 for a budget above it', () => {
  const base = byId['loi-kiem-tram'], hoa = byId['hoa-phuong-lieu-nguyen'];
  let r = clone(base); delete r.vram.class; assert.ok(codes(r).includes('SKF-055'), 'class is required');
  r = clone(base); r.vram.class = 'ultimate'; assert.ok(codes(r).includes('SKF-055'), 'tier names are not classes');
  r = clone(base); r.vram.budgetBytes = 22_500_000; assert.deepEqual(codes(r), ['SKF-053'], 'standard budget above 22,000,000 B');
  r = clone(hoa); r.vram.class = 'standard'; r.vram.budgetBytes = 22_000_000;
  assert.ok(codes(r).includes('SKF-055'), 'Hoa Phuong 22,020,096 B does not fit the standard ceiling');
  r = clone(hoa); r.vram.budgetBytes = 26_000_001; assert.deepEqual(codes(r), ['SKF-053'], 'climax budget above 26,000,000 B');
  r = clone(hoa); r.vram.pages = [...r.vram.pages, { id: 'extra', width: 1024, height: 1024 }]; // 26,214,400 B
  assert.ok(codes(r).includes('SKF-055'), 'climax plan above 26,000,000 B');
});

test('any two xianxia skills can be resident together under the 45,000,000 B ceiling', () => {
  for (const a of recipes) for (const b of recipes) if (a !== b) assert.ok(f.decodedBytes(a.vram.pages) + f.decodedBytes(b.vram.pages) < f.VRAM_LIMIT_BYTES, `${a.id} + ${b.id}`);
});

test('recipe rules reject what the gates forbid', () => {
  const base = byId['loi-kiem-tram'];
  let r = clone(base); r.hitStopMs = r.beats.hold = 260; assert.ok(codes(r).includes('SKF-012'), 'hit-stop above the 250 ms ceiling');
  r = clone(base); r.beats.hold = 100; assert.ok(codes(r).includes('SKF-013'), 'hold must equal the hit-stop');
  r = clone(base); r.shake.ampPx = 13; assert.ok(codes(r).includes('SKF-020'), 'shake above 12 px');
  r = clone(base); r.shake.decayMs = 400; assert.ok(codes(r).includes('SKF-021'), 'shake decay above 350 ms');
  r = clone(base); r.vram.pages = Array.from({ length: 3 }, (_, i) => ({ id: 'p' + i, width: 2048, height: 2048 })); assert.ok(codes(r).includes('SKF-052'), '3 x 2048^2 = 50,331,648 B');
  r = clone(base); r.vram.pages = [{ id: 'p', width: 4096, height: 512 }]; assert.ok(codes(r).includes('SKF-051'), 'page edge above 2048');
  r = clone(base); r.modules.find(m => m.type === 'flipbook').owner = 'devin'; assert.ok(codes(r).includes('SKF-067'), 'a bake belongs to Dot');
  r = clone(base); r.modules = r.modules.filter(m => m.type !== 'flipbook'); assert.ok(codes(r).includes('SKF-099'), 'hybrid needs a bake');
  r = clone(base); r.modules.find(m => m.id === 'socket-burst').beat = 'telegraph'; assert.ok(codes(r).includes('SKF-096'), 'impact bake before the impact');
  r = clone(base); r.modules.find(m => m.id === 'contact-flash').clock = 'anim'; assert.ok(codes(r).includes('SKF-069'), 'a hold module runs on the cast clock');
  r = clone(base); r.modules.find(m => m.id === 'scorch').layer = 'Actor_Socket'; assert.ok(codes(r).includes('SKF-097'), 'a ground decal draws on Ground_Decal');
  r = clone(base); r.modules.find(m => m.id === 'sky-strike').depth = 7; assert.ok(codes(r).includes('SKF-087'), 'bolt depth above 6');
  assert.throws(() => f.compileRecipe({ ...clone(base), hitStopMs: 10 }), e => e instanceof f.RecipeError && e.code === 'SKF-012');
});

/** A state with one cast at (100, 400) -> (400, 400), stepped `ms` in 1000/60 frames; returns the per-frame samples. */
function play(id, { contactMs = NaN, whiff = 0, webkit = false, ms } = {}) {
  const skill = f.compileRecipe(byId[id]), st = new f.SkillState(skill, { webkit });
  const i = st.input; i[f.IN_CASTER_X] = 100; i[f.IN_CASTER_Y] = 400; i[f.IN_TARGET_X] = 400; i[f.IN_TARGET_Y] = 400;
  i[f.IN_CONTACT_MS] = contactMs; i[f.IN_WHIFF] = whiff; i[f.IN_SEED] = 7;
  const slot = st.cast();
  const samples = [];
  for (let t = 0; t < (ms ?? skill.castMs + 50); t += 1000 / 60) {
    st.dt[0] = 1000 / 60; st.step();
    samples.push({ t: st.pool.state[slot] ? st.pool.time[slot] : NaN, anim: st.anim[slot], frozen: st.frozenCount, sx: st.shake[0], sy: st.shake[1], live: st.live });
  }
  return { skill, st, slot, samples };
}

test('timeline: the animation clock stops for exactly the hit-stop, then the shake decays from the freeze release', () => {
  const { skill, samples } = play('hoa-phuong-lieu-nguyen');
  const c = skill.contactMs, h = skill.hitStopMs, frozen = samples.filter(s => s.frozen > 0);
  assert.ok(frozen.length >= Math.floor(h / (1000 / 60)) - 1 && frozen.length <= Math.ceil(h / (1000 / 60)) + 1, `frozen frames ${frozen.length}`);
  for (const s of frozen) { assert.equal(s.anim, c, 'animation held at the contact'); assert.equal(s.sx, 0); assert.equal(s.sy, 0); }
  const after = samples.filter(s => s.t >= c + h && s.t < c + h + skill.shake[1]);
  assert.ok(after.some(s => s.sx !== 0 || s.sy !== 0), 'shake runs after the freeze');
  for (const s of samples) assert.ok(Math.abs(s.sx) <= skill.shake[0] + 1e-9 && Math.abs(s.sy) <= skill.shake[0] + 1e-9, 'shake never exceeds the amplitude');
  assert.equal(samples.at(-1).live, 0, 'the cast ended and was recycled');
});

test('timeline: a later gameplay contact stretches the release; a whiff has no hold, no impact cue, no shake', () => {
  const late = play('loi-kiem-tram', { contactMs: 1200 });
  const firstFrozen = late.samples.find(s => s.frozen > 0);
  assert.ok(firstFrozen.t >= 1200 && firstFrozen.t < 1200 + 17, 'hit-stop starts at the gameplay contact');
  const w = play('loi-kiem-tram', { whiff: 1 });
  assert.ok(w.samples.every(s => s.frozen === 0 && s.sx === 0 && s.sy === 0));
  const ids = w.skill.cueIds, contact = ids.indexOf('loi-thunder'), co = w.slot * ids.length * 2;
  assert.ok(Number.isNaN(w.st.cues[co + contact * 2 + 1]), 'no contact sound on a whiff');
  // Impact rows are hidden on a whiff (onHit), the bolt (onHit false) still strikes.
  const layerRows = w.st.rows[1], burstRow0 = w.skill.ints[5 * f.I_STRIDE + f.I_ROW0];
  assert.equal(w.skill.recipe.modules[5].id, 'socket-burst');
  assert.ok(layerRows[burstRow0 * f.SPRITE_STRIDE + f.COL_ALPHA] < 0);
});

test('audio: trigger = visual - sync anchor (+19.44 ms on WebKit), scheduled once at cast', () => {
  const plain = play('bang-phong-tuyet-vuc', { ms: 10 }), webkit = play('bang-phong-tuyet-vuc', { ms: 10, webkit: true });
  const s = plain.skill, n = s.cueIds.length, p = plain.st.cues, w = webkit.st.cues, po = plain.slot * n * 2, wo = webkit.slot * n * 2;
  const ref = new Float64Array(n * 2); f.scheduleCues(s, s.contactMs, false, false, ref);
  for (let k = 0; k < n; k++) {
    const visual = p[po + k * 2], anchor = s.cues[k * 3 + 2];
    assert.equal(p[po + k * 2 + 1], visual - anchor);
    assert.equal(visual, ref[k * 2], 'the runtime schedule matches scheduleCues');
    assert.ok(Math.abs(w[wo + k * 2 + 1] - (visual - anchor + 19.44)) < 1e-9);
  }
  assert.equal(p[po + s.cueIds.indexOf('bang-shatter') * 2], s.contactMs, 'contact cue at the contact');
});

test('kernels: directional bakes pick the heading block; bolts keep their shape within a flicker epoch', () => {
  const skill = f.compileRecipe(byId['loi-kiem-tram']), st = new f.SkillState(skill);
  const i = st.input; i[f.IN_CASTER_X] = 400; i[f.IN_CASTER_Y] = 400; i[f.IN_TARGET_X] = 400; i[f.IN_TARGET_Y] = 600; i[f.IN_CONTACT_MS] = NaN;
  const slot = st.cast(); st.dt[0] = 0; st.step();
  assert.equal(st.heading[slot], 2, 'straight down the screen is heading 090');
  assert.equal(st.cueSlotCount, 1); assert.equal(st.cueSlots[0], slot);
  // Run to the middle of the impact beat: socket-burst shows a 090 cell.
  const target = skill.contactMs + skill.hitStopMs + 100;
  while (st.pool.time[slot] < target) { st.dt[0] = 1000 / 60; st.step(); }
  const m = skill.recipe.modules.findIndex(x => x.id === 'socket-burst'), I = m * f.I_STRIDE, row = skill.ints[I + f.I_ROW0];
  const frame = st.frames[1][slot * skill.rowsPerCast[1] + row];
  assert.match(skill.frameNames[frame], /socket-burst-090\//);
  // Bolt: two frames inside one 33 ms epoch keep the vertices; the strike reshapes on the next epoch.
  const st2 = new f.SkillState(skill), j = st2.input; j.set(i);
  const s2 = st2.cast(), bolt = skill.recipe.modules.findIndex(x => x.id === 'sky-strike'), mesh = s2 * skill.meshesPerCast + skill.ints[bolt * f.I_STRIDE + f.I_MESH0];
  while (st2.anim[s2] < skill.beatAnim[1] + 1) { st2.dt[0] = 1; st2.step(); }
  const a = Float32Array.from(st2.vertices[mesh]); st2.dt[0] = 5; st2.step();
  assert.deepEqual(Float32Array.from(st2.vertices[mesh]), a, 'same epoch, same strike');
  st2.dt[0] = 40; st2.step();
  assert.notDeepEqual(Float32Array.from(st2.vertices[mesh]), a, 'next epoch, new strike');
  for (const v of st2.vertices[mesh]) assert.ok(Number.isFinite(v));
});

test('capacity: casts beyond the recipe capacity are refused, slots come back when a cast ends', () => {
  const skill = f.compileRecipe(byId['hu-khong-pha']), st = new f.SkillState(skill);
  st.input[f.IN_TARGET_X] = 300; st.input[f.IN_CONTACT_MS] = NaN;
  for (let k = 0; k < skill.castsCapacity; k++) assert.ok(st.cast() >= 0);
  assert.equal(st.cast(), -1);
  st.dt[0] = 0; st.step(); st.dt[0] = skill.castMs + 1; st.step();
  st.dt[0] = 0; st.step(); // the next frame releases the ended casts
  assert.equal(st.live, 0);
  assert.ok(st.cast() >= 0);
});

test('.vfxb: a skill container round-trips (plain and scrambled) and cuts atlas cells', () => {
  const r = clone(byId['kim-cang-ho-the']);
  r.atlas = { sheets: ['kim-0.webp'], cells: { 'kim-cang-ho-the/bell/000': [0, 2, 4, 128, 160, 0.5, 0.9] } };
  const sheets = new Map([['kim-0.webp', Uint8Array.of(1, 2, 3, 4)]]);
  for (const scramble of [false, true]) {
    const buf = f.writeSkillContainer(r, sheets, { scramble });
    const back = f.readSkillContainer(buf);
    assert.deepEqual(back.recipe, r); assert.deepEqual([...back.sheets.get('kim-0.webp')], [1, 2, 3, 4]);
    assert.equal(f.loadSkillContainer(buf).skill.id, 'kim-cang-ho-the');
  }
  const cells = f.texturesFromAtlas(r, { 'kim-0.webp': { source: 'S' } });
  const t = cells['kim-cang-ho-the/bell/000'];
  assert.equal(t.frame.width, 128); assert.deepEqual(t.defaultAnchor, { x: 0.5, y: 0.9 });
  assert.throws(() => f.readSkillContainer(f.writeSkillContainer(r, new Map())), e => e.code === 'SKF-113');
  assert.throws(() => f.parseRecipe({ format: 'lenhon-vfx' }), e => e.code === 'SKF-001');
});
