// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Vạn Kiếm Trảm Ma: the full five-beat skill on the Le Nhon Studio Hybrid VFX Architecture Protocol.
// Procedural (this file): Bagua sigil motion, aura, light column, 36 qi motes, 16 flying swords on isometric orbits with
// triangle-strip trails, the radial shockwave expansion, ground cracks, cooling embers, shake and the beat clock.
// Baked: Dot's imported studio cells (staging/van-kiem-tram-ma: Bagua sigil, flying sword, Sheet 4 coils, embers, smoke and shock ring) and the
// Climax Sword Impact atlas (staging/climax-sword-impact, through ClimaxPlayback: colossal sword, fragments, crater, dust, sparks).
// Everything a frame touches is allocated at construction; hot-path time values live in typed arrays, never in call arguments.
import * as PIXI from 'pixi.js';
import type { Container, Texture } from 'pixi.js';
import { frameTexture, setBlend } from './compat.js';
import { ClimaxPlayback, ClimaxTrail, VK_HIT_STOP_MS, ribbonGradient } from './climax.js';
import type { ClimaxEvent, ClimaxPlayOptions } from './climax.js';

/** Total impact freeze, ms (the climax clock retimes the baked hold to it). */
export const VK_HIT_STOP = VK_HIT_STOP_MS;
export const VK_BLADES = 16;
/** Flying-sword trail: samples, width (px at scale 1), mesh alpha, sample lifetime (ms). */
export const VK_TRAIL_POINTS = 6, VK_TRAIL_WIDTH = 2.5, VK_TRAIL_ALPHA = 0.45, VK_TRAIL_AGE_MS = 90;
export const VK_MOTES = 36;
export const VK_EMBERS = 26;
const VK_SMOKE = 7;
/** Buildup ends and the swords launch, ms. */
export const VK_TELEGRAPH_MS = 1400;
/** Hit beat length after the freeze releases, ms; cooling embers follow until the cast ends. */
export const VK_HIT_MS = 500;
export const VK_BEATS = ['buildup', 'telegraph', 'hold', 'hit', 'embers'] as const;
export type VanKiemBeat = typeof VK_BEATS[number];
/** Ground-plane y compression of the 35.264° isometric camera the climax pack was baked for. */
export const VK_GROUND_Y = 0.5773502691896258;
/** Dot's studio cells (Factory PR #85 import) used by the skill. */
export const VK_CELLS = {
  sigil: 'bagua-taiji-circle/000',
  blade: 'flying-sword/000',
  ring: 'cyan-lightning-embers-smoke/013',
} as const;
const SHEET_FOUR = Array.from({ length: 15 }, (_, i) => 'cyan-lightning-embers-smoke/' + String(i).padStart(3, '0'));

export interface VanKiemEvent { type: 'beat' | ClimaxEvent['type']; beat: number; tMs: number; x: number; y: number; target: number }
export interface VanKiemOptions extends Omit<ClimaxPlayOptions, 'onEvent' | 'ribbon' | 'over'> {
  /** `loadVanKiemAtlas` result. */
  art: Record<string, Texture>;
  /** Above-actor layer: column, motes, swords, trails, embers. */
  over: Container;
  /** Caster ground point; defaults to 260 native px behind the impact along the heading. */
  caster?: { x: number; y: number };
  groundY?: number;
  onEvent?: (event: VanKiemEvent) => void;
}

const TAU = Math.PI * 2;
// Native sizes follow the climax pack: its colossal sword cell is 185 px tall, the baked crater 139 px wide.
const TURN_MS = 12, FLIGHT_MS = 450, MERGE_MS = 480, ORBIT_W = 0.0022, BLADE_SCALE = 0.13, MOTE_LIFE = 520, ORBIT_R = 130, ORBIT_H = 300;
/** Solo-table rows. */
const SIGIL = 0, AURA = 1, MARK = 2, COLUMN = 3, RING = 4, CRACKS = 6, SOLO = 8;
const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const HOT = 0xffe7a0, CRACK_COLD = 0x2b231a;

