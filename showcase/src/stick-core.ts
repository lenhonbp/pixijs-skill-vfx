// The stick figure itself, with no renderer: a small 3D skeleton (joints in px around the feet) that is turned to any of the eight
// ground directions and projected with the packs' own isometric camera, so no art exists per direction. A pose is 19 numbers and an
// expression is 10; `solve()` turns them into joint positions on the stage plus the shapes of the face, and a renderer (Pixi sprites in
// stick.ts, Canvas2D in stick-canvas.ts) only draws what it finds there. Everything is a pure function of its inputs, never of earlier
// frames, so a cast's scrubber, pause, 0.5x speed and loop restart all show exactly the same figure at the same frame, and solving
// allocates nothing.

/** How the caster moves a skill: chosen from the effect's category (a dash effect lunges). */
export type Move = 'thrust' | 'slam' | 'open' | 'point' | 'lunge' | 'dao' | 'sword-domain';
const LUNGES = new Set(['kim-golden-edge', 'phong-whirlwind', 'phong-tailwind']);
export function moveFor(category: string, id: string): Move {
  if (LUNGES.has(id)) return 'lunge';
  return category === 'attack' || category === 'channel' ? 'thrust' : category === 'aoe' ? 'slam' : category === 'buff' ? 'open' : 'point';
}

/** How the caster feels about a skill, shown on its face: fierce attack, steady channel, roaring area blast, joyful buff, smug control, sneering curse. */
export type Mood = 'fierce' | 'focus' | 'roar' | 'joy' | 'smirk' | 'sneer';
const MOODS_BY_CATEGORY = new Map<string, Mood>([['attack', 'fierce'], ['channel', 'focus'], ['aoe', 'roar'], ['buff', 'joy'], ['control', 'smirk'], ['debuff', 'sneer']]);
const MOOD_OF_MOVE: Record<Move, Mood> = { thrust: 'fierce', slam: 'roar', open: 'joy', point: 'smirk', lunge: 'fierce', dao: 'fierce', 'sword-domain': 'focus' };
export function moodFor(category: string, id: string): Mood {
  return LUNGES.has(id) ? 'fierce' : MOODS_BY_CATEGORY.get(category) ?? 'smirk';
}

/** `mood` is optional: without one the face follows the move. */
export interface Timeline { move: Move; windup: number; release: number; mood?: Mood; dao?: { first: number; second: number } }

/**
 * The yaw (degrees) a unit faces: the aim, turned around only when an actor track says so. The runtime's `pose.facing` is already
 * mirrored for casts toward the left (-1 on a left cast, +1 on a right one), so it is compared with the side the cast already
 * faces rather than read as "turn around". A pose with no elapsed time (a finished playback reports a reset one) never turns it.
 */
export function facingOf(aimDeg: number, poseFacing: number | undefined, fromX: number, toX: number, elapsedMs: number): number {
  const side = toX < fromX ? -1 : 1;
  return aimDeg + (poseFacing !== undefined && elapsedMs > 0 && poseFacing !== side ? 180 : 0);
}

/**
 * The caster's timing, read from an effect's own cues: the cast starts at the `windup` cue and lands at the `release`
 * (or `buff` / `debuff`) cue, 250 ms after the windup when a pack names none. `hits` are the `hit` cue times, ascending.
 */
export function timelineOf(cues: readonly { type: string; id?: string; t: number }[], category: string, id: string): { timeline: Timeline; hits: Float32Array } {
  let windup = 0, release = -1;
  const landed: number[] = [];
  for (const cue of cues) {
    if (cue.type === 'sound' && cue.id === 'windup') windup = cue.t;
    else if (cue.type === 'sound' && (cue.id === 'release' || cue.id === 'buff' || cue.id === 'debuff') && release < 0) release = cue.t;
    else if (cue.type === 'hit') landed.push(cue.t);
  }
  return { timeline: { move: moveFor(category, id), mood: moodFor(category, id), windup, release: release >= 0 ? release : windup + 250 }, hits: Float32Array.from(landed.sort((a, z) => a - z)) };
}

// Body, in px at the inspector's scale (about 112 px from the soles to the top of the head).
const SPINE = 34, NECK = 10, SH = 11, HIP = 7, UPPER = 19, FORE = 19, THIGH = 26, SHIN = 26, FOOT = 9;

