// The stick figure of stick-core.ts drawn with Canvas2D, for pages that should not load Pixi (the Hub's first-load cameo): the same
// skeleton, pose and face as the Pixi renderer in stick.ts (same shapes, same tints, same layer order), a few kB, no allocation per frame.
import {
  BACK, BONES, CAPS, ELL_EYE_L, ELL_EYE_R, ELL_MOUTH, EYE_STROKE, FRONT, HDL, HDR, HEAD, KNOT, MID, MOUTH_STROKE, PALETTE,
  B1L, B1R, B2L, B2R, MCC, MCL, MCR, type Figure, type Limb,
} from './stick-core';

const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');
const INK = css(PALETTE.ink), FAR = css(PALETTE.far), TRUNK = css(PALETTE.trunk), NEAR = css(PALETTE.near), HANDS = css(PALETTE.hands);
const HEAD_FILL = css(PALETTE.headFill), HEAD_RIM = css(PALETTE.headRim), HAIR = css(PALETTE.hair);
const TAU = Math.PI * 2;
// Pixi draws parts in the order trunk, right arm, left arm, right leg, left leg inside each layer; so does this.
const LIMBS: readonly Limb[] = ['trunk', 'armR', 'armL', 'legR', 'legL'];
const byLimb = LIMBS.map(limb => ({ limb, bones: BONES.filter(b => b[3] === limb), caps: CAPS.filter(c => c[2] === limb) }));
const LAYERS = [BACK, MID, FRONT];

const discAt = (ctx: CanvasRenderingContext2D, fig: Figure, j: number, d: number, fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(fig.JX[j], fig.JY[j], d / 2, 0, TAU); ctx.fill(); };
const lineAt = (ctx: CanvasRenderingContext2D, fig: Figure, a: number, b: number, w: number) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(fig.JX[a], fig.JY[a]); ctx.lineTo(fig.JX[b], fig.JY[b]); ctx.stroke(); };
// a disc stretched along two projected diameters: a unit circle under transform(dx, dy, 0, h, x, y)
function roundAt(ctx: CanvasRenderingContext2D, fig: Figure, slot: number, arch: boolean) {
  const e = fig.face.ell;
  ctx.save();
  ctx.transform(e[slot + 2], e[slot + 3], 0, e[slot + 4], e[slot], e[slot + 1]);
  ctx.beginPath();
  if (arch) { ctx.lineWidth = 13 / 64; ctx.lineCap = 'round'; ctx.arc(0, 0.3, 0.34, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke(); }
  else { ctx.arc(0, 0, 31 / 64, 0, TAU); ctx.fill(); }
  ctx.restore();
}

/** Draws the solved figure with its feet at (x, y), `scale` times its natural size (about 106 px tall). */
export function drawFigure(ctx: CanvasRenderingContext2D, fig: Figure, x: number, y: number, scale = 1) {
  const { face, layer } = fig;
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.lineCap = 'butt';
  for (const where of LAYERS) {
    for (const part of byLimb) {
      if ((part.limb === 'trunk' ? MID : layer[part.limb]) !== where) continue;
      const limbTint = where === FRONT ? NEAR : where === BACK ? FAR : TRUNK;
      ctx.strokeStyle = part.limb === 'trunk' ? TRUNK : limbTint;
      for (const bone of part.bones) lineAt(ctx, fig, bone[0], bone[1], bone[2]);
      for (const cap of part.caps) discAt(ctx, fig, cap[0], cap[1], part.limb === 'trunk' ? TRUNK : where === FRONT && (cap[0] === HDR || cap[0] === HDL) ? HANDS : limbTint);
    }
  }
  // the head: rim, fill, hair knot, then the face
  discAt(ctx, fig, HEAD, 23, HEAD_RIM); discAt(ctx, fig, HEAD, 19.5, HEAD_FILL); discAt(ctx, fig, KNOT, 7.6, HEAD_RIM); discAt(ctx, fig, KNOT, 5.8, HAIR);
  ctx.fillStyle = INK; ctx.strokeStyle = INK;
  if (face.eyeR) roundAt(ctx, fig, ELL_EYE_R, face.happy);
  if (face.eyeL) roundAt(ctx, fig, ELL_EYE_L, face.happy);
  if (face.open) roundAt(ctx, fig, ELL_MOUTH, false);
  ctx.lineCap = 'butt';
  if (face.mouth) { lineAt(ctx, fig, MCR, MCC, MOUTH_STROKE); lineAt(ctx, fig, MCC, MCL, MOUTH_STROKE); }
  if (face.browR) lineAt(ctx, fig, B1R, B2R, EYE_STROKE);
  if (face.browL) lineAt(ctx, fig, B1L, B2L, EYE_STROKE);
  ctx.restore();
}