const made: Record<string, Texture> = {};
function canvasTexture(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  if (made[key]) return made[key];
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  return made[key] = PIXI.Texture.from(canvas as any);
}
const dotTexture = () => canvasTexture('dot', 32, 32, c => {
  const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 32, 32);
});
const columnTexture = () => canvasTexture('column', 32, 128, c => {
  const across = c.createLinearGradient(0, 0, 32, 0);
  across.addColorStop(0, 'rgba(255,224,138,0)'); across.addColorStop(0.35, 'rgba(255,236,170,0.75)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)'); across.addColorStop(0.65, 'rgba(255,236,170,0.75)'); across.addColorStop(1, 'rgba(255,224,138,0)');
  c.fillStyle = across; c.fillRect(0, 0, 32, 128);
  c.globalCompositeOperation = 'destination-in';
  const up = c.createLinearGradient(0, 0, 0, 128); up.addColorStop(0, 'rgba(0,0,0,0)'); up.addColorStop(0.3, 'rgba(0,0,0,1)'); up.addColorStop(1, 'rgba(0,0,0,1)');
  c.fillStyle = up; c.fillRect(0, 0, 32, 128);
});
/** Radial jagged fissures, drawn white so the runtime tint cools them. */
const crackTexture = () => canvasTexture('cracks', 256, 256, c => {
  c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 0; i < 14; i++) {
    let a = i * TAU / 14 + hash(i) * 0.3, r = 18, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    const len = 70 + hash(i + 40) * 52;
    c.lineWidth = 4.5; c.beginPath(); c.moveTo(x, y);
    while (r < len) {
      r += 9 + hash(i * 7 + r) * 9; a += (hash(i * 13 + r) - 0.5) * 0.45;
      x = 128 + Math.cos(a) * r; y = 128 + Math.sin(a) * r; c.lineTo(x, y); c.lineWidth = Math.max(1, c.lineWidth - 0.4);
      if (hash(i * 3 + r) > 0.82) { c.stroke(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a + 0.9) * 16, y + Math.sin(a + 0.9) * 16); c.stroke(); c.beginPath(); c.moveTo(x, y); }
    }
    c.stroke();
  }
});

function sprite(parent: Container, texture: Texture, additive: boolean, ax = 0.5, ay = 0.5): PIXI.Sprite {
  const s = new PIXI.Sprite(texture); s.anchor.set(ax, ay); s.alpha = 0; setBlend(s, additive); parent.addChild(s); return s;
}
/** A ground-plane frame: children rotate in the ground plane, the frame squashes them into the camera's ellipse. */
function plane(parent: Container, x: number, y: number, k: number, g: number): PIXI.Container {
  const c = new PIXI.Container(); c.position.set(x, y); c.scale.set(k, k * g); parent.addChild(c); return c;
}

/**
 * Plays one Vạn Kiếm Trảm Ma cast. Call `update(tMs)` every display frame with the cast clock (ms since cast start);
 * `restart()` replays with the same pools. `frozen` is true during the 150 ms hit-stop, `shake` holds the camera offset.
 */
export class VanKiemTramMa {
  readonly climax: ClimaxPlayback;
  /** Beat start times, ms: buildup, telegraph, hold, hit, embers, then the cast end. */
  readonly timeline = new Float64Array(6);
  /** Camera offset (x, y) in the caller's units; zero outside the release shake. */
  readonly shake = new Float32Array(2);
  /** The climax runtime's own event object plus `beat`: forwarding it copies no doubles, which a cold callback would box. */
  readonly event: VanKiemEvent;
  readonly blades: PIXI.Sprite[] = [];
  readonly trails: ClimaxTrail[] = [];
  readonly motes: PIXI.Sprite[] = [];
  readonly embers: PIXI.Sprite[] = [];
  private readonly smoke: PIXI.Sprite[] = [];
  private readonly coilBack: PIXI.Sprite;
  private readonly coilFront: PIXI.Sprite;
  private readonly sheet: Texture[];
  private readonly heading: ClimaxPlayOptions['heading'];
  private readonly firstWeaponFrame: number;
  beat = -1;
  private readonly sigil: PIXI.Sprite; private readonly aura: PIXI.Sprite; private readonly mark: PIXI.Sprite;
  private readonly column: PIXI.Sprite;
  private readonly rings: PIXI.Sprite[] = []; private readonly cracks: PIXI.Sprite; private readonly cracksCold: PIXI.Sprite;
  private readonly roots: PIXI.Container[] = [];
  private readonly solo: PIXI.Sprite[] = [];
  private readonly soloT = new Float64Array(SOLO * 4);
  private readonly dirRad: number;
  /** [0] procedural time, [1] ms since release; written once per update so helpers never take a double argument. */
  private readonly t = new Float64Array(2);
  /** Per blade: orbit phase, launch ms, merge start ms, blade-spine offset x/y. */
  private readonly blade = new Float32Array(VK_BLADES * 5);
  /** Per blade: drawn rotation and the cast time it was drawn at, so the sprite turns smoothly through tight curves. */
  private readonly bladeRot = new Float64Array(VK_BLADES * 2);
  /** Per mote: angle, start ms, start radius, tint flag. */
  private readonly mote = new Float32Array(VK_MOTES * 4);
  /** Per ember: x0, y0, vx, vy, delay, life, scale. */
  private readonly ember = new Float32Array(VK_EMBERS * 7);
  /** Scratch for blade positions: x, y at t and at t - 8 ms. */
  private readonly p = new Float64Array(4);
  private readonly ix: number; private readonly iy: number; private readonly cx: number; private readonly cy: number;
  private readonly k: number;
  private onEvent?: (event: VanKiemEvent) => void;

