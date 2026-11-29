// The rift and the other flourishes of the first-load cameo, drawn with Canvas2D from a script frame: the torn space with its glowing edges
// and sparks, the speech bubbles, and the highlight around the logo. Everything is a function of the frame and the time, nothing is kept.
import { LINE1, LINE2, HELLO, type Frame, type Geometry } from './script.ts';

const K = 16; // samples along the rift
// fixed, repeatable noise (a rift is jagged, but it must be the same jagged rift at the same time on every run)
const noise = (seed: number, n: number) => { const out = new Float64Array(n); let a = seed; for (let i = 0; i < n; i++) { a = (a * 1664525 + 1013904223) >>> 0; out[i] = a / 4294967296; } return out; };
const J1 = noise(7, K + 1), J2 = noise(11, K + 1), J3 = noise(13, K + 1), J4 = noise(17, K + 1);
const SPARKS = 14, PA = noise(23, SPARKS), PV = noise(29, SPARKS), PL = noise(31, SPARKS), PF = noise(37, SPARKS), PZ = noise(41, SPARKS);
const LX = new Float64Array(K + 1), RX = new Float64Array(K + 1), Y = new Float64Array(K + 1);
const TAU = Math.PI * 2;
const WIDE = 21; // half-width of the fully open rift, px at scale 1

/** Recomputes the rift's two edges (arrays LX, RX at heights Y) for this frame. */
export function shapeRift(g: Geometry, f: Frame) {
  const { len, open } = f.rift, s = g.scale, mid = g.floor - 72 * s, half = 80 * s * len;
  for (let i = 0; i <= K; i++) {
    const u = i / K, w = Math.pow(Math.sin(Math.PI * u), 0.7) * WIDE * s * open * (0.75 + 0.5 * J1[i]);
    const zig = (J2[i] - 0.5) * 7 * s * (0.4 + 0.6 * len);
    Y[i] = mid - half + 2 * half * u;
    LX[i] = g.rift + zig - w - J3[i] * 2.2 * s;
    RX[i] = g.rift + zig + w + J4[i] * 2.2 * s;
  }
}

/** Clips drawing to everything except the inside and right of the rift, so a figure there seems to be coming out of (or going into) it. */
export function clipOutsideRift(ctx: CanvasRenderingContext2D, g: Geometry, width: number, height: number, x0: number) {
  ctx.beginPath();
  ctx.rect(x0, 0, width, height);
  ctx.moveTo(LX[0], Y[0]);
  for (let i = 1; i <= K; i++) ctx.lineTo(LX[i], Y[i]);
  ctx.lineTo(x0 + width + 40, Y[K]); ctx.lineTo(x0 + width + 40, Y[0]); ctx.closePath();
  ctx.clip('evenodd');
}

function edgePath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(LX[0], Y[0]); for (let i = 1; i <= K; i++) ctx.lineTo(LX[i], Y[i]);
  ctx.moveTo(RX[0], Y[0]); for (let i = 1; i <= K; i++) ctx.lineTo(RX[i], Y[i]);
}

/** The depth behind the tear and the light it spills (drawn under the figure). */
export function drawRiftBack(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame) {
  const { open, len, glow } = f.rift;
  if (len <= 0.01) return;
  const s = g.scale, mid = g.floor - 72 * s;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const spill = ctx.createRadialGradient(g.rift, mid, 4, g.rift, mid, 150 * s);
  spill.addColorStop(0, `rgba(124,199,214,${0.2 * open * glow})`); spill.addColorStop(1, 'rgba(124,199,214,0)');
  ctx.fillStyle = spill; ctx.fillRect(g.rift - 160 * s, mid - 130 * s, 320 * s, 260 * s);
  ctx.restore();
  if (open <= 0.02) return;
  // the void inside: dark, with a faint cool light at the edges
  ctx.beginPath();
  ctx.moveTo(LX[0], Y[0]); for (let i = 1; i <= K; i++) ctx.lineTo(LX[i], Y[i]);
  for (let i = K; i >= 0; i--) ctx.lineTo(RX[i], Y[i]);
  ctx.closePath();
  const void_ = ctx.createLinearGradient(g.rift - WIDE * s, 0, g.rift + WIDE * s, 0);
  void_.addColorStop(0, 'rgba(36,70,84,.96)'); void_.addColorStop(0.5, 'rgba(3,5,9,.98)'); void_.addColorStop(1, 'rgba(36,70,84,.96)');
  ctx.fillStyle = void_; ctx.fill();
}

