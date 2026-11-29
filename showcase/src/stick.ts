// The caster of the Hub's inspector and of the VFX Store's stage: a procedural stick figure. It is a small 3D skeleton (joints in metres-of-pixels around the feet) that is
// turned to any of the eight ground directions and projected with the packs' own isometric camera, so no art exists per direction.
// Its pose is a pure function of the effect's elapsed time and cue times (windup, release), never of earlier frames, so the scrubber,
// pause, 0.5x speed and a loop restart all show exactly the same pose at the same frame. Drawing moves ~35 sprites and allocates nothing.
import { Container, Sprite, Texture } from 'pixi.js';

/** How the caster moves a skill: chosen from the effect's category (a dash effect lunges). */
export type Move = 'thrust' | 'slam' | 'open' | 'point' | 'lunge';
const LUNGES = new Set(['kim-golden-edge', 'phong-whirlwind', 'phong-tailwind']);
export function moveFor(category: string, id: string): Move {
  if (LUNGES.has(id)) return 'lunge';
  return category === 'attack' || category === 'channel' ? 'thrust' : category === 'aoe' ? 'slam' : category === 'buff' ? 'open' : 'point';
}

export interface Timeline { move: Move; windup: number; release: number }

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
  return { timeline: { move: moveFor(category, id), windup, release: release >= 0 ? release : windup + 250 }, hits: Float32Array.from(landed.sort((a, z) => a - z)) };
}

// Body, in px at the inspector's scale (about 112 px from the soles to the top of the head).
const SPINE = 34, NECK = 10, SH = 11, HIP = 7, UPPER = 19, FORE = 19, THIGH = 26, SHIN = 26, FOOT = 9;

// A pose is 19 numbers, all in the figure's own frame (f forward, r to its right, h up) relative to the point between the feet:
// pelvis f r h | chest lean f r (the spine keeps its length) | head f | shoulder twist (rad) | hand R | hand L | foot R | foot L.
const N = 19, PF = 0, PR = 1, PH = 2, LF = 3, LR = 4, HF = 5, TW = 6, HR = 7, HL = 10, FR = 13, FL = 16;
const pose = (...v: number[]) => Float64Array.from(v);
const IDLE = pose(0, 0, 49, 3, 0, 2, 0.15, 22, 9, 72, 18, -8, 72, -7, 11, 0, 8, -11, 0);
const KEYS: Record<Move, { wind: Float64Array; rel: Float64Array }> = {
  // right arm cocked back, left hand aiming; then a lunge with the right hand thrown forward
  thrust: {
    wind: pose(-5, 0, 46, -6, 0, -1, 0.6, -13, 13, 92, 24, -4, 88, -15, 13, 0, 12, -11, 0),
    rel: pose(9, 0, 44, 10, 0, 5, -0.45, 42, 3, 86, -8, -14, 76, -15, 13, 0, 22, -10, 0),
  },
  // both hands overhead, then slammed down in front with a crouch
  slam: {
    wind: pose(0, 0, 50, -4, 0, -1, 0, 5, 9, 124, 5, -9, 124, 0, 11, 0, 0, -11, 0),
    rel: pose(6, 0, 40, 14, 0, 6, 0, 32, 8, 20, 32, -8, 20, -5, 12, 0, 9, -12, 0),
  },
  // hands gathered at the chest, then arms thrown open
  open: {
    wind: pose(0, 0, 47, 2, 0, 1, 0, 14, 3, 84, 14, -3, 84, -3, 11, 0, 3, -11, 0),
    rel: pose(0, 0, 52, -3, 0, -2, 0, 4, 42, 94, 4, -42, 94, 0, 12, 0, 0, -12, 0),
  },
  // one arm drawn to the shoulder, then pointed at the target while the other stays low
  point: {
    wind: pose(-2, 0, 48, -3, 0, 0, 0.35, 6, 10, 96, 4, -12, 58, -9, 11, 0, 8, -11, 0),
    rel: pose(4, 0, 47, 8, 0, 3, -0.3, 42, 6, 88, 2, -13, 56, -9, 12, 0, 12, -11, 0),
  },
  // a low crouch with both arms back, then a long forward stride (dash skills)
  lunge: {
    wind: pose(-4, 0, 38, 10, 0, 4, 0.2, -18, 10, 62, -14, -10, 60, -14, 12, 0, 10, -12, 0),
    rel: pose(14, 0, 36, 18, 0, 6, 0, -28, 8, 72, -24, -9, 68, -24, 11, 0, 28, -11, 0),
  },
};
const STRIKE = 90, RECOVER = 430; // ms to reach the release pose, and to settle back to the ready stance
const ease = (x: number) => x * x * (3 - 2 * x), easeOut = (x: number) => 1 - (1 - x) * (1 - x), clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