  constructor(options: VanKiemOptions) {
    const k = this.k = options.scale ?? 1, g = options.groundY ?? VK_GROUND_Y;
    for (const cell of Object.values(VK_CELLS)) if (!options.art[cell]) throw Error(`Missing Vạn Kiếm texture ${cell}`);
    this.sheet = SHEET_FOUR.map(cell => {
      const texture = options.art[cell]; if (!texture) throw Error('Missing Sheet 4 texture ' + cell); return texture;
    });
    this.heading = options.heading;
    this.ix = options.impact.x; this.iy = options.impact.y;
    const dir = this.dirRad = options.heading.direction * Math.PI / 180;
    this.cx = options.caster?.x ?? this.ix - Math.cos(dir) * 260 * k;
    this.cy = options.caster?.y ?? this.iy - Math.sin(dir) * 260 * k * g;
    this.onEvent = options.onEvent;
    // Ground layers bracket the climax pool: sigils below the baked crater, shockwave and cracks above it.
    const below = new PIXI.Container(), above = new PIXI.Container(), air = new PIXI.Container();
    const rear = new PIXI.Container();
    options.under.addChild(below);
    options.over.addChild(rear);
    this.climax = new ClimaxPlayback({ ...options, over: options.over, onEvent: this.forward });
    this.event = this.climax.event as VanKiemEvent; this.event.beat = 0;
    options.under.addChild(above);
    options.over.addChild(air);
    this.roots.push(below, above, rear, air);
    this.coilBack = sprite(rear, this.sheet[0], false);
    this.coilFront = sprite(air, this.sheet[4], false);
    this.coilBack.label = 'tram-ma-coil-rear'; this.coilFront.label = 'tram-ma-coil-front';
    const art = options.art, casterPlane = plane(below, this.cx, this.cy, k, g), markPlane = plane(below, this.ix, this.iy, k, g);
    this.sigil = sprite(casterPlane, art[VK_CELLS.sigil], false);
    this.aura = sprite(casterPlane, art[VK_CELLS.sigil], true);
    this.mark = sprite(markPlane, art[VK_CELLS.sigil], true);
    const impactPlane = plane(above, this.ix, this.iy, k, g);
    this.cracksCold = sprite(impactPlane, crackTexture(), false); this.cracksCold.tint = CRACK_COLD;
    this.cracks = sprite(impactPlane, crackTexture(), true); this.cracks.tint = HOT;
    for (let i = 0; i < 2; i++) {
      const tex = art[VK_CELLS.ring];
      this.rings.push(sprite(impactPlane, tex, false, tex.defaultAnchor?.x, tex.defaultAnchor?.y));
    }
    for (let i = 0; i < VK_SMOKE; i++) {
      const tex = this.sheet[10 + (i % 3)];
      const cloud = sprite(above, tex, false, tex.defaultAnchor?.x, tex.defaultAnchor?.y);
      cloud.label = 'tram-ma-dust'; this.smoke.push(cloud);
    }
    this.column = sprite(air, columnTexture(), true, 0.5, 1);
    this.column.position.set(this.cx, this.cy);
    for (let i = 0; i < VK_MOTES; i++) {
      const o = i * 4; this.mote[o] = i * TAU / VK_MOTES + hash(i) * 0.2; this.mote[o + 1] = i * 24;
      this.mote[o + 2] = (95 + 35 * hash(i + 100)) * k; this.mote[o + 3] = i & 1;
      const s = sprite(air, dotTexture(), true); s.tint = i & 1 ? 0xffffff : 0xffe08a; this.motes.push(s);
    }
    const c = this.climax.clock, impact = c.impactMs, h = this.heading;
    let firstWeapon = h.impactFrame;
    let apexX = 0, apexY = -ORBIT_H;
    for (let frame = 1; frame <= h.descentFrame; frame++) {
      for (let r = h.offsets[frame - 1]; r < h.offsets[frame]; r++) {
        if (h.layer[r] !== 0) continue;
        if (frame < firstWeapon) firstWeapon = frame;
        if (frame === h.descentFrame) { apexX = h.x[r]; apexY = h.y[r]; }
        break;
      }
    }
    this.firstWeaponFrame = firstWeapon;
    const descent = c.timeOf(h.descentFrame);
    for (let i = 0; i < VK_BLADES; i++) {
      const o = i * 5, a = i * TAU / VK_BLADES;
      this.blade[o] = a; this.blade[o + 1] = VK_TELEGRAPH_MS + i * 30;
      this.blade[o + 2] = descent - 730 + i * 16;
      this.blade[o + 3] = (apexX + (i % 2 ? 1 : -1) * (2 + i % 4)) * k;
      this.blade[o + 4] = (apexY + ((i * 5) % VK_BLADES - 7.5) * 9) * k;
      // Slender, faint, short trail drawn behind its sword; the sword itself is a normal-blend sprite so its silhouette stays crisp.
      const trail = new ClimaxTrail({ points: VK_TRAIL_POINTS, width: VK_TRAIL_WIDTH * k, alpha: VK_TRAIL_ALPHA, maxAgeMs: VK_TRAIL_AGE_MS, texture: ribbonGradient(2) });
      air.addChild(trail.mesh); this.trails.push(trail);
      this.blades.push(sprite(air, art[VK_CELLS.blade], false));
    }
    this.solo.push(this.sigil, this.aura, this.mark, this.column, this.rings[0], this.rings[1], this.cracks, this.cracksCold);
    const release = impact + c.hitStopMs, end = c.durationMs;
    for (let i = 0; i < VK_EMBERS; i++) {
      const o = i * 7, a = hash(i + 200) * TAU, sp = (0.04 + 0.1 * hash(i + 300)) * k, delay = i * 8;
      this.ember[o] = this.ix + Math.cos(a) * 30 * k * hash(i + 400); this.ember[o + 1] = this.iy + Math.sin(a) * 15 * k * hash(i + 400);
      this.ember[o + 2] = Math.cos(a) * sp; this.ember[o + 3] = -(0.12 + 0.18 * hash(i + 500)) * k;
      this.ember[o + 4] = delay; this.ember[o + 5] = Math.min(1200 + 700 * hash(i + 600), end - release - delay - 1);
      this.ember[o + 6] = (0.24 + 0.18 * hash(i + 700)) * k;
      const tex = this.sheet[8 + (i & 1)];
      this.embers.push(sprite(air, tex, false, tex.defaultAnchor?.x, tex.defaultAnchor?.y));
    }
    const tl = this.timeline;
    tl[0] = 0; tl[1] = VK_TELEGRAPH_MS; tl[2] = impact; tl[3] = release; tl[4] = release + VK_HIT_MS; tl[5] = end;
    this.restart();
  }

