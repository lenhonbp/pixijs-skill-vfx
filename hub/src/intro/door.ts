// The door and the other flourishes of the first-load cameo, drawn with Canvas2D from a script frame: a small door in the header (frame, lit
// doorway, a leaf hinged on its right that swings toward the viewer, light spilling onto the floor, dust in the light), the speech bubbles,
// and the highlight around the logo. Everything is a function of the frame and the time, nothing is kept.
import { FLOOR_DEPTH, LINE1, LINE2, SQUASH, type Frame, type Geometry } from './script.ts';

const noise = (seed: number, n: number) => { const out = new Float64Array(n); let a = seed; for (let i = 0; i < n; i++) { a = (a * 1664525 + 1013904223) >>> 0; out[i] = a / 4294967296; } return out; };
const MOTES = 8, PUFFS = 14, MA = noise(5, MOTES), MB = noise(9, MOTES), MC = noise(15, MOTES), MD = noise(19, MOTES);
const PA = noise(23, PUFFS), PV = noise(29, PUFFS), PL = noise(31, PUFFS), PF = noise(37, PUFFS), PZ = noise(41, PUFFS);
const TAU = Math.PI * 2;
const W = 26, H = 44;                       // the doorway: width and height in px (the header is 57 px, the dummy 43)
const FRAME = 2.4;                          // thickness of the frame
const SWING = 100 * Math.PI / 180;          // how far the leaf swings when wide open

/** How the light of an open door breathes and flickers over time (about 1 +- 0.15). */
const flicker = (t: number) => 1 + 0.08 * Math.sin(t * 0.0071) + 0.04 * Math.sin(t * 0.0173 + 1.3) + 0.03 * Math.sin(t * 0.031 + 0.4);

/** The doorway stands on the back of the floor, where the dummy comes from. */
const base = (g: Geometry) => g.floor - FLOOR_DEPTH;