// Joint indices.
const PELVIS = 0, CHEST = 1, HEAD = 2, SHR = 3, SHL = 4, ELR = 5, ELL = 6, HDR = 7, HDL = 8, HPR = 9, HPL = 10, KNR = 11, KNL = 12, ANR = 13, ANL = 14, TOR = 15, TOL = 16, EYR = 17, EYL = 18, BRR = 19, BRL = 20, MOU = 21, CRR = 22, CRL = 23, NJ = 24;
type Limb = 'armR' | 'armL' | 'legR' | 'legL' | 'trunk';
// bones: from joint, to joint, thickness (px), the limb it belongs to
const BONES: readonly (readonly [number, number, number, Limb])[] = [
  [PELVIS, CHEST, 6, 'trunk'], [CHEST, HEAD, 3.5, 'trunk'], [SHL, SHR, 4.5, 'trunk'], [HPL, HPR, 4.5, 'trunk'],
  [SHR, ELR, 5, 'armR'], [ELR, HDR, 4.5, 'armR'], [SHL, ELL, 5, 'armL'], [ELL, HDL, 4.5, 'armL'],
  [HPR, KNR, 5.5, 'legR'], [KNR, ANR, 5, 'legR'], [ANR, TOR, 4, 'legR'], [HPL, KNL, 5.5, 'legL'], [KNL, ANL, 5, 'legL'], [ANL, TOL, 4, 'legL'],
];
// round caps: joint, diameter (px), limb
const CAPS: readonly (readonly [number, number, Limb])[] = [
  [PELVIS, 6, 'trunk'], [CHEST, 6, 'trunk'], [SHR, 5, 'armR'], [SHL, 5, 'armL'], [HPR, 5.5, 'legR'], [HPL, 5.5, 'legL'],
  [ELR, 5, 'armR'], [ELL, 5, 'armL'], [HDR, 7, 'armR'], [HDL, 7, 'armL'],
  [KNR, 5.5, 'legR'], [KNL, 5.5, 'legL'], [ANR, 5, 'legR'], [ANL, 5, 'legL'], [TOR, 4, 'legR'], [TOL, 4, 'legL'],
];
const FAR = 0x46505b, TRUNK = 0x6b7580, NEAR = 0x9aa4ae, HANDS = 0xc0c8d0, HEAD_FILL = 0xaeb7c0, HEAD_RIM = 0x161b22;
const FACE_INK = 0x161b22, HEAD_R = 9.75, CIRCLE = 64;
const REACHES = new Set<Move>(['thrust', 'point']); // moves whose right hand follows the pack's hand_r anchor at the release

export interface StickRig {
  /** Positioned at the figure's feet: its x and y are where the figure stands (y minus the lift). */
  root: Container;
  /** Turns the figure to face a ground direction (degrees, 0 = right, 90 = toward the camera). */
  setFacing(deg: number): void;
  setTimeline(t: Timeline): void;
  /**
   * Poses the figure at `ms` into the effect and puts its feet at (x, y) on the stage (lift raises it off the ground).
   * A negative `ms` is the ready stance. `breath` drives the slow idle sway and defaults to `ms`; pass a continuous clock to
   * keep the figure breathing between casts. `reachX`/`reachY` are the pack's hand_r anchor relative to the feet (omit when it has
   * none): thrust and point moves bring the right hand there at the release.
   */
  update(x: number, y: number, lift: number, ms: number, breath?: number, reachX?: number, reachY?: number): void;
  /** Where the right hand is, relative to the feet (for tests and effects that follow it). */
  hand(): { x: number; y: number };
  /** True while some part of the face is turned toward the camera (a face in front view, one eye in profile, none from behind). */
  faceShown(): boolean;
  destroy(): void;
}