  private readonly forward = (): void => {
    this.event.beat = this.beat;
    this.onEvent?.(this.event);
  };
  get durationMs(): number { return this.climax.durationMs; }
  /** True during the 150 ms freeze; read from the cast clock so beat handlers already see the new state. */
  get frozen(): boolean { const t = this.climax.now[0]; return !this.dead && t >= this.timeline[2] && t < this.timeline[3]; }
  get impactMs(): number { return this.timeline[2]; }
  /** Beat index (0-4) at cast time `tMs`, 5 once the cast is over. */
  beatAt(tMs: number): number { const tl = this.timeline; let b = 0; while (b < 5 && tMs >= tl[b + 1]) b++; return b; }
  hitFlash(target: number): void { this.climax.hitFlash(target); }

  restart(): void {
    this.climax.restart(); this.beat = -1; this.shake[0] = this.shake[1] = 0;
    for (let i = 0; i < VK_BLADES; i++) { this.trails[i].reset(); this.blades[i].alpha = 0; }
    for (let i = 0; i < VK_MOTES; i++) this.motes[i].alpha = 0;
    for (let i = 0; i < VK_EMBERS; i++) this.embers[i].alpha = 0;
    for (let i = 0; i < VK_SMOKE; i++) this.smoke[i].alpha = 0;
    this.coilBack.alpha = this.coilFront.alpha = 0;
    for (let i = 0; i < SOLO; i++) this.solo[i].alpha = 0;
  }

