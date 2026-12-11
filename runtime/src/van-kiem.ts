// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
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
import { ClimaxClock, ClimaxPlayback, ClimaxTrail, VK_HIT_STOP_MS, ribbonGradient } from './climax.js';
import type { ClimaxEvent, ClimaxPlayOptions } from './climax.js';
import { smoothUnit, TRAM_MA_HANDOFF_MS } from './tram-ma-cadence.js';
import { COL_ALPHA, COL_ROTATION, COL_SCALE_X, COL_SCALE_Y, COL_X, COL_Y, SPRITE_STRIDE, SpriteTable, hasPixiFields } from './zero-gc.js';

/** Total impact freeze, ms (the climax clock retimes the baked hold to it). */
export const VK_HIT_STOP = VK_HIT_STOP_MS;
export const VK_BLADES = 16;
/** Flying-sword trail: samples, width (px at scale 1), mesh alpha, sample lifetime (ms). */
export const VK_TRAIL_POINTS = 6, VK_TRAIL_WIDTH = 2.5, VK_TRAIL_ALPHA = 0.45, VK_TRAIL_AGE_MS = 90;
export const VK_MOTES = 36;
export const VK_EMBERS = 26;
const VK_SMOKE = 5, VK_FISSURES = 5, VK_WAVE_POCKETS = 18;
/** One ground wave, measured in the unsquashed plane, and the inverse used for side cues. */
export const VK_WAVE_RADIUS = 220, VK_WAVE_ORIGIN = 28, VK_WAVE_MS = 465;
export function tramMaWaveArrival(dx: number, dy: number, squash = VK_GROUND_Y, scale = 1): number {
  const u = (Math.hypot(dx, dy / squash) / scale - VK_WAVE_ORIGIN) / (VK_WAVE_RADIUS - VK_WAVE_ORIGIN);
  return u > 1 ? Infinity : VK_WAVE_MS * (1 - Math.cbrt(1 - Math.max(0, u)));
}
/** Buildup ends and the swords launch, ms. */
export const VK_TELEGRAPH_MS = TRAM_MA_HANDOFF_MS;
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
  /** Optional above-ground slot behind actors for the orbit choreography. */
  orbitBehindActors?: Container;
  groundY?: number;
  /** Ground-relative positions of the two secondary targets, in display space. */
  peripheral?: readonly (readonly [number, number])[];
  onEvent?: (event: VanKiemEvent) => void;
}

const TAU = Math.PI * 2;
// Native sizes follow the climax pack: its colossal sword cell is 185 px tall, the baked crater 139 px wide.
const TURN_MS = 12, FLIGHT_MS = 450, MERGE_MS = 480, ORBIT_W = 0.0022, BLADE_SCALE = 0.13, MOTE_LIFE = 520, ORBIT_R = 130, ORBIT_H = 300;
/** Solo-table rows. */
const ORBIT_OPEN_MS = 570, ORBIT_READY_MS = 1170, ORBIT_RATE = .00150;
const CHARGE_SWEEP = 4, CHARGE_TRANSFERS = 8, CHARGE_HANDOFF = 1370;
const BLADE_UPRIGHT = -Math.PI / 4; // authored blade tip points up-right
const SIGIL = 0, AURA = 1, MARK = 2, COLUMN = 3, RING = 4, SOLO = 5;
const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };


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
/** Set-up only: shade a compact cluster of soft, scalloped cloud volumes.
 * Directional rim and a charcoal underside give it a readable silhouette. */
const apexMistTexture = () => canvasTexture('apex-storm-mass', 192, 112, c => {
  const w = 192, h = 112, image = c.createImageData(w, h), pixels = image.data;
  const blobs = [[-.59,.08,.37,.42],[-.31,-.13,.38,.58],[.00,-.18,.45,.59],[.38,.02,.44,.48],[.63,.14,.27,.38]];
  for (let y = 0; y < h; y++) {
    const v = (y + .5) / h * 2 - 1;
    for (let x = 0; x < w; x++) {
      const u = (x + .5) / w * 2 - 1;
      const ux = u + .021 * Math.sin(16 * v + u * 13);
      const vy = v + .028 * Math.sin(19 * u - v * 4) + .014 * Math.cos(34 * u + v * 12);
      let shell = 0, rim = 0;
      for (let j = 0; j < blobs.length; j++) {
        const c = blobs[j], dx = (ux - c[0]) / c[2], dy = (vy - c[1]) / c[3];
        const f = Math.max(0, 1 - dx * dx - dy * dy);
        shell = 1 - (1 - shell) * (1 - f);
        const edge = Math.max(0, -dy - .24 * dx);
        rim = Math.max(rim, smoothUnit((edge - .19) / .66) * smoothUnit(f * 13));
      }
      const body = smoothUnit(shell * 1.28), a = Math.round(241 * smoothUnit(shell * 4.3));
      const turbulent = .5 + .34 * Math.sin(u * 13.6 + 2.2 * Math.sin(vy * 7)) * Math.cos(vy * 9.7 - u * 5);
      const lit = 26 + 77 * rim + 35 * body + 14 * turbulent - 15 * smoothUnit((v + .10) * 1.6);
      const i = (y * w + x) * 4;
      pixels[i] = lit; pixels[i + 1] = lit + 5; pixels[i + 2] = lit + 12;
      pixels[i + 3] = a < 6 ? 0 : a;
    }
  }
  c.putImageData(image, 0, 0);
});