// A pose is 19 numbers, all in the figure's own frame (f forward, r to its right, h up) relative to the point between the feet:
// pelvis f r h | chest lean f r (the spine keeps its length) | head f | shoulder twist (rad) | hand R | hand L | foot R | foot L.
export const N = 19, PF = 0, PR = 1, PH = 2, LF = 3, LR = 4, HF = 5, TW = 6, HR = 7, HL = 10, FR = 13, FL = 16;
export const pose = (...v: number[]) => Float64Array.from(v);
export const IDLE = pose(0, 0, 49, 3, 0, 2, 0.15, 22, 9, 72, 18, -8, 72, -7, 11, 0, 8, -11, 0);
// Golden Edge V4 keeps both feet fixed. These poses match its previously approved showcase.
const DAO_READY = pose(0,0,49,3,0,2,.15,16,9,80,20,-8,76,-7,11,0,8,-11,0);
const DAO_RAISE = pose(-2,0,48,-3,0,-1,-.15,17,7,112,11,-6,108,-7,11,0,8,-11,0);
const DAO_FIRST = pose(5,0,46,7,0,2,.16,36,5,82,29,-5,79,-7,11,0,8,-11,0);
const DAO_FINISH = pose(7,0,42,13,0,4,.22,38,5,57,30,-5,53,-7,11,0,8,-11,0);
const DOMAIN_SEAL = pose(0,0,49,1,0,0,0,21,4,89,21,-4,89,-7,10,0,8,-10,0);
const DOMAIN_SEND = pose(3,0,48,4,0,4,-.25,30,7,109,12,-9,88,-7,10,0,8,-10,0);
const DOMAIN_PRESS = pose(3,0,47,6,0,0,-.18,33,5,77,20,-6,82,-7,10,0,8,-10,0);
const KEYS: Record<Move, { wind: Float64Array; rel: Float64Array }> = {
  'sword-domain': { wind: DOMAIN_SEAL, rel: DOMAIN_SEND },
  dao: { wind: DAO_RAISE, rel: DAO_FINISH },
  // right arm cocked back, left hand aiming; then a lunge with the right hand thrown forward
  thrust: {
    wind: pose(-5, 0, 46, -6, 0, -1, 0.6, -13, 13, 92, 24, -4, 88, -15, 13, 0, 12, -11, 0),
    rel: pose(9, 0, 44, 10, 0, 5, -0.45, 42, 3, 86, -8, -14, 76, -15, 13, 0, 22, -10, 0),
  },
  // both hands overhead, then slammed down in front with a crouch
  slam: {
    wind: pose(0, 0, 50, -4, 0, -1, 0, 5, 9, 124, 5, -9, 124, 0, 11, 0, 0, -11, 0),
    rel: pose(6, 0, 38, 17, 0, 8, 0, 46, 8, 30, 46, -8, 30, -6, 12, 0, 10, -12, 0),
  },
  // hands gathered at the chest, then arms thrown open
  open: {
    wind: pose(0, 0, 47, 2, 0, 1, 0, 14, 3, 84, 14, -3, 84, -3, 11, 0, 3, -11, 0),
    rel: pose(0, 0, 52, -3, 0, -2, 0, 6, 40, 108, 6, -40, 108, 0, 12, 0, 0, -12, 0),
  },
  // one arm drawn to the shoulder, then pointed at the target while the other stays low
  point: {
    wind: pose(-2, 0, 48, -3, 0, 0, 0.35, 6, 10, 96, 4, -12, 58, -9, 11, 0, 8, -11, 0),
    rel: pose(4, 0, 47, 8, 0, 3, -0.3, 42, 6, 88, 2, -13, 56, -9, 12, 0, 12, -11, 0),
  },
  // a low crouch with both arms back, then a long forward stride (dash skills)
  lunge: {
    wind: pose(-4, 0, 38, 10, 0, 4, 0.2, -18, 10, 56, -14, -10, 54, -14, 12, 0, 10, -12, 0),
    rel: pose(14, 0, 36, 18, 0, 6, 0, -30, 8, 54, -26, -9, 50, -24, 11, 0, 28, -11, 0),
  },
};

// An expression is 10 numbers, blended with the same clock as the body (ready face -> the mood's windup face -> its release face -> back):
// brow tilt (rad, + = inner ends down, angry) | brow raise R, L (+ up) | eye openness R, L (1 open, < 1 narrowed, > 1 wide) |
// happy eyes (0..1, closed arches) | smile (-1 frown .. 1 broad) | smirk (one corner pulled up) | mouth open | head pitch (rad, + = chin down).
export const NX = 10, XT = 0, XRR = 1, XRL = 2, XER = 3, XEL = 4, XHA = 5, XSM = 6, XSK = 7, XOP = 8, XPT = 9;
export const look = (...v: number[]) => Float64Array.from(v);
export const CALM = look(0, 0, 0, 1, 1, 0, 0.12, 0, 0, 0);
const LOOKS: Record<Mood, { wind: Float64Array; rel: Float64Array }> = {
  //           tilt  riseR riseL  eyeR eyeL happy smile smirk open pitch
  fierce: { wind: look(0.5, -0.5, -0.5, 0.72, 0.72, 0, -0.35, 0, 0, 0.14), rel: look(0.75, -0.7, -0.7, 0.45, 0.45, 0, -0.6, 0, 0.8, -0.12) }, // glare, then a shout
  focus: { wind: look(0.2, -0.2, -0.2, 0.8, 0.8, 0, 0, 0, 0, 0.1), rel: look(0.3, -0.3, -0.3, 0.68, 0.68, 0, -0.1, 0, 0.3, 0.05) },      // steady, a slow breath out
  roar: { wind: look(0.1, 0.9, 0.9, 1.22, 1.22, 0, -0.15, 0, 0.3, -0.3), rel: look(0.85, -0.5, -0.5, 0.3, 0.3, 0, -0.7, 0, 1, 0.3) },   // eyes up and wide, then squeezed shut around a roar
  joy: { wind: look(-0.1, 0.7, 0.7, 1.05, 1.05, 0, 0.5, 0, 0, -0.04), rel: look(-0.2, 1, 1, 1, 1, 1, 1, 0, 0.5, -0.2) },               // a bright face, then ^ ^ eyes and a laugh
  smirk: { wind: look(0.2, 0.9, -0.3, 0.8, 0.95, 0, 0.3, 0.5, 0, 0), rel: look(0.3, 1.2, -0.4, 0.62, 0.9, 0, 0.8, 1, 0.1, 0.1) },      // one brow up, a half grin
  sneer: { wind: look(0.45, -0.2, -0.2, 0.6, 0.75, 0, 0, 0.6, 0, 0.12), rel: look(0.6, -0.3, -0.3, 0.45, 0.7, 0, 0.5, 1, 0.12, 0.2) },   // looking down the nose
};
/** Faces for moments outside a cast (a greeting, a surprise, a proud smile). */
export const FACES = {
  calm: CALM,
  hello: look(-0.1, 0.9, 0.9, 1.1, 1.1, 0, 0.95, 0, 0.45, -0.1),
  wow: look(-0.15, 1.2, 1.2, 1.25, 1.25, 0, -0.05, 0, 0.55, -0.12),
  proud: look(-0.05, 0.6, 0.6, 0.95, 0.95, 0, 0.85, 0, 0.12, -0.1),
  laugh: look(-0.2, 1, 1, 1, 1, 1, 1, 0, 0.5, -0.2),
};