  /** Draws cast time `tMs`; returns false once the cast has ended. */
  update(tMs: number): boolean { this.climax.now[0] = tMs; return this.advance(); }
  /** Draws the cast time held in `climax.now[0]`. */
  advance(): boolean {
    const tMs = this.climax.now[0], tl = this.timeline, impact = tl[2], release = tl[3];
    // Procedural clock: stands still through the hit-stop, as the baked hold does.
    this.t[0] = tMs < impact ? tMs : tMs < release ? impact : tMs - (release - impact);
    this.t[1] = tMs - release;
    let b = 0; while (b < 5 && tMs >= tl[b + 1]) b++;
    while (this.beat < b && this.beat < 4) { this.beat++; this.event.tMs = tl[this.beat]; this.emitBeat(); }
    const alive = this.climax.advance();
    if (this.dead) return false; // an event handler destroyed the cast
    this.drawSigils(); this.drawImpact(); this.flush(); this.drawMotes(); this.drawSwords(); this.drawSheetFour(); this.drawEmbers();
    return alive;
  }
  private emitBeat(): void {
    const v = this.event; v.type = 'beat'; v.beat = this.beat; v.x = this.ix; v.y = this.iy; v.target = -1;
    this.onEvent?.(v);
  }

  /** Beat 1: Bagua sigil and aura under the caster, light column, 36 qi motes spiralling in; target mark through beat 2. */
  /** Writes sprite `i` of the solo table: scale x, scale y, rotation, alpha. */
  private put(i: number, sx: number, sy: number, rot: number, alpha: number): void {
    const o = i * 4, v = this.soloT; v[o] = sx; v[o + 1] = sy; v[o + 2] = rot; v[o + 3] = alpha;
  }
  private drawSigils(): void {
    const p = this.t[0], impact = this.timeline[2], live = p < impact ? 1 : 0;
    const grow = Math.min(1, p / 450), gm = grow - 1, back = 0.3 * (1 + 2.2 * gm * gm * gm + 1.2 * gm * gm);
    const fade = p < VK_TELEGRAPH_MS ? 1 : Math.max(0, 1 - (p - VK_TELEGRAPH_MS) / 1000);
    this.put(SIGIL, back, back, p * 0.0006, live * fade * grow);
    const pulse = 0.38 + 0.02 * Math.sin(p * 0.006);
    this.put(AURA, pulse, pulse, -p * 0.0009, live * fade * (0.45 + 0.15 * Math.sin(p * 0.008)) * grow);
    const m = Math.min(1, Math.max(0, (p - VK_TELEGRAPH_MS) / 500)), ms = 0.2 + 0.03 * m;
    this.put(MARK, ms, ms, p * 0.0025, live * 0.8 * m * m);
    const rise = Math.min(1, Math.max(0, (p - 300) / 700)), colFade = p < VK_TELEGRAPH_MS ? 1 : Math.max(0, 1 - (p - VK_TELEGRAPH_MS) / 600);
    this.put(COLUMN, 1.1 * this.k * (1 + 0.08 * Math.sin(p * 0.02)), 2.6 * this.k * (rise * (2 - rise)), 0, 0.9 * rise * colFade);
  }
  /** Applies the solo table in one loop: the hot loop the optimizing compiler picks up, so no Pixi setter argument is boxed. */
  private flush(): void {
    const v = this.soloT;
    for (let i = 0; i < SOLO; i++) {
      const s = this.solo[i], o = i * 4, alpha = v[o + 3];
      if (alpha <= 0.004) { s.alpha = 0; continue; }
      s.alpha = alpha; s.scale.set(v[o], v[o + 1]); s.rotation = v[o + 2];
    }
  }
  private drawMotes(): void {
    const p = this.t[0], k = this.k;
    for (let i = 0; i < VK_MOTES; i++) {
      const o = i * 4, s = this.motes[i], u = (p - this.mote[o + 1]) / MOTE_LIFE;
      if (u < 0 || u >= 1) { show(s, 0); continue; }
      const e = u * u, r = this.mote[o + 2] * (1 - e), a = this.mote[o] + 2.4 * u;
      s.position.set(this.cx + Math.cos(a) * r, this.cy + Math.sin(a) * r * VK_GROUND_Y - (15 + 75 * e) * k);
      const sc = (0.22 + 0.12 * this.mote[o + 3]) * k * (1 - 0.4 * e);
      s.scale.set(sc, sc); show(s, Math.sin(Math.PI * u));
    }
  }