/** The frame, the lit doorway and the light spilled on the floor (drawn under the dummy). */
export function drawDoorBack(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number) {
  const { rise, open } = f.door, glow = f.door.glow * flicker(t);
  if (rise <= 0.01) return;
  const cx = g.door, b = base(g), top = b - H, l = cx - W / 2, r = cx + W / 2;
  ctx.save();
  ctx.globalAlpha = Math.min(1, rise * 1.4);
  ctx.translate(cx, b); ctx.scale(1, rise); ctx.translate(-cx, -b); // the door rises out of the floor into place
  // the doorway: dark, then lit from inside as the leaf swings away
  ctx.fillStyle = '#080b10'; ctx.fillRect(l, top, W, H);
  if (open > 0.01) {
    const a = Math.min(1, open * 1.6) * glow;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lit = ctx.createLinearGradient(0, top, 0, b);
    lit.addColorStop(0, `rgba(255,232,180,${0.5 * a})`); lit.addColorStop(1, `rgba(214,180,119,${0.14 * a})`);
    ctx.fillStyle = lit; ctx.fillRect(l, top, W, H);
    const shaft = ctx.createLinearGradient(l, 0, r, 0);
    shaft.addColorStop(0, 'rgba(255,240,210,0)'); shaft.addColorStop(0.55, `rgba(255,240,210,${0.18 * a})`); shaft.addColorStop(1, 'rgba(255,240,210,0)');
    ctx.fillStyle = shaft; ctx.fillRect(l, top, W, H);
    ctx.restore();
  }
  // the frame: two jambs and a lintel, with a thin gold edge
  ctx.fillStyle = '#2a3038'; ctx.fillRect(l - FRAME, top - FRAME, FRAME, H + FRAME); ctx.fillRect(r, top - FRAME, FRAME, H + FRAME); ctx.fillRect(l - FRAME, top - FRAME, W + FRAME * 2, FRAME);
  ctx.strokeStyle = `rgba(214,180,119,${0.55 + 0.25 * Math.min(1, open)})`; ctx.lineWidth = 0.8; ctx.strokeRect(l - FRAME - 0.4, top - FRAME - 0.4, W + FRAME * 2 + 0.8, H + FRAME + 0.4);
  // a threshold stone
  ctx.fillStyle = '#39414b'; ctx.fillRect(l - FRAME, b - 0.5, W + FRAME * 2, 2);
  ctx.restore();
  // light spilled on the floor in front of an open door: a fan toward the viewer, fading out
  if (open > 0.05) {
    const a = Math.min(1, open * 1.4) * glow;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const spill = ctx.createLinearGradient(0, b, 0, b + FLOOR_DEPTH + 4);
    spill.addColorStop(0, `rgba(255,226,160,${0.32 * a})`); spill.addColorStop(1, 'rgba(255,226,160,0)');
    ctx.fillStyle = spill;
    ctx.beginPath(); ctx.moveTo(l, b); ctx.lineTo(r, b); ctx.lineTo(r + 16, b + FLOOR_DEPTH + 4); ctx.lineTo(l - 16, b + FLOOR_DEPTH + 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/**
 * The door's leaf, hinged on the right jamb, swinging toward the viewer (drawn over the dummy, which stands in the doorway behind it and walks out on
 * its left): shut it covers the doorway, wide open it is a slab hanging toward the viewer on the right.
 */
export function drawDoorLeaf(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number) {
  const { rise, open } = f.door, glow = f.door.glow * flicker(t);
  if (rise <= 0.01) return;
  const cx = g.door, b = base(g), top = b - H, hinge = cx + W / 2, theta = open * SWING;
  const free = hinge - W * Math.cos(theta), down = W * Math.sin(theta) * SQUASH; // the free edge: toward the hinge side as it swings out, and toward the viewer
  ctx.save();
  ctx.globalAlpha = Math.min(1, rise * 1.4);
  ctx.translate(cx, b); ctx.scale(1, rise); ctx.translate(-cx, -b);
  const wood = ctx.createLinearGradient(Math.min(hinge, free), 0, Math.max(hinge, free), 0);
  wood.addColorStop(0, '#2b323b'); wood.addColorStop(1, open > 0.5 ? '#3d4651' : '#353d47');
  ctx.fillStyle = wood;
  ctx.beginPath(); ctx.moveTo(hinge, top); ctx.lineTo(free, top + down); ctx.lineTo(free, b + down); ctx.lineTo(hinge, b); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `rgba(214,180,119,${0.45 * Math.min(1, 0.5 + glow * 0.4)})`; ctx.lineWidth = 0.8; ctx.stroke();
  // two panels on the leaf and the knob on its free edge
  const panel = (y0: number, y1: number) => {
    const k0 = 0.18, k1 = 0.82; // inset along the leaf
    const xa = hinge + (free - hinge) * k0, xb = hinge + (free - hinge) * k1, da = down * k0, db = down * k1;
    ctx.beginPath(); ctx.moveTo(xa, y0 + da); ctx.lineTo(xb, y0 + db); ctx.lineTo(xb, y1 + db); ctx.lineTo(xa, y1 + da); ctx.closePath(); ctx.stroke();
  };
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 0.7;
  panel(top + 4, top + H * 0.42); panel(top + H * 0.5, b - 4);
  ctx.fillStyle = '#d6b477'; ctx.beginPath(); ctx.arc(free + (hinge - free) * 0.1, top + H * 0.55 + down, 1.2, 0, TAU); ctx.fill();
  ctx.restore();
}

/** Dust motes drifting up in the light of an open door, and the puffs of light and dust at each burst (a pure function of the time). */
export function drawMotes(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number, bursts: readonly number[]) {
  const { open, rise } = f.door, cx = g.door, b = base(g), top = b - H;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // a few specks always drifting up through the light of an open door, each looping with its own period
  if (open > 0.15 && rise > 0.9) {
    for (let i = 0; i < MOTES; i++) {
      const period = 2200 + 2200 * MC[i], u = ((t + MD[i] * period * 3) % period) / period, x = cx + (MA[i] - 0.5) * (W - 6) + Math.sin(u * 5 + i) * 1.3, y = b - 4 - u * (H - 8);
      ctx.fillStyle = `rgba(255,236,190,${0.75 * Math.sin(u * Math.PI) * Math.min(1, open)})`;
      ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
    }
  }
  // puffs thrown out of the doorway at each burst
  for (const tb of bursts) {
    const tau = t - tb;
    if (tau < 0 || tau > 900) continue;
    for (let i = 0; i < PUFFS; i++) {
      const life = 420 + 480 * PL[i];
      if (tau > life) continue;
      const sec = tau / 1000, a = PA[i] * TAU, v = 22 + 52 * PV[i];
      const x = cx + Math.cos(a) * v * sec + (PF[i] - 0.5) * W * 0.6, y = top + H * (0.35 + 0.6 * PF[i]) + Math.sin(a) * v * sec * 0.5 + 60 * sec * sec;
      const size = 0.8 + 1.1 * PZ[i], fade = 1 - tau / life;
      ctx.fillStyle = i % 3 ? `rgba(255,226,160,${0.8 * fade})` : `rgba(255,255,255,${0.7 * fade})`;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  }
  ctx.restore();
}

const font = (compact: boolean) => `500 ${compact ? 11.5 : 12.5}px "JetBrains Mono Variable", ui-monospace, "SFMono-Regular", Menlo, monospace`;
const widths = new Map<boolean, number>();
function measure(ctx: CanvasRenderingContext2D, compact: boolean) {
  let w = widths.get(compact);
  if (w === undefined) { ctx.font = font(compact); w = Math.max(ctx.measureText(LINE1).width, ctx.measureText(LINE2).width); widths.set(compact, w); }
  return w;
}

/** The speech bubble hanging under the header, its tail up to the dummy, its text typed out as the script says. */
export function drawCaption(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, canvasLeft: number, canvasWidth: number) {
  const c = f.caption;
  if (c.id === 0 || c.alpha <= 0.01) return;
  const textW = measure(ctx, g.compact);
  const padX = g.compact ? 9 : 11, boxW = textW + padX * 2, lineH = g.compact ? 14 : 17, padY = g.compact ? 5 : 7, boxH = lineH * 2 + padY * 2;
  const top = g.headerBottom + (g.compact ? 7 : 9);
  const left = Math.min(Math.max(f.x - 22, canvasLeft + 4), canvasLeft + canvasWidth - boxW - 4);
  const tx = Math.min(Math.max(f.x, left + 14), left + boxW - 14);
  ctx.save();
  ctx.globalAlpha = c.alpha;
  ctx.beginPath(); ctx.roundRect(left, top, boxW, boxH, 8);
  ctx.fillStyle = 'rgba(13,17,23,.95)'; ctx.fill(); ctx.strokeStyle = '#30363d'; ctx.lineWidth = 1; ctx.stroke();
  // the tail, up toward the dummy
  ctx.beginPath(); ctx.moveTo(tx - 5, top + 0.5); ctx.lineTo(tx, top - 6); ctx.lineTo(tx + 5, top + 0.5);
  ctx.fillStyle = 'rgba(13,17,23,.95)'; ctx.fill(); ctx.strokeStyle = '#30363d'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx - 4, top + 0.5); ctx.lineTo(tx + 4, top + 0.5); ctx.strokeStyle = 'rgba(13,17,23,.95)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = font(g.compact); ctx.textBaseline = 'middle'; ctx.fillStyle = '#e6edf3';
  ctx.fillText(LINE1.slice(0, c.chars1), left + padX, top + padY + lineH / 2);
  ctx.fillStyle = '#d6b477'; ctx.fillText(LINE2.slice(0, c.chars2), left + padX, top + padY + lineH * 1.5);
  ctx.restore();
}

/** A cheap deterministic hash of a number to 0..1, so the noise is the same for the same moment however it is reached. */
const hash = (n: number) => { let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b; x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x = Math.imul(x ^ (x >>> 12), 0x297a2d39); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; };

/** The flicker of a picture losing its signal: how much to dim the soft logo at this moment (0 steady .. 1 a deep drop), changing about 16 times a second. */
export function staticDip(t: number): number {
  const step = Math.floor(t / 60), h = hash(step * 7 + 3);
  return h > 0.82 ? 0.35 + 0.65 * hash(step * 13 + 5) : h > 0.55 ? 0.12 : 0;
}

/**
 * The logo while it is out of focus: television snow, scan lines and a slow bright roll over it, so it reads as a picture that is deliberately
 * losing its signal and not as a page that has not finished loading. The soft logo underneath is the real link; this is only paint over it.
 * `b` is the blur (0..1) and drives how much there is; it is neutral grey and white, so the gold of the logo and of the frame is untouched.
 */
export function drawStatic(ctx: CanvasRenderingContext2D, g: Geometry, b: number, t: number) {
  if (b < 0.03) return;
  const { left, top, right, bottom } = g.logo, pad = 4, x0 = left - pad, y0 = top - pad, w = right - left + pad * 2, h = bottom - top + pad * 2;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 6); ctx.clip();
  // scan lines: a dark line every third pixel, drifting down slowly
  const drift = (t / 40) % 3;
  ctx.fillStyle = `rgba(0,0,0,${0.26 * b})`;
  for (let y = y0 - 3 + drift; y < y0 + h; y += 3) ctx.fillRect(x0, y, w, 1);
  // snow: single pixels and short horizontal streaks, a new scatter about 22 times a second
  const frame = Math.floor(t / 45), count = Math.round(w * h * 0.04 * b);
  for (let i = 0; i < count; i++) {
    const r = hash(frame * 4099 + i * 3 + 1), px = x0 + hash(frame * 811 + i * 5 + 2) * w, py = y0 + hash(frame * 977 + i * 7 + 4) * h, tone = hash(frame * 31 + i * 11 + 6);
    ctx.fillStyle = tone > 0.5 ? `rgba(235,238,242,${(0.3 + 0.5 * r) * b})` : tone > 0.2 ? `rgba(150,158,168,${(0.3 + 0.4 * r) * b})` : `rgba(0,0,0,${(0.4 + 0.4 * r) * b})`;
    ctx.fillRect(Math.floor(px), Math.floor(py), r > 0.8 ? 3 + Math.floor(r * 4) : 1, 1);
  }
  // a slow bright band rolling down through it, and now and then a thin tear
  const roll = ((t / 1100) % 1) * (h + 18) - 9;
  const band = ctx.createLinearGradient(0, y0 + roll - 7, 0, y0 + roll + 7);
  band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, `rgba(255,255,255,${0.16 * b})`); band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band; ctx.fillRect(x0, y0 + roll - 7, w, 14);
  const tear = hash(Math.floor(t / 130) * 17 + 9);
  if (tear > 0.86) { ctx.fillStyle = `rgba(255,255,255,${0.35 * b})`; ctx.fillRect(x0, y0 + Math.floor(hash(Math.floor(t / 130) * 5 + 1) * h), w, 1); }
  ctx.restore();
}

/** The flash as the logo snaps into focus: a warm white wash over it that is gone in a fifth of a second. */
export function drawFlash(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame) {
  if (f.flash <= 0.01) return;
  const { left, top, right, bottom } = g.logo;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath(); ctx.roundRect(left - 5, top - 5, right - left + 10, bottom - top + 10, 8);
  ctx.fillStyle = `rgba(255,248,232,${0.5 * f.flash})`; ctx.fill();
  ctx.restore();
}

/** A gold outline spreading out from the logo lockup: "this is what I am showing you". */
export function drawPulse(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame) {
  if (f.pulse < 0) return;
  const { left, top, right, bottom } = g.logo, fade = 1 - f.pulse;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const lag of [0, 0.22]) {
    const p = f.pulse - lag;
    if (p < 0 || p > 1) continue;
    const gr = 3 + 14 * (1 - Math.pow(1 - p, 2));
    ctx.beginPath(); ctx.roundRect(left - gr, top - gr, right - left + gr * 2, bottom - top + gr * 2, 10 + gr * 0.4);
    ctx.strokeStyle = `rgba(214,180,119,${0.75 * (1 - p)})`; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.beginPath(); ctx.roundRect(left - 4, top - 4, right - left + 8, bottom - top + 8, 9);
  ctx.fillStyle = `rgba(214,180,119,${0.12 * fade})`; ctx.fill();
  ctx.restore();
}