const STRIKE = 90, RECOVER = 430, LINGER = 180; // ms to reach the release pose, to settle back to the ready stance, and the face's hold at the release
const REACHES = new Set<Move>(['thrust', 'point']); // moves whose right hand follows the pack's hand_r anchor at the release

/** out = a + (b - a) * u, element by element (a pose or an expression). */
export const blend = (out: Float64Array, a: Float64Array, b: Float64Array, u: number) => { for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * u; };
export const ease = (x: number) => x * x * (3 - 2 * x), easeOut = (x: number) => 1 - (1 - x) * (1 - x), clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

// ── Everyday motion (not a cast): standing, walking, waving. All are functions of a distance or a time.
/** Standing at ease: weight even, hands hanging. */
export const RELAXED = pose(0, 0, 50, 3, 0, 1, 0, 3, 12, 45, 3, -12, 45, 0, 9, 0, 0, -9, 0);
/** Travel per full walking cycle (two steps), in px. */
export const STRIDE = 56;
const TAU = Math.PI * 2;
// One foot's path over a cycle `u` (radians): half of it on the ground, moving back at the speed the body goes forward (so it never slides), half swinging forward.
function footPath(p: Float64Array, at: number, u: number, reach: number, lift: number) {
  const w = u - TAU * Math.floor(u / TAU);
  if (w < Math.PI) { const s = w / Math.PI; p[at] = -reach + 2 * reach * ease(s); p[at + 2] = lift * Math.sin(w); }
  else { p[at] = reach - 2 * reach * ((w - Math.PI) / Math.PI); p[at + 2] = 0; }
}
/**
 * Writes a walking pose into `p`: `dist` is how far the figure has travelled (px along its heading), so the same distance is always the same
 * step; `k` (0..1) fades the stride in from standing still. The arms swing against the legs and the shoulders against the hips.
 */
export function walk(p: Float64Array, dist: number, k: number) {
  p.set(RELAXED);
  if (k <= 0) return;
  const a = dist / STRIDE * TAU, s = Math.sin(a);
  footPath(p, FR, a, 14 * k, 11 * k); footPath(p, FL, a + Math.PI, 14 * k, 11 * k);
  p[PH] -= 0.8 * k * (1 - Math.cos(2 * a)); p[LF] += 3 * k; // the hips dip as the legs spread (never rise above standing height: the legs could not reach the ground) p[TW] = 0.18 * k * s;
  p[HR] -= 11 * k * s; p[HL] += 11 * k * s;
}
/** Raises the right hand and waves it (`ms` is the time since the wave began; `k` 0..1 how raised the arm is). */
export function wave(p: Float64Array, ms: number, k: number) {
  const s = Math.sin(ms * 0.0125);
  p[HR] += (9 - p[HR]) * k; p[HR + 1] += (17 + 8 * s - p[HR + 1]) * k; p[HR + 2] += (108 + 2 * Math.cos(ms * 0.0125) - p[HR + 2]) * k;
  p[TW] += 0.1 * k * s;
}