  /** Writes the blade `i` centre at procedural time t[0] (and at t[0] - 8 ms with `back`) into p[slot..slot+1]. */
  private bladeAt(i: number, slot: number): void {
    const o = i * 5, launch = this.blade[o + 1], merge = this.blade[o + 2], k = this.k;
    const p = slot ? this.t[0] - 8 : this.t[0];
    const orbitAt = launch + FLIGHT_MS, ox = this.ix, oy = this.iy - ORBIT_H * k, R = ORBIT_R * k;
    const a0 = this.blade[o], bob = 5 * k, G = VK_GROUND_Y;
    if (p < orbitAt) {
      // Cubic Hermite from the caster into the orbit, entering along the orbit's tangent with a long handle so the turn spreads
      // over the flight; the ease e(u) slows the sword so it joins the orbit at the orbit's own speed (no kink, no snap).
      const sx = this.cx, sy = this.cy - 80 * k, mx = (sx + ox) * 0.5, my = Math.min(sy, oy) - 160 * k, ph = orbitAt * 0.004 + a0;
      const ex = ox + Math.cos(a0) * R, ey = oy + Math.sin(a0) * R * G + bob * Math.sin(ph);
      let vx = -Math.sin(a0) * R * ORBIT_W * FLIGHT_MS, vy = (Math.cos(a0) * R * G * ORBIT_W + bob * 0.004 * Math.cos(ph)) * FLIGHT_MS;
      const V = Math.sqrt(vx * vx + vy * vy), L = Math.max(V, 0.9 * Math.sqrt((ex - sx) * (ex - sx) + (ey - sy) * (ey - sy)));
      const sl = V / L; vx *= 1 / sl; vy *= 1 / sl;
      const w = Math.max(0, (p - launch) / FLIGHT_MS), u = (2 - sl) * w - (1 - sl) * w * w, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = 3 * u2 - 2 * u3, h11 = u3 - u2;
      this.p[slot] = h00 * sx + h10 * 2 * (mx - sx) + h01 * ex + h11 * vx;
      this.p[slot + 1] = h00 * sy + h10 * 2 * (my - sy) + h01 * ey + h11 * vy;
      return;
    }
    // Keep orbital velocity at entry and brake smoothly into separate spine sockets.
    const a = a0 + ORBIT_W * (p - orbitAt);
    const bx = ox + Math.cos(a) * R, by = oy + Math.sin(a) * R * G + bob * Math.sin(p * 0.004 + a0);
    if (p < merge) { this.p[slot] = bx; this.p[slot + 1] = by; return; }
    const u = Math.min(1, (p - merge) / MERGE_MS), e = u * u * (3 - 2 * u);
    this.p[slot] = bx + (this.ix + this.blade[o + 3] - bx) * e;
    this.p[slot + 1] = by + (this.iy + this.blade[o + 4] - by) * e;
  }