export function createStick(parent: Container, squash: number): StickRig {
  const circleCanvas = document.createElement('canvas');
  circleCanvas.width = circleCanvas.height = CIRCLE;
  const g = circleCanvas.getContext('2d')!;
  g.fillStyle = '#fff'; g.beginPath(); g.arc(CIRCLE / 2, CIRCLE / 2, CIRCLE / 2 - 1, 0, Math.PI * 2); g.fill();
  const circle = Texture.from(circleCanvas);

  const root = new Container();
  const back = new Container(), mid = new Container(), front = new Container();
  root.addChild(back, mid, front);
  parent.addChild(root);

  const sprites = { armR: [] as Sprite[], armL: [] as Sprite[], legR: [] as Sprite[], legL: [] as Sprite[], trunk: [] as Sprite[] };
  const bones = BONES.map(([a, b, w, limb]) => {
    const sprite = new Sprite(Texture.WHITE); sprite.anchor.set(0, 0.5); sprites[limb].push(sprite);
    return { a, b, w, sprite };
  });
  const caps = CAPS.map(([j, d, limb]) => {
    const sprite = new Sprite(circle); sprite.anchor.set(0.5); sprite.scale.set(d / CIRCLE); sprites[limb].push(sprite);
    return { j, sprite, limb };
  });
  const headRim = new Sprite(circle), headFill = new Sprite(circle);
  for (const s of [headRim, headFill]) s.anchor.set(0.5);
  headRim.scale.set(23 / CIRCLE); headFill.scale.set(19.5 / CIRCLE);
  headRim.tint = HEAD_RIM; headFill.tint = HEAD_FILL;
  // The face: two eyes, two brows, a mouth and its two corners. They sit on the front of the head sphere and are shown only while
  // that part of the sphere faces the camera, so a face reads in front view, a single eye in profile, and nothing from behind.
  const eyeR = new Sprite(circle), eyeL = new Sprite(circle), mouth = new Sprite(circle), cornerR = new Sprite(circle), cornerL = new Sprite(circle);
  const browR = new Sprite(Texture.WHITE), browL = new Sprite(Texture.WHITE);
  for (const s of [eyeR, eyeL, mouth, cornerR, cornerL, browR, browL]) { s.anchor.set(0.5); s.tint = FACE_INK; }
  front.addChild(headRim, headFill, eyeR, eyeL, mouth, cornerR, cornerL, browR, browL); // discs first, then the brows: fewer texture switches in a batch

  const J3 = new Float64Array(NJ * 3), JX = new Float64Array(NJ), JY = new Float64Array(NJ), cur = new Float64Array(N);
  let yaw = 0, cosA = 1, sinA = 0, faceDeg = Number.NaN;
  let timeline: Timeline = { move: 'thrust', windup: 0, release: 250 };
  let keys = KEYS.thrust;
  // expression: brow tilt (rad, positive = angry), eye openness, mouth openness, smile (-1 frown .. 1 broad smile)
  let exBrow = 0, exEye = 1, exOpen = 0, exSmile = 0.15;

  // Which layer a limb draws in: the limbs on the camera's side of the body go in front of the torso and the others behind it.
  // Facing straight toward or away from the camera, the arms (held forward) are in front or behind, and the legs stay beside the torso.
  function layout() {
    const side = (right: boolean, arm: boolean): Container => {
      if (Math.abs(cosA) > 0.25) return (cosA > 0) === right ? front : back;
      return arm ? (sinA > 0 ? front : back) : mid;
    };
    const place = (limb: Limb, layer: Container) => { for (const s of sprites[limb]) layer.addChild(s); };
    place('trunk', mid);
    place('armR', side(true, true)); place('armL', side(false, true));
    place('legR', side(true, false)); place('legL', side(false, false));
    for (const b of bones) if (b.sprite.parent === front || b.sprite.parent === back || b.sprite.parent === mid) b.sprite.tint = b.sprite.parent === front ? NEAR : b.sprite.parent === back ? FAR : TRUNK;
    for (const c of caps) c.sprite.tint = c.limb === 'trunk' ? TRUNK : c.sprite.parent === front ? (c.j === HDR || c.j === HDL ? HANDS : NEAR) : c.sprite.parent === back ? FAR : TRUNK;
    front.addChild(headRim, headFill, eyeR, eyeL, mouth, cornerR, cornerL, browR, browL); // the head and its face draw last in the front layer
  }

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

  const mix = (a: Float64Array, b: Float64Array, u: number) => { for (let i = 0; i < N; i++) cur[i] = a[i] + (b[i] - a[i]) * u; };
  function evaluate(ms: number, breath: number) {
    const { windup, release } = timeline;
    if (ms < release) mix(IDLE, keys.wind, ease(clamp01((ms - windup) / Math.max(160, Math.min(450, (release - windup) * 0.7)))));
    else if (ms < release + STRIKE) mix(keys.wind, keys.rel, easeOut((ms - release) / STRIKE));
    else mix(keys.rel, IDLE, ease(clamp01((ms - release - STRIKE) / RECOVER)));
    cur[PH] += Math.sin(breath * 0.0027) * 0.7; // a slow breath
    cur[LF] += Math.sin(breath * 0.0027 + 0.6) * 0.5;
    // the face follows the same clock as the body: focus while winding up, a shout or a smirk at the release, then settles
    const act = ms < release ? 0.8 * ease(clamp01((ms - windup) / Math.max(160, Math.min(450, (release - windup) * 0.7)))) : ms < release + STRIKE ? easeOut((ms - release) / STRIKE) : 1 - ease(clamp01((ms - release - STRIKE) / RECOVER));
    const shout = ms < release ? 0 : act;
    const move = timeline.move;
    if (move === 'point') { exBrow = 0.22 * act; exEye = 1 - 0.3 * act; exOpen = 0; exSmile = 0.15 + 0.6 * act; }
    else if (move === 'open') { exBrow = -0.15 * act; exEye = 1 - 0.2 * act; exOpen = 0.35 * shout; exSmile = 0.15 + 0.75 * act; }
    else { exBrow = 0.5 * act; exEye = 1 - 0.5 * act; exOpen = 0.9 * shout; exSmile = 0.15 - 0.45 * act; }
    const phase = ((breath % 3300) + 3300) % 3300;
    if (phase < 120) exEye *= 1 - 0.9 * Math.sin(phase / 120 * Math.PI); // a blink every 3.3 s
  }

  // A point on the front of the head: put at (f, r, h) and return how squarely it faces the camera (> 0 is visible), from its
  // offset from the head's centre. Defined once, so the frame loop creates no closures.
  const face = (j: number, f: number, r: number, h: number, df: number, dr: number, dh: number) => {
    put(j, f, r, h);
    return ((df * sinA + dr * cosA) * 0.816 + dh * 0.577) / HEAD_R;
  };
  const eye = (sprite: Sprite, brow: Sprite, j: number, bj: number, nv: number) => {
    const sx = nv < 0.04 ? 0 : Math.min(1, Math.max(0.3, nv * 1.7)); // squeezed toward the profile edge
    sprite.visible = brow.visible = sx > 0;
    if (!sx) return;
    sprite.position.set(JX[j], JY[j]); sprite.scale.set(3.1 * sx / CIRCLE, 3.1 * Math.max(0.12, exEye) / CIRCLE);
    brow.position.set(JX[bj], JY[bj]); brow.scale.set(4.2 * sx, 1.1);
    brow.rotation = JX[j] < JX[HEAD] ? exBrow : -exBrow; // the inner ends of the two brows dip toward each other when angry
  };
  const setFacing = (deg: number) => {
    if (deg === faceDeg) return;
    faceDeg = deg; yaw = deg * Math.PI / 180; cosA = Math.cos(yaw); sinA = Math.sin(yaw);
    layout();
  };
  layout();

  return {
    root,
    setFacing,
    setTimeline(next) { timeline = next; keys = KEYS[next.move]; },
    update(x, y, lift, ms, breath = ms, reachX = Number.NaN, reachY = Number.NaN) {
      root.position.set(x, y - lift);
      evaluate(ms, breath);
      // The pack states where its casting hand is (the hand_r anchor, relative to the feet, in the baked direction). From the windup
      // until the recovery the right hand goes there, so the effect is charged in, and leaves, the figure's palm.
      if (reachX === reachX && REACHES.has(timeline.move)) {
        const rel = timeline.release;
        const w = ms < rel ? ease(clamp01((ms - timeline.windup) / Math.max(160, Math.min(450, (rel - timeline.windup) * 0.7)))) : ms < rel + STRIKE + 140 ? 1 : 1 - ease(clamp01((ms - rel - STRIKE - 140) / RECOVER));
        if (w > 0) {
          // The hand's screen point is two equations in three unknowns (forward, right, up). Of all the 3D points that land on the
          // anchor, take the one nearest the pose's own hand: the pose's hand moved along the two rows of the projection, which are
          // orthogonal, so the correction needs no case split and has no singular facing.
          const f0 = cur[HR], r0 = cur[HR + 1], h0 = cur[HR + 2];
          const e1 = reachX - (cosA * f0 - sinA * r0), e2 = reachY - (squash * (sinA * f0 + cosA * r0) - h0), k = squash / (squash * squash + 1);
          let f = f0 + cosA * e1 + k * sinA * e2, r = r0 - sinA * e1 + k * cosA * e2, h = h0 - e2 / (squash * squash + 1);
          f = Math.min(46, Math.max(-12, f)); r = Math.min(24, Math.max(-14, r)); h = Math.min(118, Math.max(28, h));
          cur[HR] += (f - cur[HR]) * w; cur[HR + 1] += (r - cur[HR + 1]) * w; cur[HR + 2] += (h - cur[HR + 2]) * w;
        }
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
      for (const b of bones) {
        const x0 = JX[b.a], y0 = JY[b.a], dx = JX[b.b] - x0, dy = JY[b.b] - y0;
        b.sprite.position.set(x0, y0); b.sprite.rotation = Math.atan2(dy, dx); b.sprite.scale.set(Math.hypot(dx, dy), b.w);
      }
      for (const c of caps) c.sprite.position.set(JX[c.j], JY[c.j]);
      headRim.position.set(JX[HEAD], JY[HEAD]); headFill.position.set(JX[HEAD], JY[HEAD]);
      // the face, on the front of the head sphere (forward, right, up offsets from its centre)
      const hx = J3[HEAD * 3], hy = J3[HEAD * 3 + 1], hz = J3[HEAD * 3 + 2];
      const nvR = face(EYR, hx + 7.9, hy + 3.4, hz + 1.6, 7.9, 3.4, 1.6), nvL = face(EYL, hx + 7.9, hy - 3.4, hz + 1.6, 7.9, -3.4, 1.6);
      face(BRR, hx + 8, hy + 3.5, hz + 5.2, 8, 3.5, 5.2); face(BRL, hx + 8, hy - 3.5, hz + 5.2, 8, -3.5, 5.2);
      const nvM = face(MOU, hx + 7.8, hy, hz - 3.6, 7.8, 0, -3.6);
      face(CRR, hx + 7.6, hy + 2.6, hz - 3.6 + 1.4 * exSmile, 7.6, 2.6, -3.6); face(CRL, hx + 7.6, hy - 2.6, hz - 3.6 + 1.4 * exSmile, 7.6, -2.6, -3.6);
      eye(eyeR, browR, EYR, BRR, nvR); eye(eyeL, browL, EYL, BRL, nvL);
      const mx = nvM < 0.04 ? 0 : Math.min(1, Math.max(0.3, nvM * 1.7));
      mouth.visible = cornerR.visible = cornerL.visible = mx > 0;
      if (mx) {
        const wide = Math.hypot(-sinA, cosA * squash); // the width of the mouth along the head's right axis, as projected
        mouth.position.set(JX[MOU], JY[MOU]); mouth.scale.set(5 * wide * mx / CIRCLE, (1.3 + 3.6 * exOpen) / CIRCLE);
        cornerR.position.set(JX[CRR], JY[CRR]); cornerL.position.set(JX[CRL], JY[CRL]);
        cornerR.scale.set(1.5 * mx / CIRCLE, 1.5 / CIRCLE); cornerL.scale.set(1.5 * mx / CIRCLE, 1.5 / CIRCLE);
      }
    },
    hand: () => ({ x: JX[HDR], y: JY[HDR] }),
    faceShown: () => eyeR.visible || eyeL.visible || mouth.visible,
    destroy() { root.destroy({ children: true }); circle.destroy(true); },
  };
}