// Joint indices.
const PELVIS = 0, CHEST = 1, HEAD = 2, SHR = 3, SHL = 4, ELR = 5, ELL = 6, HDR = 7, HDL = 8, HPR = 9, HPL = 10, KNR = 11, KNL = 12, ANR = 13, ANL = 14, TOR = 15, TOL = 16;
// Face joints: each eye is the two ends of its width, each brow its inner and outer end, the mouth its two corners and middle plus two ends of its opening, and the
// ponytail: KNOT (where it is tied, at the top back of the head) and four more joints along it.
const E1R = 17, E2R = 18, E1L = 19, E2L = 20, B1R = 21, B2R = 22, B1L = 23, B2L = 24, MCR = 25, MCC = 26, MCL = 27, MO1 = 28, MO2 = 29, KNOT = 30, TL1 = 31, TL2 = 32, TL3 = 33, TL4 = 34, NJ = 35;
export { PELVIS, CHEST, HEAD, SHR, SHL, ELR, ELL, HDR, HDL, HPR, HPL, KNR, KNL, ANR, ANL, TOR, TOL, KNOT, B1R, B2R, B1L, B2L, MCR, MCC, MCL };
export type Limb = 'armR' | 'armL' | 'legR' | 'legL' | 'trunk';
// bones: from joint, to joint, thickness (px), the limb it belongs to
export const BONES: readonly (readonly [number, number, number, Limb])[] = [
  [PELVIS, CHEST, 6, 'trunk'], [CHEST, HEAD, 3.5, 'trunk'], [SHL, SHR, 4.5, 'trunk'], [HPL, HPR, 4.5, 'trunk'],
  [SHR, ELR, 5, 'armR'], [ELR, HDR, 4.5, 'armR'], [SHL, ELL, 5, 'armL'], [ELL, HDL, 4.5, 'armL'],
  [HPR, KNR, 5.5, 'legR'], [KNR, ANR, 5, 'legR'], [ANR, TOR, 4, 'legR'], [HPL, KNL, 5.5, 'legL'], [KNL, ANL, 5, 'legL'], [ANL, TOL, 4, 'legL'],
];
// round caps: joint, diameter (px), limb
export const CAPS: readonly (readonly [number, number, Limb])[] = [
  [PELVIS, 6, 'trunk'], [CHEST, 6, 'trunk'], [SHR, 5, 'armR'], [SHL, 5, 'armL'], [HPR, 5.5, 'legR'], [HPL, 5.5, 'legL'],
  [ELR, 5, 'armR'], [ELL, 5, 'armL'], [HDR, 7, 'armR'], [HDL, 7, 'armL'],
  [KNR, 5.5, 'legR'], [KNL, 5.5, 'legL'], [ANR, 5, 'legR'], [ANL, 5, 'legL'], [TOR, 4, 'legR'], [TOL, 4, 'legL'],
];
/** Limbs on the far side of the body, beside it, and on the camera's side. */
export const BACK = 0, MID = 1, FRONT = 2;
export const PALETTE = { far: 0x46505b, trunk: 0x6b7580, near: 0x9aa4ae, hands: 0xc0c8d0, headFill: 0xaeb7c0, headRim: 0x161b22, ink: 0x161b22, hair: 0x5d6874, tie: 0xd6b477 };
export const HEAD_R = 9.75, EYE_STROKE = 1.2, MOUTH_STROKE = 1.15;
const FACE_R = 9.2;
const EYE_Y = 1.4, BROW_Y = 4.9, MOUTH_Y = -3.6; // heights of the features on the head sphere, from its centre

/** What the face looks like at the last solve; the joints it refers to are in `JX` / `JY`. */
export interface FaceView {
  eyeR: boolean; eyeL: boolean; browR: boolean; browL: boolean; mouth: boolean; open: boolean;
  /** Smiling closed eyes (arches) instead of open ones. */
  happy: boolean;
  /**
   * The round features, a disc stretched along two projected diameters, five numbers each (eye R, eye L, open mouth):
   * centre x, y, width vector dx, dy (dx >= 0.8) and the plain height. A renderer maps a circle of diameter 1 with `transform(dx, dy, 0, h, x, y)`.
   */
  ell: Float64Array;
}
export const ELL_EYE_R = 0, ELL_EYE_L = 5, ELL_MOUTH = 10;
/** The ponytail is drawn as this many discs along its length, three numbers each (x, y, diameter), thick at the tie and thin at the tip. */
export const TAIL_N = 25;

export interface Figure {
  /** Joints on the stage, relative to the feet. */
  readonly JX: Float64Array;
  readonly JY: Float64Array;
  /** The pose and the expression being drawn: `cast()` writes them, or a caller writes them and calls `solve()`. */
  readonly pose: Float64Array;
  readonly look: Float64Array;
  readonly face: FaceView;
  /** Which layer each limb draws in (BACK, MID or FRONT), following the facing. */
  readonly layer: Readonly<Record<Limb, number>>;
  /** The ponytail as TAIL_N discs (x, y, diameter), and whether it draws in front of the head (seen from behind or from the side) or behind it (seen from the front). */
  readonly tail: Float64Array;
  tailFront: boolean;
  /** What makes the ponytail swing besides time and the body's lean: a phase (radians) and how hard (0..1), set by the caller (a cast sets them from the strike, a walk from the step). */
  bounce: number;
  bounceAmp: number;
  /** The expression of the last solve (one object, rewritten in place): brow tilt (+ angry), eye openness, smile (-1..1), mouth open (0..1), happy eyes (0..1). */
  readonly expression: { tilt: number; eyes: number; smile: number; open: number; happy: number };
  /** Time (ms) that drives the blink, every 3.3 s. */
  clock: number;
  /** Turns the figure to a ground direction (degrees, 0 = right, 90 = toward the camera). True when that changed it. */
  setFacing(deg: number): boolean;
  setTimeline(t: Timeline): void;
  /** Writes the pose and expression of a cast at `ms` (negative = ready stance) and solves it, with the right hand reaching for a pack anchor when one is given. */
  cast(ms: number, breath: number, reachX?: number, reachY?: number): void;
  /** Solves the joints and the face from `pose` and `look`; `reachX/Y` pulls the right hand to a screen point (relative to the feet) by `reachW` (0..1). */
  solve(reachX?: number, reachY?: number, reachW?: number): void;
}