  /** Beat 2: swords launch, orbit and fuse at different heights along the colossal blade. */
  private drawSwords(): void {
    const p = this.t[0], k = this.k, half = 210 * BLADE_SCALE * k;
    for (let i = 0; i < VK_BLADES; i++) {
      const s = this.blades[i], tr = this.trails[i], launch = this.blade[i * 5 + 1], left = this.blade[i * 5 + 2] + MERGE_MS - p;
      if (p < launch || left <= 0) { show(s, 0); if (tr.length) tr.reset(); continue; }
      this.bladeAt(i, 0); this.bladeAt(i, 2);
      let dx = this.p[0] - this.p[2], dy = this.p[1] - this.p[3];
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 1e-6) { dx /= len; dy /= len; } else { dx = 0; dy = 1; }
      s.position.set(this.p[0], this.p[1]);
      const r = this.bladeRot, ro = i * 2, aim = Math.atan2(dy, dx) + Math.PI / 4; // the studio blade is drawn tip up-right
      const dt = p - r[ro + 1];
      if (s.alpha === 0 || dt <= 0 || dt > 100) r[ro] = aim;
      else {
        const turn = aim - r[ro] - TAU * Math.round((aim - r[ro]) / TAU);
        r[ro] += turn * (1 - Math.exp(-dt / TURN_MS));
      }
      r[ro + 1] = p; s.rotation = r[ro];
      s.scale.set(BLADE_SCALE * k, BLADE_SCALE * k);
      show(s, Math.min(1, (p - launch) / 120, left / 92));
      if (s.alpha === 0) { if (tr.length) tr.reset(); continue; }
      tr.now[0] = p;
      tr.push(this.p[0] - dx * half, this.p[1] - dy * half);
    }
  }

  /** Beats 3–4: baked contact, then two ground rings and glowing cracks after release. */
  private drawImpact(): void {
    const tMs = this.t[0], q = this.t[1], impact = this.timeline[2], end = this.timeline[5], k = this.k;
    const contact = tMs >= impact ? 1 : 0, qq = Math.max(0, q);
    const u0 = Math.max(0, q) / 520, u1 = Math.max(0, q - 110) / 680;
    const e0 = 1 - (1 - u0) * (1 - u0) * (1 - u0), e1 = 1 - (1 - u1) * (1 - u1) * (1 - u1);
    const r0 = 0.1 + 0.75 * e0, r1 = 0.1 + 0.55 * e1;
    this.put(RING, r0, r0, 0, q >= 0 && u0 < 1 ? contact * (1 - u0) * Math.sqrt(1 - u0) : 0);
    this.put(RING + 1, r1, r1, 0, u1 < 1 && q >= 110 ? contact * (1 - u1) * Math.sqrt(1 - u1) : 0);
    const after = q >= 0 ? contact : 0;
    const open = Math.min(1, qq / 220), cs = 0.95 * (0.55 + 0.45 * open * (2 - open));
    const fadeOut = Math.min(1, (end - (qq + this.timeline[3])) / 700);
    this.put(CRACKS, cs, cs, this.dirRad, after * fadeOut * Math.max(0, 1 - qq / 1800));
    this.put(CRACKS + 1, cs, cs, this.dirRad, after * fadeOut * Math.min(1, qq / 400));
    const a = after && q < 320 ? 5 * k * (1 - q / 320) * (1 - q / 320) : 0;
    this.shake[0] = a * Math.sin(q * 0.11); this.shake[1] = a * 0.6 * Math.cos(q * 0.137);
  }

  /** Sheet 4: use the exact authored blade row for the 3D front/rear coil.
   * Smoke centres travel on the projected ground plane; their billboards stay under the actors.
   */
  private drawSheetFour(): void {
    const h = this.heading, frame = this.climax.frame, t = this.t[0], q = this.t[1], k = this.k;
    this.coilBack.alpha = this.coilFront.alpha = 0;
    if (frame >= this.firstWeaponFrame && frame <= h.impactFrame) {
      for (let r = h.offsets[frame - 1], end = h.offsets[frame]; r < end; r++) {
        if (h.layer[r] !== 0) continue;
        const since = Math.max(0, t - (this.firstWeaponFrame - 1) * h.frameMs);
        const pose = Math.floor(since / 50) & 3;
        const a = Math.min(1, since / 140) * (0.67 + 0.22 * Math.sin(since * 0.031));
        const x = this.ix + h.x[r] * k, y = this.iy + h.y[r] * k;
        this.coilPose(this.coilBack, pose, x, y, 0.72 * a);
        this.coilPose(this.coilFront, pose + 4, x, y, a);
        break;
      }
    }
    for (let i = 0; i < VK_SMOKE; i++) {
      const s = this.smoke[i], u = (q - i * 15) / (680 + i % 3 * 75);
      if (u <= 0 || u >= 1) { show(s, 0); continue; }
      const a = this.dirRad + i * TAU / VK_SMOKE;
      const r = (22 + 96 * u * (2 - u)) * k;
      s.position.set(this.ix + Math.cos(a) * r, this.iy + Math.sin(a) * r * VK_GROUND_Y - (3 + 13 * u) * k);
      const scale = (0.12 + 0.20 * u) * k;
      s.scale.set(scale, scale * VK_GROUND_Y);
      show(s, Math.min(1, u * 10) * (1 - u) * 0.76);
    }
  }

  private coilPose(s: PIXI.Sprite, pose: number, x: number, y: number, alpha: number): void {
    const tex = this.sheet[pose];
    if (s.texture !== tex) {
      s.texture = tex;
      s.anchor.set(tex.defaultAnchor?.x ?? 0.5, tex.defaultAnchor?.y ?? 0.5);
    }
    s.position.set(x, y);
    s.scale.set(0.39 * this.k, 0.39 * this.k);
    show(s, alpha);
  }

  /** Beat 5: baked embers travel on ballistic arcs and fade into the crater. */
  private drawEmbers(): void {
    const q = this.t[1], k = this.k;
    for (let i = 0; i < VK_EMBERS; i++) {
      const o = i * 7, s = this.embers[i], t = q - this.ember[o + 4], life = this.ember[o + 5], u = t / life;
      if (t < 0 || u >= 1) { show(s, 0); continue; }
      const x = this.ember[o] + this.ember[o + 2] * t, y = this.ember[o + 1] + this.ember[o + 3] * t + 0.00022 * k * t * t;
      const sc = this.ember[o + 6] * (1 - 0.5 * u), env = u < 0.1 ? u * 10 : 1 - (u - 0.1) / 0.9;
      s.position.set(x, y); s.scale.set(sc, sc); show(s, env * (1 - u));
    }
  }

  private dead = false;
  destroy(): void {
    this.dead = true; this.beat = 4;
    this.climax.destroy();
    for (const tr of this.trails) tr.destroy();
    for (const r of this.roots) r.destroy({ children: true });
    this.trails.length = this.blades.length = this.motes.length = this.embers.length = this.roots.length = 0;
  }
}

