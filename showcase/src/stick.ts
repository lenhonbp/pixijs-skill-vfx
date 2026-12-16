// The caster of the Hub's inspector and of the VFX Store's stage: the procedural stick figure of stick-core.ts drawn with Pixi sprites.
// The skeleton, the pose and the face come from the core (a pure function of the effect's elapsed time and cue times, so the scrubber,
// pause, 0.5x speed and a loop restart all show exactly the same figure at the same frame); this file only moves ~40 sprites
// (a white pixel, a disc and an arch texture) to where the core put the joints, and allocates nothing per frame.
import { Container, Matrix, Sprite, Texture } from 'pixi.js';
import {
  BACK, BONES, CAPS, ELL_EYE_L, ELL_EYE_R, ELL_MOUTH, EYE_STROKE, FRONT, HDL, HDR, HEAD, KNOT, MOUTH_STROKE, PALETTE, TAIL_N,
  B1L, B1R, B2L, B2R, MCC, MCL, MCR, MID, createFigure, type Limb, type Timeline,
} from './stick-core';

export { facingOf, moodFor, moveFor, timelineOf } from './stick-core';
export type { Mood, Move, Timeline } from './stick-core';

const CIRCLE = 64;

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
  /** Where the right hand is, relative to the feet (writes into `out` or a reused scratch object to avoid per-frame allocations). */
  hand(out?: { x: number; y: number }): { x: number; y: number };
  drawPose(x: number, y: number, pose: Float64Array, look: Float64Array, time: number): void;
  /** True while some part of the face is turned toward the camera (a face in front view, one eye in profile, none from behind). */
  faceShown(): boolean;
  /** The expression of the last update, for tests and for effects that react to it (one object, rewritten in place): brow tilt (+ angry), eye openness, smile (-1..1), mouth open (0..1), happy eyes (0..1). */
  readonly expression: { tilt: number; eyes: number; smile: number; open: number; happy: number };
  destroy(): void;
}