/** The glowing edges, the cracks running off the tips, and the sparks (drawn over the figure). */
export function drawRiftFront(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number, bursts: readonly number[]) {
  const { len, glow } = f.rift, s = g.scale;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (len > 0.01) {
    // a crack at least, even when the rift is shut
    const cracks = () => {
      edgePath(ctx);
      for (const tip of [0, K]) {
        for (let k = 0; k < 2; k++) {
          const dir = tip === 0 ? -1 : 1, sx = g.rift + (J2[tip] - 0.5) * 7 * s, sy = Y[tip];
          let x = sx, y = sy;
          ctx.moveTo(x, y);
          for (let n = 0; n < 3; n++) { x += (J1[(k * 5 + n * 3 + tip) % K] - 0.5 + (k ? 0.5 : -0.5)) * 12 * s * len; y += dir * 7 * s * len; ctx.lineTo(x, y); }
        }
      }
    };
    cracks(); ctx.strokeStyle = `rgba(124,199,214,${0.13 * glow})`; ctx.lineWidth = 11 * s; ctx.stroke();
    cracks(); ctx.strokeStyle = `rgba(214,180,119,${Math.min(1, 0.5 * glow)})`; ctx.lineWidth = 3.4 * s; ctx.stroke();
    cracks(); ctx.strokeStyle = `rgba(255,246,222,${Math.min(1, 0.95 * glow)})`; ctx.lineWidth = 1.2 * s; ctx.stroke();
  }
  // sparks thrown out of the rift at each burst: a pure function of the time since the burst
  for (const tb of bursts) {
    const tau = t - tb;
    if (tau < 0 || tau > 900) continue;
    for (let i = 0; i < SPARKS; i++) {
      const life = 420 + 480 * PL[i];
      if (tau > life) continue;
      const sec = tau / 1000, a = PA[i] * TAU, v = (60 + 150 * PV[i]) * s;
      const x = g.rift + Math.cos(a) * v * sec, y = g.floor - 72 * s + (PF[i] - 0.5) * 150 * s + Math.sin(a) * v * sec * 0.6 + 260 * s * sec * sec;
      const size = (1.6 + 2.2 * PZ[i]) * s, fade = 1 - tau / life;
      ctx.fillStyle = i % 3 ? `rgba(214,180,119,${0.9 * fade})` : `rgba(160,225,236,${0.9 * fade})`;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + sec * 6); ctx.fillRect(-size, -size / 2, size * 2, size); ctx.restore();
    }
  }
  ctx.restore();
}

const FONT = '500 12.5px "JetBrains Mono Variable", ui-monospace, "SFMono-Regular", Menlo, monospace';
let widths: { hello: number; box: number } | undefined;
function measure(ctx: CanvasRenderingContext2D) {
  if (!widths) { ctx.font = FONT; widths = { hello: ctx.measureText(HELLO).width, box: Math.max(ctx.measureText(LINE1).width, ctx.measureText(LINE2).width) }; }
  return widths;
}

/** The speech bubble beside the dummy's head, its text typed out as the script says. */
export function drawCaption(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, canvasLeft: number, canvasWidth: number) {
  const c = f.caption;
  if (c.id === 0 || c.alpha <= 0.01) return;
  const s = g.scale, m = measure(ctx), two = c.id === 2, textW = two ? m.box : m.hello;
  const padX = 11, boxW = textW + padX * 2, lineH = 17, boxH = (two ? lineH * 2 : lineH) + 14;
  const head = g.floor - 98 * s, side = two ? 1 : -1;
  let left = side > 0 ? f.x + 32 * s : f.x - 32 * s - boxW;
  left = Math.min(Math.max(left, canvasLeft + 6), canvasLeft + canvasWidth - boxW - 6);
  const top = Math.max(g.minTop, head - boxH / 2);
  ctx.save();
  ctx.globalAlpha = c.alpha;
  ctx.beginPath(); ctx.roundRect(left, top, boxW, boxH, 9);
  ctx.fillStyle = 'rgba(13,17,23,.94)'; ctx.fill(); ctx.strokeStyle = '#30363d'; ctx.lineWidth = 1; ctx.stroke();
  // the tail, toward the dummy's head
  const tx = side > 0 ? left : left + boxW, ty = Math.min(top + boxH - 10, Math.max(top + 10, head));
  ctx.beginPath(); ctx.moveTo(tx, ty - 5); ctx.lineTo(tx + side * -6, ty); ctx.lineTo(tx, ty + 5);
  ctx.fillStyle = 'rgba(13,17,23,.94)'; ctx.fill(); ctx.strokeStyle = '#30363d'; ctx.stroke();
  ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e6edf3';
  if (two) {
    ctx.fillText(LINE1.slice(0, c.chars1), left + padX, top + 7 + lineH / 2);
    ctx.fillStyle = '#d6b477'; ctx.fillText(LINE2.slice(0, c.chars2), left + padX, top + 7 + lineH * 1.5);
  } else ctx.fillText(HELLO.slice(0, c.chars1), left + padX, top + 7 + lineH / 2);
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