/** Pooled show/hide through alpha only: a Pixi 8 `visible` write marks the render group's structure dirty and rebuilds it. */
function show(s: PIXI.Sprite, alpha: number): void { s.alpha = alpha > 0.004 ? alpha : 0; }

/** Loads Dot's imported studio atlas (`lenhon-spritesheet-atlas-v1`, Factory PR #85) into textures keyed by cell. */
export async function loadVanKiemAtlas(url: string): Promise<Record<string, Texture>> {
  const atlas = await (await fetch(url)).json();
  if (atlas.format !== 'lenhon-spritesheet-atlas-v1') throw Error(`Unexpected atlas format ${atlas.format}`);
  const base = url.slice(0, url.lastIndexOf('/') + 1), pages: Record<string, Texture> = {}, out: Record<string, Texture> = {};
  for (const [name, f] of Object.entries<any>(atlas.frames)) {
    pages[f.page] ??= await (PIXI as any).Assets.load(base + f.page);
    out[name] = frameTexture(pages[f.page], f.frame.x, f.frame.y, f.frame.w, f.frame.h, f.pivot);
  }
  return out;
}

/** Visual event (cast ms) of each staged SFX cue on the five beats: buildup at cast, telegraph at the sword launch,
 * impact and hold at contact (hold fills the 150 ms freeze), embers at the release. */
export function vanKiemSfxEvents(skill: VanKiemTramMa): Record<'buildup' | 'telegraph' | 'impact' | 'hold' | 'embers', number> {
  const tl = skill.timeline;
  return { buildup: tl[0], telegraph: tl[1], impact: tl[2], hold: tl[2], embers: tl[3] };
}