export function createStick(parent: Container, squash: number): StickRig {
  const fig = createFigure(squash), { JX, JY, face } = fig;
  const makeDisc = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = CIRCLE;
    draw(c.getContext('2d')!);
    return Texture.from(c);
  };
  const circle = makeDisc(g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(CIRCLE / 2, CIRCLE / 2, CIRCLE / 2 - 1, 0, Math.PI * 2); g.fill(); });
  // closed, smiling eyes: an arch
  const arch = makeDisc(g => { g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.arc(CIRCLE / 2, CIRCLE * 0.8, CIRCLE * 0.34, Math.PI * 1.06, Math.PI * 1.94); g.stroke(); });

  const root = new Container();
  const layers = [new Container(), new Container(), new Container()]; // BACK, MID, FRONT
  root.addChild(layers[BACK], layers[MID], layers[FRONT]);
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
  // The head: a rimmed disc with a ponytail, then the face. The face sits on the sphere of the head and each part is shown only
  // while that part of the sphere is turned toward the camera: a whole face in front view, one eye in profile. The ponytail is a chain of
  // discs (a dark rim under each, then the hair) with a gold tie, behind the head from the front and over it from behind or the side.
  const disc = (tint: number, d: number, texture = circle) => { const s = new Sprite(texture); s.anchor.set(0.5); s.tint = tint; s.scale.set(d / CIRCLE); return s; };
  const bar = (tint: number) => { const s = new Sprite(Texture.WHITE); s.anchor.set(0.5); s.tint = tint; return s; };
  const headRim = disc(PALETTE.headRim, 23), headFill = disc(PALETTE.headFill, 19.5), tie = disc(PALETTE.tie, 3.4);
  const tailRims = Array.from({ length: TAIL_N }, () => disc(PALETTE.headRim, 1)), tailHair = Array.from({ length: TAIL_N }, () => disc(PALETTE.hair, 1));
  const eyeR = disc(PALETTE.ink, 1), eyeL = disc(PALETTE.ink, 1), mouthOpen = disc(PALETTE.ink, 1);
  const mouthR = bar(PALETTE.ink), mouthL = bar(PALETTE.ink), browR = bar(PALETTE.ink), browL = bar(PALETTE.ink);
  const faceParts = [eyeR, eyeL, mouthOpen, mouthR, mouthL, browR, browL]; // discs first, then the bars: fewer texture switches in a batch
  const ponytail = [...tailRims, ...tailHair, tie];
  const headParts = () => (fig.tailFront ? [headRim, headFill, ...ponytail, ...faceParts] : [...ponytail, headRim, headFill, ...faceParts]);
  layers[FRONT].addChild(...headParts());
  const mat = new Matrix();

  // Which layer a limb draws in follows the facing; limbs are tinted by it (far side dark, camera side light).
  function layout() {
    const place = (limb: Limb, layer: Container) => { for (const s of sprites[limb]) layer.addChild(s); };
    place('trunk', layers[MID]);
    for (const limb of ['armR', 'armL', 'legR', 'legL'] as const) place(limb, layers[fig.layer[limb]]);
    for (const b of bones) b.sprite.tint = b.sprite.parent === layers[FRONT] ? PALETTE.near : b.sprite.parent === layers[BACK] ? PALETTE.far : PALETTE.trunk;
    for (const c of caps) c.sprite.tint = c.limb === 'trunk' ? PALETTE.trunk : c.sprite.parent === layers[FRONT] ? (c.j === HDR || c.j === HDL ? PALETTE.hands : PALETTE.near) : c.sprite.parent === layers[BACK] ? PALETTE.far : PALETTE.trunk;
    layers[FRONT].addChild(...headParts()); // the head, its ponytail and its face draw last in the front layer
  }
  layout();

  // A disc stretched along two projected diameters (the core's `ell` entry for it).
  const fit = (s: Sprite, slot: number) => { const e = face.ell; mat.set(e[slot + 2] / CIRCLE, e[slot + 3] / CIRCLE, 0, e[slot + 4] / CIRCLE, e[slot], e[slot + 1]); s.setFromMatrix(mat); };
  const stroke = (s: Sprite, a: number, b: number, thick: number) => {
    const dx = JX[b] - JX[a], dy = JY[b] - JY[a];
    s.position.set((JX[a] + JX[b]) / 2, (JY[a] + JY[b]) / 2); s.rotation = Math.atan2(dy, dx); s.scale.set(Math.max(0.6, Math.hypot(dx, dy)), thick);
  };

  function draw() {
    for (const b of bones) {
      const x0 = JX[b.a], y0 = JY[b.a], dx = JX[b.b] - x0, dy = JY[b.b] - y0;
      b.sprite.position.set(x0, y0); b.sprite.rotation = Math.atan2(dy, dx); b.sprite.scale.set(Math.hypot(dx, dy), b.w);
    }
    for (const c of caps) c.sprite.position.set(JX[c.j], JY[c.j]);
    headRim.position.set(JX[HEAD], JY[HEAD]); headFill.position.set(JX[HEAD], JY[HEAD]);
    tie.position.set(JX[KNOT], JY[KNOT]);
    for (let k = 0; k < TAIL_N; k++) {
      const x = fig.tail[k * 3], y = fig.tail[k * 3 + 1], d = fig.tail[k * 3 + 2];
      tailRims[k].position.set(x, y); tailRims[k].scale.set((d + 1.5) / CIRCLE); tailHair[k].position.set(x, y); tailHair[k].scale.set(d / CIRCLE);
    }
    const tex = face.happy ? arch : circle;
    eyeR.visible = face.eyeR; eyeL.visible = face.eyeL;
    if (face.eyeR) { eyeR.texture = tex; fit(eyeR, ELL_EYE_R); }
    if (face.eyeL) { eyeL.texture = tex; fit(eyeL, ELL_EYE_L); }
    browR.visible = face.browR; browL.visible = face.browL;
    if (face.browR) stroke(browR, B1R, B2R, EYE_STROKE);
    if (face.browL) stroke(browL, B1L, B2L, EYE_STROKE);
    mouthR.visible = mouthL.visible = face.mouth; mouthOpen.visible = face.open;
    if (face.mouth) { stroke(mouthR, MCR, MCC, MOUTH_STROKE); stroke(mouthL, MCC, MCL, MOUTH_STROKE); }
    if (face.open) fit(mouthOpen, ELL_MOUTH);
  }

  const handOut = { x: 0, y: 0 };
  return {
    root,
    setFacing(deg) { if (fig.setFacing(deg)) layout(); },
    setTimeline: fig.setTimeline,
    update(x, y, lift, ms, breath = ms, reachX = Number.NaN, reachY = Number.NaN) {
      root.position.set(x, y - lift);
      fig.cast(ms, breath, reachX, reachY);
      draw();
    },
    drawPose(x, y, pose, look, time) {
      root.position.set(x, y);
      fig.pose.set(pose);
      fig.look.set(look);
      fig.clock = time;
      fig.bounce = 0; fig.bounceAmp = 0;
      fig.solve(Number.NaN, Number.NaN, 0);
      draw();
    },
    hand: (out = handOut) => { out.x = JX[HDR]; out.y = JY[HDR]; return out; },
    faceShown: () => face.eyeR || face.eyeL || face.mouth,
    expression: fig.expression,
    destroy() { root.destroy({ children: true }); circle.destroy(true); arch.destroy(true); },
  };
}