const stormVeilTexture = () => canvasTexture('apex-storm-veil', 128, 64, c => {
  c.save(); c.scale(1, .48);
  for (let i = 0; i < 3; i++) {
    const x = 36 + 27 * i, y = 61 + 6 * (i & 1), r = 30 + (i === 1 ? 8 : 0);
    const grad = c.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(110,127,150,.52)');
    grad.addColorStop(.46, 'rgba(98,114,138,.22)');
    grad.addColorStop(1, 'rgba(77,94,125,0)');
    c.fillStyle = grad; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.restore();
});

/** Three variations of a short stepped channel; alpha falls off at the cloud-side
 * end. Sprites reveal inward toward the weld, not outward from the weapon. */
const stormArcTexture = (variant: number) => canvasTexture('apex-storm-arc:' + variant, 147, 53, c => {
  const z = variant * 2;
  const main = [[2,26],[20,19-z],[33,25+z],[48,17],[63,25-z],[72,29],[96,18+z],[112,31-z],[125,23+z],[143,26]];
  const branch = [[48,17],[60,10-z],[75,13],[82,5+z]];
  const twig = [[96,18+z],[111,10],[116,4+z]];
  const tail = [[72,29],[86,39-z],[97,36+z],[106,46-z]];
  const draw = (v: number[][]) => {
    c.beginPath(); c.moveTo(v[0][0], v[0][1]);
    for (let i = 1; i < v.length; i++) c.lineTo(v[i][0], v[i][1]);
    c.stroke();
  };
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = 'rgba(91,164,235,.30)'; c.lineWidth = 5.8; draw(main);
  c.strokeStyle = 'rgba(152,219,255,.65)'; c.lineWidth = 2.6; draw(main);
  c.strokeStyle = 'rgba(238,251,255,.95)'; c.lineWidth = 1.3; draw(main);
  c.strokeStyle = 'rgba(147,206,250,.69)'; c.lineWidth = .95; draw(branch); draw(twig); draw(tail);
  const fade = c.createLinearGradient(0, 0, 147, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(.18, 'rgba(0,0,0,.8)');
  fade.addColorStop(.79, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,.9)');
  c.globalCompositeOperation = 'destination-in'; c.fillStyle = fade; c.fillRect(0, 0, 147, 53);
});
/** Ground-width cel. Bottom-facing edge is the actual pressure front; the
 * lower dark area leads into a taller dust bank behind it. No opaque disk. */
const wavePocketTexture = (accent: boolean) => canvasTexture(accent ? 'wave-dust-rim' : 'wave-dust-matte', 104, 43, c => {
  const grad = c.createLinearGradient(0, 6, 0, 39);
  grad.addColorStop(0, 'rgba(174,157,132,0)');
  grad.addColorStop(.37, 'rgba(159,148,130,.58)');
  grad.addColorStop(.68, 'rgba(117,106,93,.82)');
  grad.addColorStop(.93, 'rgba(56,48,41,.84)');
  grad.addColorStop(1, 'rgba(48,41,35,0)');
  c.fillStyle = grad;
  c.beginPath(); c.moveTo(0, 34);
  c.bezierCurveTo(5, 29, 13, 23, 21, 24);
  c.bezierCurveTo(21, 11, 39, 10, 43, 20);
  c.bezierCurveTo(47, 7, 64, 3, 68, 19);
  c.bezierCurveTo(80, 11, 89, 22, 87, 27);
  c.bezierCurveTo(96, 25, 99, 32, 104, 34);
  c.bezierCurveTo(87, 41, 20, 40, 0, 34); c.closePath(); c.fill();
  const inner = c.createLinearGradient(0, 17, 0, 37);
  inner.addColorStop(0, 'rgba(202,179,146,0)');
  inner.addColorStop(.62, 'rgba(202,179,146,.36)');
  inner.addColorStop(1, 'rgba(202,179,146,0)');
  c.fillStyle = inner; c.beginPath(); c.moveTo(7, 34);
  c.quadraticCurveTo(39, 18, 49, 26); c.quadraticCurveTo(76, 16, 96, 35);
  c.quadraticCurveTo(56, 40, 7, 34); c.fill();
  if (accent) {
    c.strokeStyle = 'rgba(255,220,151,.86)'; c.lineWidth = 1.7; c.lineCap = 'round';
    c.beginPath(); c.moveTo(25, 35); c.quadraticCurveTo(44, 38, 63, 36.3); c.stroke();
    c.strokeStyle = 'rgba(236,204,149,.48)'; c.lineWidth = 1.15;
    c.beginPath(); c.moveTo(72, 35.8); c.quadraticCurveTo(78, 35, 85, 34); c.stroke();
  }
});
/** Small angular variations painted once: dark tapered cores, with short offset
 * amber edges. Each static cel is revealed along its own axis on the ground plane. */
const fissureTexture = (i: number) => canvasTexture('fissure:' + i, 152, 54, c => {
  const ys = [27, 27 + Math.round((hash(i + 10) - .5) * 13), 26 + Math.round((hash(i + 40) - .5) * 20), 26];
  const xs = [0, 37 + i * 2, 77 - i * 3, 142];
  const ws = [3.8, 3.5, 2, .35];
  c.beginPath();
  c.moveTo(0, ys[0] - ws[0]);
  for (let j = 1; j < 4; j++) c.lineTo(xs[j], ys[j] - ws[j]);
  for (let j = 3; j >= 0; j--) c.lineTo(xs[j], ys[j] + ws[j]);
  c.closePath(); c.fillStyle = '#2b231a'; c.fill();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(225,158,67,.74)'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(11, ys[0] - 3.2);
  c.lineTo(xs[1], ys[1] - 3.2); c.lineTo(xs[2] - 11, ys[2] - 1.8); c.stroke();
  c.strokeStyle = '#2b231a'; c.lineWidth = 2.5;
  c.beginPath(); c.moveTo(xs[2] - 11, ys[2]);
  c.lineTo(xs[2] + 3, ys[2] + 10); c.lineTo(xs[2] + 25, 46 - (i & 1) * 36); c.stroke();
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
  private readonly orbitRear: PIXI.Sprite[] = [];
  /** Per orbit blade: angle, reveal, lift, weld, socket x/y, approach side. */
  private readonly orbitBlade = new Float64Array(VK_BLADES * 7);
  private readonly orbitWeld = new Float64Array(3);
  private readonly apexMist: PIXI.Sprite[] = [];
  private readonly mistVeil: PIXI.Sprite | null;
  private readonly apex = new Float64Array(2);
  private readonly tipContact: PIXI.Sprite | null;
  private readonly stormArcs: PIXI.Sprite[] = [];
  private readonly mistBreakMs: number;
  readonly motes: PIXI.Sprite[] = [];
  readonly embers: PIXI.Sprite[] = [];
  private readonly smoke: PIXI.Sprite[] = [];
  private readonly fissures: PIXI.Sprite[] = [];
  private readonly pulses: PIXI.Sprite[] = [];
  private readonly mergeLights: PIXI.Sprite[] = [];
  private readonly waveCue = new Float64Array(2);
  private readonly waveTextureRadius: number;
  private readonly wavePockets: PIXI.Sprite[] = [];
  /** Ground-plane direction and roughness per pocket. */
  private readonly wavePocketPose = new Float32Array(VK_WAVE_POCKETS * 4);
  private readonly groundY: number;
  /** Sheet 4 coil: one fixed sprite per pose, rear poses 0-3 then front poses 4-7, so a pose change writes no texture or anchor. */
  private readonly coils: PIXI.Sprite[] = [];
  /** Rear pose (0-3) drawn last frame, -1 when the coil is hidden. */
  private readonly coilPoseNow = new Int32Array(1);
  /** `travel` for `drawApexMist()`: written by `drawSheetFour()` so no double crosses a call. */
  private readonly mistTravel = new Float64Array(1);
  /** Per smoke puff: cos and sin of its ground direction, radial reach, alpha weight (constant per cast). */
  private readonly smokePose = new Float64Array(VK_SMOKE * 4);
  /** Per storm arc: rotation and length / 143 (constant per arc; `Math.hypot` allocates its argument list in V8). */
  private readonly arcPose = new Float64Array(12);
  private readonly sheet: Texture[];
  private readonly heading: ClimaxPlayOptions['heading'];
  private readonly firstWeaponFrame: number;
  beat = -1;
  private readonly sigil: PIXI.Sprite; private readonly aura: PIXI.Sprite; private readonly mark: PIXI.Sprite;
  private readonly column: PIXI.Sprite | null;
  private readonly ring: PIXI.Sprite;
  private readonly roots: PIXI.Container[] = [];
  private readonly solo: (PIXI.Sprite | null)[] = [];
  /**
   * Every sprite outside the impact, sword and polish tables that a draw pass moves: the solo sprites (sigil, aura, mark,
   * column, ring), the non-polish motes, the Sheet 4 coils, the smoke puffs and the embers. Draw code writes `fxT`
   * (= `fx.rows`); `fx.flush()` is their only Pixi write site, so no draw function calls a setter with a double. Rows per
   * group start at `fxAt` (motes, coils, smoke, embers); `soloRow[i]` is solo sprite `i`'s row, -1 when it does not exist.
   */
  private fx!: SpriteTable;
  private fxT: Float64Array = new Float64Array(0);
  private readonly fxAt = new Int32Array(4);
  private readonly soloRow = new Int32Array(SOLO);
  /** Polish: caster lift at `t[0]` (tramMaCasterLift), written by `advance` for the orbit passes. */
  private readonly casterLift = new Float64Array(1);
  /** False when the trail meshes lack Pixi 8's container fields (Pixi 7): `fadeTrails` then uses the alpha setter. */
  private meshFields = false;
  private readonly dirRad: number;
  /** [0] procedural time, [1] ms since release; written once per update so helpers never take a double argument. */
  private readonly t = new Float64Array(2);
  /** Per blade: orbit phase, launch ms, merge start ms, blade-spine offset x/y. */
  private readonly blade = new Float32Array(VK_BLADES * 5);
  /** Per blade: drawn rotation and the cast time it was drawn at, so the sprite turns smoothly through tight curves. */
  private readonly bladeRot = new Float64Array(VK_BLADES * 2);
  /** Per mote: angle, start ms, start radius, tint flag. */
  private readonly mote = new Float32Array(VK_MOTES * 4);
  /** Per ember: ground x/y, projected landing dx/dy, delay, life, scale, lift. */
  private readonly ember = new Float32Array(VK_EMBERS * 8);
  /** Scratch for blade positions: x, y at t and at t - 8 ms. */
  private readonly p = new Float64Array(4);
  /**
   * Blade sprites (non-polish path): `drawSwords` writes x, y, rotation and alpha into `sword` (= `swords.rows`, SPRITE_STRIDE
   * per blade; alpha -1 when not placed, read back next frame for the turn) and `swords.flush()` writes the sprites.
   */
  private swords: SpriteTable | null = null;
  /**
   * `drawImpact` sprites: fissures, underfoot pulses, weld glints, tip contact (rows in that order; `impactAt` holds the
   * first row of pulses, glints and contact, -1 for a missing pulse or contact). `drawImpact` writes alpha (and fissure
   * scale) into `impact.rows`; `impact.flush()` is their only Pixi write site.
   */
  private impact!: SpriteTable;
  private readonly impactAt = new Int32Array(4);
  /** Per fissure: full-length x scale (a per-frame hash() call would return a boxed double when not inlined). */
  private readonly fissureWidth = new Float64Array(VK_FISSURES);
  private sword: Float64Array = new Float64Array(0);
  /** Per trail, from `drawSwords` to `fadeTrails`: mesh alpha, -1 when the trail was not pushed this frame. */
  private readonly trailAlpha = new Float64Array(VK_BLADES);
  /** Polish-mode sprites (orbit swords front/rear, charge motes, pressure pockets, storm arcs, veil, apex mist), written by
   * `polish.flush()` from `polishT`: x, y, rotation (NaN: leave as is), scale x, scale y, alpha. The draw functions compute
   * into the table and call no Pixi setter, so none of their doubles is boxed. */
  private readonly polishSprites: PIXI.Sprite[] = [];
  /** ZeroGCPixiHelper table over `polishSprites` (adopted: anchors, textures and parents stay as created). Its `rows`
   * are the polish table; its `flush()` is the one Pixi write site for these sprites. Null without polish. */
  private polish: SpriteTable | null = null;
  private polishT: Float64Array = new Float64Array(0);
  /** First `polishT` row of each group. */
  private readonly polishAt = new Int32Array(6);
  /** Draw passes in order. `advance` calls them from one call site; with this many targets it is megamorphic, so TurboFan
   * compiles each pass on its own inlining budget instead of inlining small ones into `advance`, where Pixi setters
   * that no longer fit the budget would stay calls and box their double arguments. */
  private readonly passes: (() => void)[] = [
    () => this.drawSigils(), () => this.drawImpact(), () => this.impact.flush(), () => this.drawMotes(), () => this.drawSwords(),
    () => this.flushSwords(), () => this.fadeTrails(), () => this.drawSheetFour(), () => this.drawEmbers(),
    () => this.fx.flush(), () => this.polish?.flush(),
  ];
  private readonly ix: number; private readonly iy: number; private readonly cx: number; private readonly cy: number;
  private readonly k: number;
  private onEvent?: (event: VanKiemEvent) => void;

  constructor(options: VanKiemOptions) {
    const k = this.k = options.scale ?? 1, g = this.groundY = options.groundY ?? VK_GROUND_Y;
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
    above.label = 'tram-ma-consequences';
    const polish = !!options.orbitBehindActors;
    const flashClock = new ClimaxClock(options.heading, options.hitStopMs ?? VK_HIT_STOP);
    const stop = flashClock.impactMs + flashClock.hitStopMs;
    const peripheral = options.peripheral;
    for (let i = 0; i < 2; i++) {
      const p = peripheral?.[i];
      this.waveCue[i] = p ? tramMaWaveArrival(p[0] * k, p[1] * k, g, k) : Infinity;
    }
    const targetFlashes = peripheral ? [
      { atMs: flashClock.impactMs, ms: polish ? 83 : 42, strength: polish ? .96 : .78 },
      { atMs: stop + this.waveCue[0], ms: 52, strength: .42 },
      { atMs: stop + this.waveCue[1], ms: 52, strength: .42 },
    ] : options.targetFlashes;
    options.under.addChild(below);
    options.over.addChild(rear);
    this.climax = new ClimaxPlayback({ ...options, targetFlashes, over: options.over, onEvent: this.forward });
    this.event = this.climax.event as VanKiemEvent; this.event.beat = 0;
    options.under.addChild(above);
    options.over.addChild(air);
    this.roots.push(below, above, rear, air);
    for (let pose = 0; pose < 8; pose++) {
      const tex = this.sheet[pose];
      const s = sprite(pose < 4 ? rear : air, tex, false, tex.defaultAnchor?.x ?? 0.5, tex.defaultAnchor?.y ?? 0.5);
      s.label = pose < 4 ? 'tram-ma-coil-rear' : 'tram-ma-coil-front';
      s.scale.set(0.39 * k, 0.39 * k);
      this.coils.push(s);
    }
    this.coilPoseNow[0] = -1;
    this.mistVeil = polish ? sprite(rear, stormVeilTexture(), false) : null;
    if (this.mistVeil) this.mistVeil.label = 'tram-ma-storm-veil';
    if (polish) {
      const mist = apexMistTexture();
      for (let i = 0; i < 3; i++) {
        const s = sprite(rear, mist, false);
        s.label = 'tram-ma-apex-mist-' + i; this.apexMist.push(s);
      }
    }
    if (polish) {
      for (let i = 0; i < 6; i++) {
        const arc = sprite(air, stormArcTexture(i % 3), true, 0, 26 / 53);
        arc.label = 'tram-ma-storm-arc-' + i;
        this.stormArcs.push(arc);
        const group = i >> 1, right = (i & 1) !== 0;
        const x = right ? 103 - group * 13 : -137 + group * 17, y = right ? -50 + group * 7 : -55 + group * 8;
        const dx = -x, dy = -59 + 37 * group - y;
        this.arcPose[i * 2] = Math.atan2(dy, dx); this.arcPose[i * 2 + 1] = Math.hypot(dx, dy) / 143;
      }
    }
    this.tipContact = polish ? sprite(air, dotTexture(), true) : null;
    if (this.tipContact) {
      this.tipContact.label = 'tram-ma-contact-core';
      this.tipContact.position.set(this.ix + 3.5 * k, this.iy + 6.2 * k);
      this.tipContact.scale.set(1.0 * k, .76 * k);
    }
    const art = options.art, casterPlane = plane(below, this.cx, this.cy, k, g), markPlane = plane(below, this.ix, this.iy, k, g);
    this.sigil = sprite(casterPlane, art[VK_CELLS.sigil], false);
    this.aura = sprite(casterPlane, art[VK_CELLS.sigil], true);
    this.mark = sprite(markPlane, art[VK_CELLS.sigil], true);
    const impactPlane = plane(above, this.ix, this.iy, k, g);
    for (let i = 0; !polish && i < VK_FISSURES; i++) {
      const a = dir + i * TAU / VK_FISSURES + (hash(i + 44) - .5) * .52;
      const edge = sprite(impactPlane, fissureTexture(i), false, 0, .5);
      this.fissureWidth[i] = .51 + .25 * hash(i + 71);
      edge.label = 'tram-ma-fissure'; edge.rotation = a; edge.position.set(20 * Math.cos(a), 20 * Math.sin(a));
      this.fissures.push(edge);
    }
    const wave = art[VK_CELLS.ring];
    this.waveTextureRadius = (wave.frame?.width ?? wave.width) * .48;
    this.ring = sprite(impactPlane, wave, false, wave.defaultAnchor?.x, wave.defaultAnchor?.y);
    this.ring.label = 'tram-ma-wave';
    if (polish) {
      for (let i = 0; i < VK_WAVE_POCKETS; i++) {
        const j = i * 4, a = dir + (i + .34 * (hash(i + 365) - .5)) * TAU / VK_WAVE_POCKETS;
        const edge = sprite(impactPlane, wavePocketTexture(i % 5 === 1 || i === 13), false, .50, .83);
        edge.label = 'tram-ma-wave-front-' + i; edge.rotation = a - Math.PI / 2;
        this.wavePocketPose[j] = Math.cos(a); this.wavePocketPose[j + 1] = Math.sin(a);
        this.wavePocketPose[j + 2] = .72 + .54 * hash(i + 350);
        this.wavePocketPose[j + 3] = .66 + .32 * hash(i + 380);
        this.wavePockets.push(edge);
      }
    }
    for (let i = 0; i < 2; i++) {
      const p = peripheral?.[i], tex = options.textures['D-white-underfoot-' + i];
      if (!p || !tex) continue;
      const s = sprite(above, tex, false); s.position.set(this.ix + p[0] * k, this.iy + p[1] * k);
      s.label = 'tram-ma-underfoot'; s.scale.set(k, k); this.pulses[i] = s;
    }
    for (let i = 0; i < VK_SMOKE; i++) {
      const tex = this.sheet[10 + (i % 3)];
      const cloud = sprite(above, tex, false, tex.defaultAnchor?.x, tex.defaultAnchor?.y);
      cloud.label = 'tram-ma-dust'; this.smoke.push(cloud);
      const a = this.dirRad + i * TAU / VK_SMOKE + (hash(i + 37) - .5) * .78, o = i * 4;
      this.smokePose[o] = Math.cos(a); this.smokePose[o + 1] = Math.sin(a);
      this.smokePose[o + 2] = 44 + 35 * hash(i + 50); this.smokePose[o + 3] = .72 + .17 * hash(i + 88);
    }
    const charge = options.orbitBehindActors?.addChild(new PIXI.Container({ label: 'tram-ma-qi-transfer' }));
    if (charge) this.roots.push(charge);
    this.column = charge ? null : sprite(air, columnTexture(), true, 0.5, 1);
    if (this.column) { this.column.label = 'tram-ma-charge-column'; this.column.position.set(this.cx, this.cy); }
    for (let i = 0, n = charge ? CHARGE_SWEEP + CHARGE_TRANSFERS : VK_MOTES; i < n; i++) {
      const o = i * 4; this.mote[o] = i * TAU / VK_MOTES + hash(i) * 0.2; this.mote[o + 1] = i * 24;
      this.mote[o + 2] = (95 + 35 * hash(i + 100)) * k; this.mote[o + 3] = i & 1;
      const s = sprite(charge ?? air, dotTexture(), true);
      s.tint = i & 1 ? 0xfff1c9 : 0xffe08a;
      if (!charge && (i & 1)) s.tint = 0xffffff;
      this.motes.push(s);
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
    this.apex[0] = this.ix + apexX * k; this.apex[1] = this.iy + apexY * k;
    const descent = c.timeOf(h.descentFrame);
    let crossing = Infinity;
    if (polish) {
      for (let frame = h.descentFrame + 1; frame < h.impactFrame && crossing === Infinity; frame++) {
        for (let r = h.offsets[frame - 1]; r < h.offsets[frame]; r++) {
          if (h.layer[r] === 0 && h.y[r] - apexY >= 7) { crossing = c.timeOf(frame); break; }
        }
      }
    }
    this.mistBreakMs = crossing;
    const orbit = options.orbitBehindActors;
    const orbitRear = orbit?.addChild(new PIXI.Container({ label: 'tram-ma-summon-rear' }));
    if (orbitRear) this.roots.push(orbitRear);
    for (let i = 0; i < VK_BLADES; i++) {
      const o = i * 5, a = i * TAU / VK_BLADES;
      this.blade[o] = a; this.blade[o + 1] = VK_TELEGRAPH_MS + i * 30;
      this.blade[o + 2] = descent - 730 + i * 16;
      this.blade[o + 3] = (apexX + (i % 2 ? 1 : -1) * (2 + i % 4)) * k;
      this.blade[o + 4] = (apexY + (i - 7.5) * 9) * k;
      // Slender, faint, short trail drawn behind its sword; the sword itself is a normal-blend sprite so its silhouette stays crisp.
      const trail = new ClimaxTrail({ points: VK_TRAIL_POINTS, width: VK_TRAIL_WIDTH * k, alpha: VK_TRAIL_ALPHA, maxAgeMs: VK_TRAIL_AGE_MS, texture: ribbonGradient(2) });
      air.addChild(trail.mesh); this.trails.push(trail);
      const sword = sprite(air, art[VK_CELLS.blade], false);
      if (!orbitRear) sword.scale.set(BLADE_SCALE * k, BLADE_SCALE * k); // constant: drawSwords never changes it
      this.blades.push(sword);
      if (orbitRear) {
        sword.label = 'tram-ma-summon-front-' + i;
        const back = sprite(orbitRear, art[VK_CELLS.blade], false);
        back.label = 'tram-ma-summon-rear-' + i;
        this.orbitRear.push(back);
        const o = i * 7, lane = Math.floor(i / 3);
        const group = (i + 1) % 3; // interleave departures across the ring, 5 / 6 / 5
        const weld = this.orbitWeld[group] = descent - 510 + group * 190;
        this.orbitBlade[o] = a + dir * .5;
        this.orbitBlade[o + 1] = ORBIT_OPEN_MS + ((i * 5) % VK_BLADES) * 26;
        this.orbitBlade[o + 2] = VK_TELEGRAPH_MS + group * 160 + (lane % 3 - 1) * 20;
        this.orbitBlade[o + 3] = weld + (lane % 3 - 1) * 12;
        this.orbitBlade[o + 4] = apexX + (lane % 2 ? -1 : 1) * (3 + lane % 3);
        this.orbitBlade[o + 5] = apexY - 59 + group * 54 + (lane - 2) * 7;
        this.orbitBlade[o + 6] = lane % 2 ? -1 : 1;
      }
    }
    for (let i = 0; i < 3; i++) {
      const gleam = sprite(air, dotTexture(), true); gleam.tint = 0xffe8ae;
      gleam.position.set(this.ix + apexX * k, this.iy + (apexY - 55 + 52 * i) * k);
      gleam.scale.set((orbit ? .46 : .78) * k, (orbit ? .72 : 1.12) * k);
      gleam.label = 'tram-ma-weld-' + i;
      this.mergeLights.push(gleam);
    }
    this.solo.push(this.sigil, this.aura, this.mark, this.column, this.ring);
    const release = impact + c.hitStopMs, end = c.durationMs;
    for (let i = 0; i < VK_EMBERS; i++) {
      const o = i * 8, a = hash(i + 200) * TAU, dist = (41 + 102 * hash(i + 300)) * k, delay = i * 8;
      this.ember[o] = this.ix + Math.cos(a) * 23 * k * hash(i + 400);
      this.ember[o + 1] = this.iy + Math.sin(a) * 23 * k * g * hash(i + 400);
      this.ember[o + 2] = Math.cos(a) * dist; this.ember[o + 3] = Math.sin(a) * dist * g;
      this.ember[o + 4] = delay; this.ember[o + 5] = Math.min(900 + 550 * hash(i + 600), end - release - delay - 1);
      this.ember[o + 6] = (.18 + .11 * hash(i + 700)) * k; this.ember[o + 7] = (13 + 43 * hash(i + 500)) * k;
      const tex = this.sheet[8 + (i & 1)];
      const ember = sprite(above, tex, false, tex.defaultAnchor?.x, tex.defaultAnchor?.y);
      ember.label = 'tram-ma-ground-ember'; this.embers.push(ember);
    }
    const tl = this.timeline;
    tl[0] = 0; tl[1] = VK_TELEGRAPH_MS; tl[2] = impact; tl[3] = release; tl[4] = release + VK_HIT_MS; tl[5] = end;
    {
      const list: PIXI.Sprite[] = [...this.fissures], at = this.impactAt;
      for (let i = 0; i < 2; i++) { const s = this.pulses[i]; at[i] = s ? list.length : -1; if (s) list.push(s); }
      at[2] = list.length; list.push(...this.mergeLights);
      at[3] = this.tipContact ? list.length : -1; if (this.tipContact) list.push(this.tipContact);
      this.impact = new SpriteTable({ adopt: list });
    }
    if (!polish) {
      // hideAlpha 0: alpha <= 0 hides (alpha 0, transform left as is), as the old flushSwords did for alpha -1.
      this.swords = new SpriteTable({ adopt: this.blades, hideAlpha: 0 });
      this.sword = this.swords.rows;
      for (let i = 0; i < VK_BLADES; i++) { const o = i * SPRITE_STRIDE; this.sword[o + COL_SCALE_X] = this.sword[o + COL_SCALE_Y] = BLADE_SCALE * k; }
    }
    {
      const list: PIXI.Sprite[] = [], at = this.fxAt;
      for (let i = 0; i < SOLO; i++) { const s = this.solo[i]; this.soloRow[i] = s ? list.length : -1; if (s) list.push(s); }
      at[0] = list.length; if (!polish) list.push(...this.motes);
      at[1] = list.length; list.push(...this.coils);
      at[2] = list.length; list.push(...this.smoke);
      at[3] = list.length; list.push(...this.embers);
      this.fx = new SpriteTable({ adopt: list });
      this.fxT = this.fx.rows;
      this.meshFields = this.trails.length > 0 && this.trails.every(tr => hasPixiFields(tr.mesh));
    }
    if (polish) {
      const list = this.polishSprites, at = this.polishAt;
      at[0] = list.length; for (let i = 0; i < VK_BLADES; i++) list.push(this.blades[i], this.orbitRear[i]);
      at[1] = list.length; for (let i = 0; i < CHARGE_SWEEP + CHARGE_TRANSFERS; i++) list.push(this.motes[i]);
      at[2] = list.length; list.push(...this.wavePockets);
      at[3] = list.length; list.push(...this.stormArcs);
      at[4] = list.length; if (this.mistVeil) list.push(this.mistVeil);
      at[5] = list.length; list.push(...this.apexMist);
      this.polish = new SpriteTable({ adopt: list });
      this.polishT = this.polish.rows;
    }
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
    for (let i = 0; i < VK_BLADES; i++) { this.trails[i].reset(); this.blades[i].alpha = 0; if (this.orbitRear[i]) this.orbitRear[i].alpha = 0; }
    this.swords?.hideAll();
    for (let i = 0; i < this.motes.length; i++) this.motes[i].alpha = 0;
    for (let i = 0; i < VK_EMBERS; i++) this.embers[i].alpha = 0;
    for (let i = 0; i < VK_SMOKE; i++) this.smoke[i].alpha = 0;
    for (let i = 0; i < this.fissures.length; i++) this.fissures[i].alpha = 0;
    for (let i = 0; i < this.wavePockets.length; i++) this.wavePockets[i].alpha = 0;
    for (let i = 0; i < 2; i++) if (this.pulses[i]) this.pulses[i].alpha = 0;
    for (let i = 0; i < 3; i++) this.mergeLights[i].alpha = 0;
    for (let i = 0; i < this.coils.length; i++) this.coils[i].alpha = 0;
    this.coilPoseNow[0] = -1;
    for (let i = 0; i < this.apexMist.length; i++) this.apexMist[i].alpha = 0;
    if (this.mistVeil) this.mistVeil.alpha = 0;
    if (this.tipContact) this.tipContact.alpha = 0;
    for (let i = 0; i < this.stormArcs.length; i++) this.stormArcs[i].alpha = 0;
    for (let i = 0; i < SOLO; i++) { const s = this.solo[i]; if (s) s.alpha = 0; }
    this.polish?.hideAll();
    this.fx.hideAll();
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
    if (this.orbitRear.length) {
      // smoothUnit and tramMaCasterLift written out (tram-ma-cadence.ts): a call that V8 compiled before it was hot is
      // not inlined, and a double it returns or takes is then boxed on every frame.
      const t = this.t[0], weld = this.orbitWeld;
      let w0 = (t - weld[0] + 110) / 140; w0 = w0 < 0 ? 0 : w0 > 1 ? 1 : w0; w0 = w0 * w0 * (3 - 2 * w0);
      let w1 = (t - weld[1] + 110) / 140; w1 = w1 < 0 ? 0 : w1 > 1 ? 1 : w1; w1 = w1 * w1 * (3 - 2 * w1);
      let w2 = (t - weld[2] + 110) / 140; w2 = w2 < 0 ? 0 : w2 > 1 ? 1 : w2; w2 = w2 * w2 * (3 - 2 * w2);
      this.climax.airborneWeaponAlpha = .19 + .23 * w0 + .26 * w1 + .32 * w2;
      let up = (t - 240) / 780; up = up < 0 ? 0 : up > 1 ? 1 : up; up = up * up * (3 - 2 * up);
      let down = (t - 2210) / 1290; down = down < 0 ? 0 : down > 1 ? 1 : down; down = down * down * (3 - 2 * down);
      this.casterLift[0] = 39 * up * (1 - down);
    }
    const alive = this.climax.advance();
    if (this.dead) return false; // an event handler destroyed the cast
    for (let i = 0; i < this.passes.length; i++) this.passes[i]();
    return alive;
  }
  private emitBeat(): void {
    const v = this.event; v.type = 'beat'; v.beat = this.beat; v.target = -1; // x, y: the impact point, set once by the climax
    this.onEvent?.(v);
  }

  /** Beat 1: Bagua sigil and aura under the caster, light column, 36 qi motes spiralling in; target mark through beat 2. */
  private drawSigils(): void {
    const p = this.t[0], impact = this.timeline[2], live = p < impact ? 1 : 0;
    const grow = Math.min(1, p / 450), gm = grow - 1, back = 0.3 * (1 + 2.2 * gm * gm * gm + 1.2 * gm * gm);
    const fade = p < VK_TELEGRAPH_MS ? 1 : Math.max(0, 1 - (p - VK_TELEGRAPH_MS) / 1000);
    // Hand the focal point to the lifted blades, then retain the original tail.
    let h0 = (p - 1130) / 290; h0 = h0 < 0 ? 0 : h0 > 1 ? 1 : h0; h0 = h0 * h0 * (3 - 2 * h0);
    let h1 = (p - 1700) / 430; h1 = h1 < 0 ? 0 : h1 > 1 ? 1 : h1; h1 = h1 * h1 * (3 - 2 * h1);
    const handoff = this.column ? 1 : 1 - .29 * h0 * (1 - h1);
    // Solo rows written in place (scale x, scale y, rotation, alpha): no double crosses a call.
    const v = this.fxT, row = this.soloRow;
    let o = row[SIGIL] * SPRITE_STRIDE;
    v[o + COL_SCALE_X] = back; v[o + COL_SCALE_Y] = back; v[o + COL_ROTATION] = p * 0.0006; v[o + COL_ALPHA] = live * fade * grow * handoff;
    const pulse = 0.38 + 0.02 * Math.sin(p * 0.006);
    o = row[AURA] * SPRITE_STRIDE;
    v[o + COL_SCALE_X] = pulse; v[o + COL_SCALE_Y] = pulse; v[o + COL_ROTATION] = -p * 0.0009;
    v[o + COL_ALPHA] = live * fade * (0.45 + 0.15 * Math.sin(p * 0.008)) * grow * handoff;
    const m = Math.min(1, Math.max(0, (p - VK_TELEGRAPH_MS) / 500)), ms = 0.2 + 0.03 * m;
    o = row[MARK] * SPRITE_STRIDE;
    v[o + COL_SCALE_X] = ms; v[o + COL_SCALE_Y] = ms; v[o + COL_ROTATION] = p * 0.0025; v[o + COL_ALPHA] = live * 0.8 * m * m;
    if (row[COLUMN] >= 0) {
      const rise = Math.min(1, Math.max(0, (p - 300) / 700)), colFade = p < VK_TELEGRAPH_MS ? 1 : Math.max(0, 1 - (p - VK_TELEGRAPH_MS) / 600);
      o = row[COLUMN] * SPRITE_STRIDE;
      v[o + COL_SCALE_X] = 1.1 * this.k * (1 + 0.08 * Math.sin(p * 0.02)); v[o + COL_SCALE_Y] = 2.6 * this.k * (rise * (2 - rise));
      v[o + COL_ROTATION] = 0; v[o + COL_ALPHA] = 0.9 * rise * colFade;
    }
  }
  /** One low sweep at the rim, then eight short curved paths to the orbit.
   * No sprite extends up the caster's centre line. All qi draws behind actors. */
  private drawOrbitCharge(): void {
    const t = this.t[0], k = this.k, v = this.polishT, base = this.polishAt[1];
    const rim = this.sigil.texture.width * .15;
    const sweep = (t - 420) / 510;
    for (let i = 0; i < CHARGE_SWEEP; i++) {
      const o = (base + i) * 6, u = sweep - i * .038;
      if (u <= 0 || u >= 1) { v[o + 5] = 0; continue; }
      const a = this.dirRad - .8 + TAU * u;
      v[o] = this.cx + Math.cos(a) * rim * k; v[o + 1] = this.cy + Math.sin(a) * rim * k * this.groundY - 1.5 * k; v[o + 2] = NaN;
      v[o + 3] = (.34 - i * .05) * k; v[o + 4] = (.16 - i * .022) * k;
      v[o + 5] = (.78 - i * .14) * Math.sin(Math.PI * u);
    }
    let open = (t - ORBIT_OPEN_MS) / (ORBIT_READY_MS - ORBIT_OPEN_MS); open = open < 0 ? 0 : open > 1 ? 1 : open; open = open * open * (3 - 2 * open);
    const lift = this.casterLift[0];
    for (let i = 0; i < CHARGE_TRANSFERS; i++) {
      const w = (base + CHARGE_SWEEP + i) * 6, o = i * 14;
      const start = Math.max(690, this.orbitBlade[o + 1] + 20);
      const end = Math.min(CHARGE_HANDOFF, start + 308 + i % 3 * 39);
      const u = (t - start) / (end - start);
      if (u <= 0 || u >= 1) { v[w + 5] = 0; continue; }
      const e = u * u * (3 - 2 * u); // smoothUnit(u), u already within (0, 1)
      const a = this.orbitBlade[o] + (t - ORBIT_OPEN_MS) * ORBIT_RATE - (1 - e) * .78;
      const r = rim + (68 + 32 * open - rim) * e;
      const y = Math.sin(a) * r * this.groundY - (54 + 11 * open - 4 * Math.sin(a * 2) + .64 * lift) * e;
      v[w] = this.cx + Math.cos(a) * r * k; v[w + 1] = this.cy + y * k; v[w + 2] = NaN;
      const size = (.15 + .075 * Math.sin(Math.PI * u)) * k;
      v[w + 3] = v[w + 4] = size;
      v[w + 5] = .76 * Math.sin(Math.PI * u);
    }
  }

  private drawMotes(): void {
    if (this.orbitRear.length) { this.drawOrbitCharge(); return; }
    /* zero-gc:begin VanKiemTramMa.drawMotes */
    const p = this.t[0], k = this.k, v = this.fxT, base = this.fxAt[0];
    for (let i = 0; i < VK_MOTES; i++) {
      const o = i * 4, w = (base + i) * SPRITE_STRIDE, u = (p - this.mote[o + 1]) / MOTE_LIFE;
      if (u < 0 || u >= 1) { v[w + COL_ALPHA] = 0; continue; }
      const e = u * u, r = this.mote[o + 2] * (1 - e), a = this.mote[o] + 2.4 * u;
      v[w + COL_X] = this.cx + Math.cos(a) * r; v[w + COL_Y] = this.cy + Math.sin(a) * r * VK_GROUND_Y - (15 + 75 * e) * k;
      const sc = (0.22 + 0.12 * this.mote[o + 3]) * k * (1 - 0.4 * e);
      v[w + COL_SCALE_X] = sc; v[w + COL_SCALE_Y] = sc; v[w + COL_ALPHA] = Math.sin(Math.PI * u);
    }
    /* zero-gc:end */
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

  /** Screen-upright blades circle the caster in the projected ground plane, then lift
   * into separate sockets. Fixed front/back slots avoid changing the scene graph per frame.
   * Depth switches at the sides of the ellipse, outside the actor silhouette. */
  private drawOrbitSwords(): void {
    const t = this.t[0], k = this.k, data = this.orbitBlade, v = this.polishT, base = this.polishAt[0];
    let open = (t - ORBIT_OPEN_MS) / (ORBIT_READY_MS - ORBIT_OPEN_MS); open = open < 0 ? 0 : open > 1 ? 1 : open; open = open * open * (3 - 2 * open);
    const radius = 68 + 32 * open, liftOffset = .64 * this.casterLift[0];
    for (let i = 0; i < VK_BLADES; i++) {
      const j = i * 7, front = (base + i * 2) * 6, back = front + 6;
      const reveal = data[j + 1], lift = data[j + 2], weld = data[j + 3];
      if (t <= reveal || t >= weld) { v[front + 5] = v[back + 5] = 0; continue; }
      const u = Math.max(0, (t - lift) / (weld - lift));
      let e = u; e = e < 0 ? 0 : e > 1 ? 1 : e; e = e * e * (3 - 2 * e);
      const a = data[j] + (t - ORBIT_OPEN_MS) * ORBIT_RATE * (1 - .28 * e);
      const depth = Math.sin(a);
      const x0 = this.cx + k * radius * Math.cos(a);
      const y0 = this.cy + k * (radius * this.groundY * depth - 72 - 11 * open + 4 * Math.sin(a * 2) - liftOffset);
      const lane = data[j + 6];
      const curve = Math.sin(Math.PI * e);
      // A broad lift, not a ballistic line. The final approach decelerates onto the authored spine.
      const x = x0 + (this.ix + data[j + 4] * k - x0) * e + lane * k * 36 * curve;
      const y = y0 + (this.iy + data[j + 5] * k - y0) * e - k * (70 + i % 3 * 9) * curve;
      let align = (u - .64) / .34; align = align < 0 ? 0 : align > 1 ? 1 : align; align = align * align * (3 - 2 * align);
      const rot = BLADE_UPRIGHT + .08 * Math.cos(a) * (1 - align) + lane * Math.PI * align;
      let dissolve = (weld - t) / 112; dissolve = dissolve < 0 ? 0 : dissolve > 1 ? 1 : dissolve; dissolve = dissolve * dissolve * (3 - 2 * dissolve);
      let fadeIn = (t - reveal) / 220; fadeIn = fadeIn < 0 ? 0 : fadeIn > 1 ? 1 : fadeIn; fadeIn = fadeIn * fadeIn * (3 - 2 * fadeIn);
      const alpha = fadeIn * dissolve;
      const scale = k * (.104 + .016 * e) * (.60 + .40 * dissolve);
      // The only crossing from rear to front during lift is above the actor's head.
      const behind = depth < 0 && (u === 0 || y > this.cy - (166 + liftOffset) * k);
      const o = behind ? back : front;
      v[(behind ? front : back) + 5] = 0;
      v[o] = x; v[o + 1] = y; v[o + 2] = rot; v[o + 3] = v[o + 4] = scale;
      v[o + 5] = alpha * (1 + .19 * Math.min(0, depth) * (1 - e));
    }
  }

  /** Beat 2: swords launch, orbit and fuse at different heights along the colossal blade.
   * Computes every blade and pushes the trails; `flushSwords` and `fadeTrails` write the Pixi sprites and meshes. */
  private drawSwords(): void {
    if (this.orbitRear.length) { this.drawOrbitSwords(); return; }
    /* zero-gc:begin VanKiemTramMa.drawSwords */
    const p = this.t[0], half = 210 * BLADE_SCALE * this.k, d = this.sword;
    for (let i = 0; i < VK_BLADES; i++) {
      const o = i * SPRITE_STRIDE, tr = this.trails[i], launch = this.blade[i * 5 + 1], left = this.blade[i * 5 + 2] + MERGE_MS - p;
      this.trailAlpha[i] = -1;
      if (p < launch || left <= 0) { d[o + COL_ALPHA] = -1; if (tr.length) tr.reset(); continue; }
      this.bladeAt(i, 0); this.bladeAt(i, 2);
      let dx = this.p[0] - this.p[2], dy = this.p[1] - this.p[3];
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 1e-6) { dx /= len; dy /= len; } else { dx = 0; dy = 1; }
      const r = this.bladeRot, ro = i * 2, aim = Math.atan2(dy, dx) + Math.PI / 4; // the studio blade is drawn tip up-right
      const dt = p - r[ro + 1];
      if (d[o + COL_ALPHA] <= 0 || dt <= 0 || dt > 100) r[ro] = aim; // the alpha drawn last frame, -1 for an unplaced blade
      else {
        const turn = aim - r[ro] - TAU * Math.round((aim - r[ro]) / TAU);
        r[ro] += turn * (1 - Math.exp(-dt / TURN_MS));
      }
      r[ro + 1] = p;
      const alpha = Math.min(1, (p - launch) / 120, left / 92);
      d[o + COL_X] = this.p[0]; d[o + COL_Y] = this.p[1]; d[o + COL_ROTATION] = r[ro]; d[o + COL_ALPHA] = alpha > 0.004 ? alpha : 0;
      if (d[o + COL_ALPHA] === 0) { if (tr.length) tr.reset(); continue; }
      tr.now[0] = p;
      const head = tr.head;
      head[0] = this.p[0] - dx * half; head[1] = this.p[1] - dy * half;
      tr.pushHead();
      this.trailAlpha[i] = VK_TRAIL_ALPHA * (.60 + .40 * Math.min(1, left / 360));
    }
    /* zero-gc:end */
  }
  /** Blade sprites from `sword` through `swords` (alpha <= 0: hidden, transform kept). Scale is set once at creation. */
  private flushSwords(): void {
    if (this.orbitRear.length) return;
    this.swords!.flush();
  }
  /** Trail mesh alpha from `trailAlpha` (-1: trail not drawn this frame, alpha unchanged). */
  private fadeTrails(): void {
    if (this.orbitRear.length) return;
    /* zero-gc:begin VanKiemTramMa.fadeTrails */
    // Pixi 8 `set alpha` written out (Container.mjs, UPDATE_COLOR = 1), as SpriteTable.flush: no setter call takes a double.
    const direct = this.meshFields;
    for (let i = 0; i < VK_BLADES; i++) {
      const a = this.trailAlpha[i]; if (a < 0) continue;
      const m = this.trails[i].mesh as any;
      if (!direct) { m.alpha = a; continue; } // zero-gc-ok: Pixi 7 fallback
      if (m.localAlpha !== a) { m.localAlpha = a; m._updateFlags |= 1; m._onUpdate(); }
    }
    /* zero-gc:end */
  }

  /** A single, elliptical pressure front. The old crater remains beneath local fissures and dust. */
  private drawImpact(): void {
    /* zero-gc:begin VanKiemTramMa.drawImpact */
    const q = this.t[1], k = this.k, end = this.timeline[5], v = this.impact.rows, at = this.impactAt;
    const w = Math.min(1, Math.max(0, q / VK_WAVE_MS)), s = 1 - w;
    const radius = VK_WAVE_ORIGIN + (VK_WAVE_RADIUS - VK_WAVE_ORIGIN) * (1 - s * s * s);
    const sc = radius / this.waveTextureRadius, solo = this.fxT, ro = this.soloRow[RING] * SPRITE_STRIDE;
    // The ring's solo row, written in place: no double crosses a call.
    solo[ro + COL_SCALE_X] = sc; solo[ro + COL_SCALE_Y] = sc; solo[ro + COL_ROTATION] = 0;
    solo[ro + COL_ALPHA] = !this.wavePockets.length && q >= 0 ? .96 * s * Math.sqrt(s) : 0;
    if (this.wavePockets.length) this.drawPressureFront();
    const tail = Math.min(1, Math.max(0, (end - (q + this.timeline[3])) / 340));
    for (let i = 0; i < this.fissures.length; i++) {
      const o = i * SPRITE_STRIDE, a = q - (15 + 19 * i);
      if (a <= 0) { v[o + COL_ALPHA] = 0; continue; }
      const u = Math.min(1, a / 165);
      const e = 1 - (1 - u) * (1 - u) * (1 - u);
      v[o + COL_SCALE_X] = e * this.fissureWidth[i]; v[o + COL_SCALE_Y] = .80;
      v[o + COL_ALPHA] = Math.min(1, u * 5) * (.31 + .43 * Math.exp(-a / 640)) * tail;
    }
    for (let i = 0; i < 2; i++) {
      if (at[i] < 0) continue;
      const a = (q - this.waveCue[i]) / 115;
      v[at[i] * SPRITE_STRIDE + COL_ALPHA] = a >= 0 && a < 1 ? .70 * (1 - a) * (1 - a) : 0;
    }
    // Three staggered weld glints travel from hilt to tip while the small swords join.
    for (let i = 0; i < 3; i++) {
      const orbit = this.orbitRear.length > 0;
      const local = this.t[0] - (orbit ? this.orbitWeld[i] - 38 : this.blade[2] + MERGE_MS - 62 + i * 102);
      const length = orbit ? 76 : 140;
      v[(at[2] + i) * SPRITE_STRIDE + COL_ALPHA] = local >= 0 && local < length ? (orbit ? .58 : .70) * Math.sin(Math.PI * local / length) : 0;
    }
    if (at[3] >= 0) {
      // Use real cast time: this short contact light decays during the frozen pose.
      const u = (this.climax.now[0] - this.timeline[2]) / 74;
      v[at[3] * SPRITE_STRIDE + COL_ALPHA] = u >= 0 && u < 1 ? .95 * (1 - u * u) : 0;
    }
    const a = q >= 0 && q < 320 ? 5 * k * (1 - q / 320) * (1 - q / 320) : 0;
    this.shake[0] = a * Math.sin(q * 0.11); this.shake[1] = a * 0.6 * Math.cos(q * 0.137);
    /* zero-gc:end */
  }

  private drawPressureFront(): void {
    const q = this.t[1], phase = Math.min(1, Math.max(0, q / VK_WAVE_MS)), v = 1 - phase;
    const radius = VK_WAVE_ORIGIN + (VK_WAVE_RADIUS - VK_WAVE_ORIGIN) * (1 - v * v * v);
    // smoothUnit(q / 43) written out: a non-inlined smoothUnit returns a boxed double (measured in the gate, polish path).
    const su = Math.min(1, Math.max(0, q / 43)), envelope = q <= 0 ? 0 : su * su * (3 - 2 * su) * v * Math.sqrt(v);
    const table = this.wavePocketPose, w = this.polishT, base = this.polishAt[2];
    for (let i = 0; i < this.wavePockets.length; i++) {
      const o = (base + i) * 6, j = i * 4;
      if (envelope <= .005) { w[o + 5] = 0; continue; }
      w[o] = radius * table[j]; w[o + 1] = radius * table[j + 1]; w[o + 2] = NaN;
      // Tangential coverage follows arc length. Radial band stays low and narrow.
      w[o + 3] = (.14 + radius / 410) * table[j + 2]; w[o + 4] = (.61 + .19 * phase + (i % 4 === 2 ? .22 : 0)) * table[j + 3];
      w[o + 5] = Math.min(1, envelope * (1.02 + .49 * table[j + 3]));
    }
  }

  /** Sheet 4: use the exact authored blade row for the 3D front/rear coil.
   * Smoke centres travel on the projected ground plane; their billboards stay under the actors.
   */
  private drawSheetFour(): void {
    /* zero-gc:begin VanKiemTramMa.drawSheetFour */
    const h = this.heading, frame = this.climax.frame, t = this.t[0], k = this.k, v = this.fxT, coil = this.fxAt[1];
    // Coil rows: rear poses 0-3, front poses 4-7. Hide all eight, then draw at most one rear/front pair.
    for (let i = 0; i < 8; i++) v[(coil + i) * SPRITE_STRIDE + COL_ALPHA] = 0;
    this.coilPoseNow[0] = -1;
    if (this.stormArcs.length) this.drawStormArcs();
    let travel = 0;
    if (frame >= this.firstWeaponFrame && frame <= h.impactFrame) {
      for (let r = h.offsets[frame - 1], end = h.offsets[frame]; r < end; r++) {
        if (h.layer[r] !== 0) continue;
        const since = Math.max(0, t - (this.firstWeaponFrame - 1) * h.frameMs);
        const pose = Math.floor(since / 50) & 3;
        const a = Math.min(1, since / 140) * (0.67 + 0.22 * Math.sin(since * 0.031));
        const x = this.ix + h.x[r] * k, y = this.iy + h.y[r] * k;
        const body = this.climax.airborneWeaponAlpha;
        let rise = (body - .39) / .31; rise = rise < 0 ? 0 : rise > 1 ? 1 : rise; rise = rise * rise * (3 - 2 * rise);
        const charge = this.stormArcs.length ? rise : .46 + .54 * body;
        travel = (y - this.apex[1]) / k;
        if (this.mistVeil && frame >= h.descentFrame && frame < h.impactFrame) {
          // The artwork is sampled at 30 Hz, but the opening matte is continuous
          // across frames. Interpolate the authored displacement only for the cloud.
          const f = t / h.frameMs - (frame - 1);
          for (let next = h.offsets[frame], end = h.offsets[frame + 1]; next < end; next++) {
            if (h.layer[next] !== 0) continue;
            travel += (h.y[next] - h.y[r]) * Math.min(1, Math.max(0, f));
            break;
          }
        }
        const back = (coil + pose) * SPRITE_STRIDE, front = (coil + pose + 4) * SPRITE_STRIDE;
        v[back + COL_X] = x; v[back + COL_Y] = y; v[back + COL_ALPHA] = 0.72 * a * charge;
        v[front + COL_X] = x; v[front + COL_Y] = y; v[front + COL_ALPHA] = a * charge;
        this.coilPoseNow[0] = pose;
        break;
      }
    }
    this.mistTravel[0] = travel;
    /* zero-gc:end */
    if (this.apexMist.length) this.drawApexMist();
    this.drawSmoke();
  }

  /** Ground smoke after the release; per-puff constants come from `smokePose`. */
  private drawSmoke(): void {
    /* zero-gc:begin VanKiemTramMa.drawSmoke */
    const q = this.t[1], k = this.k, pose = this.smokePose, v = this.fxT, base = this.fxAt[2];
    for (let i = 0; i < VK_SMOKE; i++) {
      const w = (base + i) * SPRITE_STRIDE, u = (q - (34 + i * 31)) / (590 + i % 3 * 69), o = i * 4;
      if (u <= 0 || u >= 1) { v[w + COL_ALPHA] = 0; continue; }
      const r = (33 + pose[o + 2] * u * (2 - u)) * k;
      v[w + COL_X] = this.ix + pose[o] * r; v[w + COL_Y] = this.iy + pose[o + 1] * r * this.groundY - (2 + 8 * u) * k;
      const scale = (.13 + .19 * u) * k;
      v[w + COL_SCALE_X] = scale; v[w + COL_SCALE_Y] = scale * (.35 + .12 * u);
      v[w + COL_ALPHA] = Math.min(1, u * 9) * (1 - u) * pose[o + 3];
    }
    /* zero-gc:end */
  }

  /** Pulses come from both cloud lips and converge successively on the hilt,
   * spine and lower weld; they never form a free-floating coil. */
  private drawStormArcs(): void {
    const t = this.t[0], k = this.k, v = this.polishT, base = this.polishAt[3];
    for (let i = 0; i < this.stormArcs.length; i++) {
      const o = (base + i) * 6, group = i >> 1, right = (i & 1) !== 0;
      const begin = this.orbitWeld[group] - (group === 0 ? 330 : 193) + (right ? 43 : 0);
      const u = (t - begin) / (group === 0 ? 265 : 190);
      if (u <= 0 || u >= 1) { v[o + 5] = 0; continue; }
      let reach = u / .78; reach = reach < 0 ? 0 : reach > 1 ? 1 : reach; reach = reach * reach * (3 - 2 * reach);
      let out = (u - .80) / .20; out = out < 0 ? 0 : out > 1 ? 1 : out; out = out * out * (3 - 2 * out);
      let lead = u / .18; lead = lead < 0 ? 0 : lead > 1 ? 1 : lead; lead = lead * lead * (3 - 2 * lead);
      const fade = 1 - out;
      const x = right ? 103 - group * 13 : -137 + group * 17;
      const y = right ? -50 + group * 7 : -55 + group * 8;
      v[o] = this.apex[0] + x * k; v[o + 1] = this.apex[1] + y * k; v[o + 2] = this.arcPose[i * 2];
      v[o + 3] = this.arcPose[i * 2 + 1] * k * (.18 + .82 * reach); v[o + 4] = (.63 - group * .09) * k * (right ? -1 : 1);
      const pulse = .71 + .29 * Math.sin(47 * u + i * 2.3) ** 2;
      v[o + 5] = lead * fade * pulse * (group === 0 ? .90 : .75);
    }
  }

  /** Start the opening only after the real drawn sword pose crosses the lip.
   * Motion is in two pockets, not a non-uniform stretch of the whole bank. */
  private drawApexMist(): void {
    const t = this.t[0], k = this.k, travel = this.mistTravel[0], start = this.orbitWeld[0] - 515;
    const fromCross = t - this.mistBreakMs;
    let tear = (travel - 7) / 49; tear = tear < 0 ? 0 : tear > 1 ? 1 : tear; tear = tear * tear * (3 - 2 * tear);
    let glide = (t - start) / 1480; glide = glide < 0 ? 0 : glide > 1 ? 1 : glide; glide = glide * glide * (3 - 2 * glide);
    const drift = 14 * glide;
    const v = this.polishT, base = this.polishAt[5];
    if (this.mistVeil) {
      const o = this.polishAt[4] * 6;
      let mistIn = (t - start + 132) / 455; mistIn = mistIn < 0 ? 0 : mistIn > 1 ? 1 : mistIn; mistIn = mistIn * mistIn * (3 - 2 * mistIn);
      let mistOut = (fromCross - 85) / 439; mistOut = mistOut < 0 ? 0 : mistOut > 1 ? 1 : mistOut; mistOut = mistOut * mistOut * (3 - 2 * mistOut);
      v[o] = this.apex[0] + (-39 + drift + tear * 8) * k; v[o + 1] = this.apex[1] - 32 * k; v[o + 2] = NaN;
      v[o + 3] = (2.21 + .22 * tear) * k; v[o + 4] = (1.53 + .18 * tear) * k;
      v[o + 5] = .58 * mistIn * (1 - mistOut) ** 2;
    }
    for (let i = 0; i < this.apexMist.length; i++) {
      const o = (base + i) * 6;
      let swell = (t - start - i * 95) / (452 + 32 * i); swell = swell < 0 ? 0 : swell > 1 ? 1 : swell; swell = swell * swell * (3 - 2 * swell);
      // Main mass thins first. Torn fragments keep moving and fade separately.
      let dissolve = (fromCross - (i === 0 ? 5 : 65 + 24 * i)) / (335 + 34 * i); dissolve = dissolve < 0 ? 0 : dissolve > 1 ? 1 : dissolve; dissolve = dissolve * dissolve * (3 - 2 * dissolve);
      const alpha = swell * (1 - dissolve) ** 2;
      if (alpha <= .004) { v[o + 5] = 0; continue; }
      const x = i === 0 ? -94 - 9 * tear : i === 1 ? -46 - 44 * tear : 52 + 60 * tear;
      const y = i === 0 ? -32 : i === 1 ? -16 + 32 * tear : -29 + 26 * tear;
      v[o] = this.apex[0] + (x + drift) * k; v[o + 1] = this.apex[1] + y * k;
      v[o + 2] = i === 0 ? .06 : i === 1 ? .18 - .35 * tear : -.12 + .30 * tear;
      const puff = .87 + .13 * swell + .08 * dissolve;
      v[o + 3] = (i === 0 ? 1.21 : i === 1 ? .76 : .70) * k * puff; v[o + 4] = (i === 0 ? .99 : i === 1 ? .71 : .62) * k * puff;
      v[o + 5] = alpha * (i === 0 ? .92 : i === 1 ? .75 : .64);
    }
  }

  /** Beat 5: baked embers travel on ballistic arcs and fade into the crater. */
  private drawEmbers(): void {
    /* zero-gc:begin VanKiemTramMa.drawEmbers */
    const q = this.t[1], d = this.fxT, base = this.fxAt[3];
    for (let i = 0; i < VK_EMBERS; i++) {
      const o = i * 8, w = (base + i) * SPRITE_STRIDE, t = q - this.ember[o + 4], life = this.ember[o + 5], u = t / life;
      if (t < 0 || u >= 1) { d[w + COL_ALPHA] = 0; continue; }
      const v = Math.min(1, u * 1.85), slide = v * (2 - v), lift = 4 * v * (1 - v) * this.ember[o + 7];
      const x = this.ember[o] + this.ember[o + 2] * slide, y = this.ember[o + 1] + this.ember[o + 3] * slide - lift;
      const sc = this.ember[o + 6] * (1 - .50 * u), alpha = .77 * Math.min(1, 12 * u) * (1 - u) * (1 - u);
      d[w + COL_X] = x; d[w + COL_Y] = y; d[w + COL_SCALE_X] = sc; d[w + COL_SCALE_Y] = sc; d[w + COL_ALPHA] = alpha;
    }
    /* zero-gc:end */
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