export function createFigure(squash: number): Figure {
  const J3 = new Float64Array(NJ * 3), JX = new Float64Array(NJ), JY = new Float64Array(NJ), cur = new Float64Array(N), ex = new Float64Array(NX);
  const face: FaceView = { eyeR: false, eyeL: false, browR: false, browL: false, mouth: false, open: false, happy: false, ell: new Float64Array(15) };
  const expression = { tilt: 0, eyes: 1, smile: 0, open: 0, happy: 0 };
  const layer = { armR: FRONT, armL: BACK, legR: FRONT, legL: BACK, trunk: MID };
  let yaw = 0, cosA = 1, sinA = 0, faceDeg = Number.NaN, ct = 1, st = 0;
  let timeline: Timeline = { move: 'thrust', windup: 0, release: 250 };
  let keys = KEYS.thrust, looks = LOOKS.fierce;
  let hx = 0, hy = 0, hz = 0, cp = 1, sp = 0; // the head's centre (forward, right, up) and the cosine / sine of its pitch, set each solve before the face is placed
  const tail = new Float64Array(TAIL_N * 3);
  const fig: Figure = { JX, JY, pose: cur, look: ex, face, layer, tail, tailFront: true, bounce: 0, bounceAmp: 0, expression, clock: 0, setFacing, setTimeline, cast, solve };

  // Local (forward f, right r, up h) to the stage: the ground plane is squashed by the packs' ratio, heights are plain pixels.
  const put = (j: number, f: number, r: number, h: number) => {
    J3[j * 3] = f; J3[j * 3 + 1] = r; J3[j * 3 + 2] = h;
    JX[j] = f * cosA - r * sinA; JY[j] = (f * sinA + r * cosA) * squash - h; // relative to the feet; the root container sits on them
  };
  // Two-bone IK for an elbow or a knee: the middle joint of root -> tip, bent toward the pole direction (written to J3 and projected).
  function bend(root: number, tip: number, mid: number, l1: number, l2: number, px: number, py: number, pz: number) {
    const sx = J3[root * 3], sy = J3[root * 3 + 1], sz = J3[root * 3 + 2];
    let dx = J3[tip * 3] - sx, dy = J3[tip * 3 + 1] - sy, dz = J3[tip * 3 + 2] - sz;
    const raw = Math.hypot(dx, dy, dz) || 1e-6;
    const d = Math.min(Math.max(raw, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
    dx /= raw; dy /= raw; dz /= raw;
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const dot = px * dx + py * dy + pz * dz;
    let qx = px - dot * dx, qy = py - dot * dy, qz = pz - dot * dz;
    const ql = Math.hypot(qx, qy, qz) || 1;
    qx /= ql; qy /= ql; qz /= ql;
    put(mid, sx + dx * along + qx * out, sy + dy * along + qy * out, sz + dz * along + qz * out);
    put(tip, sx + dx * d, sy + dy * d, sz + dz * d); // a target out of reach ends where the straightened limb ends
  }

  function setFacing(deg: number) {
    if (deg === faceDeg) return false;
    faceDeg = deg; yaw = deg * Math.PI / 180; cosA = Math.cos(yaw); sinA = Math.sin(yaw);
    // The head turns up to 22 degrees toward the camera (90 degrees on the ground) while the body faces the target, so a profile shows
    // more than the rim of a face; a figure facing away keeps its head straight.
    const toCamera = ((90 - deg + 540) % 360) - 180, turn = Math.max(-22, Math.min(22, toCamera * 0.3)) * (1 - clamp01((Math.abs(toCamera) - 90) / 50)) * Math.PI / 180;
    ct = Math.cos(turn); st = Math.sin(turn);
    // The limbs on the camera's side of the body go in front of the torso and the others behind it. Facing straight toward or away from the
    // camera, the arms (held forward) are in front or behind, and the legs stay beside the torso.
    const side = (right: boolean, arm: boolean) => Math.abs(cosA) > 0.25 ? ((cosA > 0) === right ? FRONT : BACK) : arm ? (sinA > 0 ? FRONT : BACK) : MID;
    layer.armR = side(true, true); layer.armL = side(false, true); layer.legR = side(true, false); layer.legL = side(false, false);
    fig.tailFront = sinA < 0.12; // facing away or sideways the ponytail is seen over the head, facing the camera it is behind it
    return true;
  }
  function setTimeline(next: Timeline) { timeline = next; keys = KEYS[next.move]; looks = LOOKS[next.mood ?? MOOD_OF_MOVE[next.move]]; }

  function cast(ms: number, breath: number, reachX = Number.NaN, reachY = Number.NaN) {
    const { windup, release, dao } = timeline;
    if (timeline.move === 'sword-domain' && ms >= 0) {
      if (ms < release) blend(cur, IDLE, DOMAIN_SEAL, ease(clamp01(ms / 570)));
      else if (ms < release + 360) blend(cur, DOMAIN_SEAL, DOMAIN_SEND, ease(clamp01((ms - release) / 360)));
      else if (ms < 2880) blend(cur, DOMAIN_SEND, DOMAIN_PRESS, ease(clamp01((ms - release - 360) / (2880 - release - 360))));
      else blend(cur, DOMAIN_PRESS, IDLE, ease(clamp01((ms - 4080) / 1050)));
      blend(ex, looks.wind, CALM, ease(clamp01((ms - 4080) / 840)));
      fig.clock = ms; fig.bounce = 0; fig.bounceAmp = 0;
      solve(Number.NaN, Number.NaN, 0);
      return;
    }
    if (dao) {
      const secondWind = dao.second - Math.min(115, (dao.second - dao.first) * 0.45);
      if (ms < release) blend(cur, DAO_READY, DAO_RAISE, ease(clamp01((ms - windup) / Math.max(1,(release - windup) * .75))));
      else if (ms < dao.first) blend(cur, DAO_RAISE, DAO_FIRST, easeOut(clamp01((ms - release) / Math.max(1,dao.first - release))));
      else if (ms < secondWind) blend(cur, DAO_FIRST, DAO_RAISE, ease(clamp01((ms - dao.first) / Math.max(1,secondWind - dao.first))));
      else if (ms < dao.second) blend(cur, DAO_RAISE, DAO_FINISH, easeOut(clamp01((ms - secondWind) / Math.max(1,dao.second - secondWind))));
      else blend(cur, DAO_FINISH, DAO_READY, ease(clamp01((ms - dao.second) / RECOVER)));
      blend(ex, looks.wind, looks.rel, ms >= dao.first ? 1 : 0);
      fig.clock = breath;
      fig.bounce = 0;
      fig.bounceAmp = 0;
      solve(Number.NaN, Number.NaN, 0);
      return;
    }
    const lead = Math.max(160, Math.min(450, (release - windup) * 0.7));
    if (ms < release) { const u = ease(clamp01((ms - windup) / lead)); blend(cur, IDLE, keys.wind, u); blend(ex, CALM, looks.wind, u); }
    else if (ms < release + STRIKE) { const u = easeOut((ms - release) / STRIKE); blend(cur, keys.wind, keys.rel, u); blend(ex, looks.wind, looks.rel, u); }
    else { blend(cur, keys.rel, IDLE, ease(clamp01((ms - release - STRIKE) / RECOVER))); blend(ex, looks.rel, CALM, ease(clamp01((ms - release - STRIKE - LINGER) / RECOVER))); } // the face lingers a moment after the body
    cur[PH] += Math.sin(breath * 0.0027) * 0.7; // a slow breath
    cur[LF] += Math.sin(breath * 0.0027 + 0.6) * 0.5;
    fig.clock = breath;
    fig.bounce = ms * 0.018; fig.bounceAmp = ms >= release ? 1.2 * Math.exp(-(ms - release) / 260) : 0; // the ponytail whips at the release
    // The pack states where its casting hand is (the hand_r anchor, relative to the feet, in the baked direction). From the windup
    // until the recovery the right hand goes there, so the effect is charged in, and leaves, the figure's palm.
    let w = 0;
    if (reachX === reachX && REACHES.has(timeline.move)) w = ms < release ? ease(clamp01((ms - windup) / lead)) : ms < release + STRIKE + 140 ? 1 : 1 - ease(clamp01((ms - release - STRIKE - 140) / RECOVER));
    solve(reachX, reachY, w);
  }

  // A point on the head sphere, at (r to the figure's right, h up) from its centre, turned and pitched with the head and put on the stage.
  // Returns how squarely it faces the camera (1 = square on, < 0 = on the far side).
  const onHead = (j: number, r: number, h: number) => {
    const f0 = Math.sqrt(Math.max(0, FACE_R * FACE_R - r * r - h * h));
    const fr = f0 * ct - r * st, rr = f0 * st + r * ct; // turned toward the camera, then pitched
    const f = fr * cp + h * sp, up = h * cp - fr * sp;
    put(j, hx + f, hy + rr, hz + up);
    return ((f * sinA + rr * cosA) * 0.816 + up * 0.577) / FACE_R;
  };
  // The disc `slot` stretched along the projected diameter a -> b: a round feature on the sphere seen from this angle.
  const disc = (slot: number, a: number, b: number, h: number) => {
    let dx = JX[b] - JX[a], dy = JY[b] - JY[a];
    if (dx < 0) { dx = -dx; dy = -dy; }
    if (dx < 0.8) dx = 0.8; // never fully edge-on
    face.ell[slot] = (JX[a] + JX[b]) / 2; face.ell[slot + 1] = (JY[a] + JY[b]) / 2; face.ell[slot + 2] = dx; face.ell[slot + 3] = dy; face.ell[slot + 4] = h;
  };

  // The ponytail: tied at the top back of the head, it rises, arcs back and falls, each joint swinging a little more than the one before
  // (a slow sway on the clock, a bounce from the caller, streaming back as the chest leans forward).
  const TAIL_AT = [-3, 0, 9, -8, 0, 12.6, -13.4, 0, 12, -17.6, 0, 7.2, -19.2, 0, 0.6];
  const TAIL_LEN = [0, 1, 2, 3, 4].map(i => (i ? Math.hypot(TAIL_AT[i * 3] - TAIL_AT[i * 3 - 3], TAIL_AT[i * 3 + 1] - TAIL_AT[i * 3 - 2], TAIL_AT[i * 3 + 2] - TAIL_AT[i * 3 - 1]) : 0));
  function solveTail() {
    const swing = 0.3 + fig.bounceAmp, c = fig.clock, lean = cur[LF];
    let pf = 0, pr = 0, ph = 0;
    for (let i = 0; i <= 4; i++) {
      const sway = Math.sin(c * 0.0035 + i * 0.8 + fig.bounce), flutter = Math.sin(c * 0.005 + i * 1.1 + fig.bounce * 1.3);
      let f0 = TAIL_AT[i * 3] - 0.1 * i * lean, r0 = TAIL_AT[i * 3 + 1] + 1.1 * i * swing * sway, h0 = TAIL_AT[i * 3 + 2] + 0.8 * i * swing * flutter + 0.04 * i * lean;
      if (i) { // a rope, not a rubber band: each joint stays its own distance from the one before
        const df = f0 - pf, dr = r0 - pr, dh = h0 - ph, k = TAIL_LEN[i] / (Math.hypot(df, dr, dh) || 1);
        f0 = pf + df * k; r0 = pr + dr * k; h0 = ph + dh * k;
      }
      pf = f0; pr = r0; ph = h0;
      const fr = f0 * ct - r0 * st, rr = f0 * st + r0 * ct; // turned with the head, then pitched
      put(KNOT + i, hx + fr * cp + h0 * sp, hy + rr, hz + h0 * cp - fr * sp);
    }
    // discs along a smooth curve through the five joints (Catmull-Rom), tapering from the tie to the tip; close enough to read as one tapered stroke
    for (let k = 0; k < TAIL_N; k++) {
      const u = k / (TAIL_N - 1) * 4, seg = Math.min(3, Math.floor(u)), t = u - seg, t2 = t * t, t3 = t2 * t;
      const j1 = KNOT + seg, j0 = Math.max(KNOT, j1 - 1), j2 = j1 + 1, j3 = Math.min(KNOT + 4, j2 + 1);
      tail[k * 3] = 0.5 * (2 * JX[j1] + (JX[j2] - JX[j0]) * t + (2 * JX[j0] - 5 * JX[j1] + 4 * JX[j2] - JX[j3]) * t2 + (3 * JX[j1] - JX[j0] - 3 * JX[j2] + JX[j3]) * t3);
      tail[k * 3 + 1] = 0.5 * (2 * JY[j1] + (JY[j2] - JY[j0]) * t + (2 * JY[j0] - 5 * JY[j1] + 4 * JY[j2] - JY[j3]) * t2 + (3 * JY[j1] - JY[j0] - 3 * JY[j2] + JY[j3]) * t3);
      tail[k * 3 + 2] = 5 - 3.2 * k / (TAIL_N - 1);
    }
  }

  function solveFace() {
    hx = J3[HEAD * 3]; hy = J3[HEAD * 3 + 1]; hz = J3[HEAD * 3 + 2];
    cp = Math.cos(ex[XPT]); sp = Math.sin(ex[XPT]);
    expression.tilt = ex[XT]; expression.eyes = (ex[XER] + ex[XEL]) / 2; expression.smile = ex[XSM]; expression.open = ex[XOP]; expression.happy = ex[XHA];
    solveTail();
    // eyes (a blink every 3.3 s shuts them for 120 ms)
    const phase = ((fig.clock % 3300) + 3300) % 3300, shut = phase < 120 ? 1 - 0.9 * Math.sin(phase / 120 * Math.PI) : 1;
    const happy = face.happy = ex[XHA] > 0.5;
    const nvR = (onHead(E1R, 2, EYE_Y) + onHead(E2R, 5, EYE_Y)) / 2, nvL = (onHead(E1L, -2, EYE_Y) + onHead(E2L, -5, EYE_Y)) / 2;
    face.eyeR = nvR > 0.05; face.eyeL = nvL > 0.05;
    if (face.eyeR) disc(ELL_EYE_R, E1R, E2R, happy ? 3.4 : 3.2 * Math.max(0.1, ex[XER] * shut));
    if (face.eyeL) disc(ELL_EYE_L, E1L, E2L, happy ? 3.4 : 3.2 * Math.max(0.1, ex[XEL] * shut));
    // brows: the inner ends dip toward each other when angry, rise when worried; each raises on its own
    const dip = ex[XT] * 2.2, yR = BROW_Y + ex[XRR] * 1.5, yL = BROW_Y + ex[XRL] * 1.5;
    const bR = onHead(B1R, 1.6, yR - dip) + onHead(B2R, 5.8, yR + dip), bL = onHead(B1L, -1.6, yL - dip) + onHead(B2L, -5.8, yL + dip);
    face.browR = bR > 0.1; face.browL = bL > 0.1;
    // mouth: corners lift with a smile and one lifts more in a smirk; the middle drops with the jaw
    const smile = ex[XSM], smirk = ex[XSK], open = ex[XOP];
    const mw = 3.3 - 0.8 * open, mc = MOUTH_Y - 0.6 * smile - 1.1 * open;
    const nvM = onHead(MCR, mw, MOUTH_Y + 1.4 * smile + 1.1 * smirk) + onHead(MCC, 0, mc) + onHead(MCL, -mw, MOUTH_Y + 1.4 * smile - 0.4 * smirk);
    face.mouth = nvM > -0.9; // the lower face is allowed to turn a little past the rim (the camera looks down on the head)
    face.open = face.mouth && open > 0.08;
    if (face.open) { const ow = 1.2 + 1.9 * open; onHead(MO1, ow, mc); onHead(MO2, -ow, mc); disc(ELL_MOUTH, MO1, MO2, 0.8 + 4.6 * open); }
  }

  function solve(reachX = Number.NaN, reachY = Number.NaN, reachW = 1) {
    if (reachX === reachX && reachW > 0) {
      // The hand's screen point is two equations in three unknowns (forward, right, up). Of all the 3D points that land on the
      // anchor, take the one nearest the pose's own hand: the pose's hand moved along the two rows of the projection, which are
      // orthogonal, so the correction needs no case split and has no singular facing.
      const f0 = cur[HR], r0 = cur[HR + 1], h0 = cur[HR + 2];
      const e1 = reachX - (cosA * f0 - sinA * r0), e2 = reachY - (squash * (sinA * f0 + cosA * r0) - h0), k = squash / (squash * squash + 1);
      let f = f0 + cosA * e1 + k * sinA * e2, r = r0 - sinA * e1 + k * cosA * e2, h = h0 - e2 / (squash * squash + 1);
      f = Math.min(46, Math.max(-12, f)); r = Math.min(24, Math.max(-14, r)); h = Math.min(118, Math.max(28, h));
      cur[HR] += (f - cur[HR]) * reachW; cur[HR + 1] += (r - cur[HR + 1]) * reachW; cur[HR + 2] += (h - cur[HR + 2]) * reachW;
    }
    const ph = cur[PH], chestF = cur[PF] + cur[LF], chestR = cur[PR] + cur[LR];
    const chestH = ph + Math.sqrt(Math.max(1, SPINE * SPINE - cur[LF] * cur[LF] - cur[LR] * cur[LR]));
    put(PELVIS, cur[PF], cur[PR], ph); put(CHEST, chestF, chestR, chestH);
    const hf = cur[HF];
    put(HEAD, chestF + hf, chestR, chestH + Math.sqrt(Math.max(1, NECK * NECK - hf * hf)));
    const ax = -Math.sin(cur[TW]) * SH, ar = Math.cos(cur[TW]) * SH, sh = chestH - 2;
    put(SHR, chestF + ax, chestR + ar, sh); put(SHL, chestF - ax, chestR - ar, sh);
    put(HPR, cur[PF], cur[PR] + HIP, ph); put(HPL, cur[PF], cur[PR] - HIP, ph);
    // arms and legs: targets first, then the bends (J3 of the tip is read before it is rewritten)
    J3[HDR * 3] = cur[HR]; J3[HDR * 3 + 1] = cur[HR + 1]; J3[HDR * 3 + 2] = cur[HR + 2];
    J3[HDL * 3] = cur[HL]; J3[HDL * 3 + 1] = cur[HL + 1]; J3[HDL * 3 + 2] = cur[HL + 2];
    J3[ANR * 3] = cur[FR]; J3[ANR * 3 + 1] = cur[FR + 1]; J3[ANR * 3 + 2] = Math.max(0, cur[FR + 2]);
    J3[ANL * 3] = cur[FL]; J3[ANL * 3 + 1] = cur[FL + 1]; J3[ANL * 3 + 2] = Math.max(0, cur[FL + 2]);
    bend(SHR, HDR, ELR, UPPER, FORE, -0.35, 0.55, -1); bend(SHL, HDL, ELL, UPPER, FORE, -0.35, -0.55, -1);
    bend(HPR, ANR, KNR, THIGH, SHIN, 1, 0.12, 0); bend(HPL, ANL, KNL, THIGH, SHIN, 1, -0.12, 0);
    put(TOR, J3[ANR * 3] + FOOT, J3[ANR * 3 + 1], Math.max(0, J3[ANR * 3 + 2] - 1)); put(TOL, J3[ANL * 3] + FOOT, J3[ANL * 3 + 1], Math.max(0, J3[ANL * 3 + 2] - 1));
    solveFace();
  }

  return fig;
}
