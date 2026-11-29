// The rift and the other flourishes of the first-load cameo, drawn with Canvas2D from a script frame: the torn space with its glowing edges
// and sparks, the speech bubbles, and the highlight around the logo. Everything is a function of the frame and the time, nothing is kept.
import { LINE1, LINE2, HELLO, type Frame, type Geometry } from './script.ts';

const K = 16; // samples along the rift
// fixed, repeatable noise (a rift is jagged, but it must be the same jagged rift at the same time on every run)
const noise = (seed: number, n: number) => { const out = new Float64Array(n); let a = seed; for (let i = 0; i < n; i++) { a = (a * 1664525 + 1013904223) >>> 0; out[i] = a / 4294967296; } return out; };
const J1 = noise(7, K + 1), J2 = noise(11, K + 1), J3 = noise(13, K + 1), J4 = noise(17, K + 1);
const MOTES = 7, SPARKS = 14, PA = noise(23, SPARKS), PV = noise(29, SPARKS), PL = noise(31, SPARKS), PF = noise(37, SPARKS), PZ = noise(41, SPARKS);
const LX = new Float64Array(K + 1), RX = new Float64Array(K + 1), Y = new Float64Array(K + 1);
const TAU = Math.PI * 2;
const WIDE = 14; // half-width of the fully open rift, px

/** The rift stands in the header bar: from just under its top edge to just above its bottom edge. */
const span = (g: Geometry) => { const top = 2, bottom = g.headerBottom - 2; return { mid: (top + bottom) / 2, half: (bottom - top) / 2 }; };

/** How the glow of an open rift breathes and flickers over time (about 1 +- 0.15). */
const flicker = (t: number) => 1 + 0.1 * Math.sin(t * 0.0071) + 0.05 * Math.sin(t * 0.0173 + 1.3) + 0.03 * Math.sin(t * 0.031 + 0.4);

/** Recomputes the rift's two edges (arrays LX, RX at heights Y) for this frame; they shimmer a little all the time (well under a px). */
export function shapeRift(g: Geometry, f: Frame, t: number) {
  const { len, open } = f.rift, { mid, half: full } = span(g), half = full * len;
  for (let i = 0; i <= K; i++) {
    const u = i / K, w = Math.pow(Math.sin(Math.PI * u), 0.45) * WIDE * open * (0.75 + 0.5 * J1[i]);
    const zig = (J2[i] - 0.5) * 3.6 * (0.4 + 0.6 * len) + 0.45 * Math.sin(t * 0.0042 + i * 0.9);
    Y[i] = mid - half + 2 * half * u;
    LX[i] = g.rift + zig - w - J3[i] * 1.1 + 0.4 * Math.sin(t * 0.0061 + i * 1.7);
    RX[i] = g.rift + zig + w + J4[i] * 1.1 + 0.4 * Math.sin(t * 0.0053 + i * 1.3 + 2);
  }
}

function edgePath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(LX[0], Y[0]); for (let i = 1; i <= K; i++) ctx.lineTo(LX[i], Y[i]);
  ctx.moveTo(RX[0], Y[0]); for (let i = 1; i <= K; i++) ctx.lineTo(RX[i], Y[i]);
}

/** The depth behind the tear and the light it spills (drawn under the dummy). */
export function drawRiftBack(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number) {
  const { open, len } = f.rift, glow = f.rift.glow * flicker(t);
  if (len <= 0.01) return;
  const { mid } = span(g);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const spill = ctx.createRadialGradient(g.rift, mid, 2, g.rift, mid, 64);
  spill.addColorStop(0, `rgba(124,199,214,${0.2 * open * glow})`); spill.addColorStop(1, 'rgba(124,199,214,0)');
  ctx.fillStyle = spill; ctx.fillRect(g.rift - 66, mid - 66, 132, 132);
  ctx.restore();
  if (open <= 0.02) return;
  // the void inside: dark, with a faint cool light at the edges
  ctx.beginPath();
  ctx.moveTo(LX[0], Y[0]); for (let i = 1; i <= K; i++) ctx.lineTo(LX[i], Y[i]);
  for (let i = K; i >= 0; i--) ctx.lineTo(RX[i], Y[i]);
  ctx.closePath();
  const inside = ctx.createLinearGradient(g.rift - WIDE, 0, g.rift + WIDE, 0);
  inside.addColorStop(0, 'rgba(36,70,84,.96)'); inside.addColorStop(0.5, 'rgba(3,5,9,.98)'); inside.addColorStop(1, 'rgba(36,70,84,.96)');
  ctx.fillStyle = inside; ctx.fill();
}

/** The glowing edges and the cracks running off the tips (drawn under the dummy: it steps over them, they never cross it). */
export function drawRiftEdges(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number) {
  const { len } = f.rift, glow = f.rift.glow * flicker(t);
  if (len <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // a crack at least, even when the rift is shut
  const cracks = () => {
    edgePath(ctx);
    for (const tip of [0, K]) {
      for (let k = 0; k < 2; k++) {
        const dir = tip === 0 ? -1 : 1, sx = g.rift + (J2[tip] - 0.5) * 3.6, sy = Y[tip];
        let x = sx, y = sy;
        ctx.moveTo(x, y);
        for (let n = 0; n < 3; n++) { x += (J1[(k * 5 + n * 3 + tip) % K] - 0.5 + (k ? 0.5 : -0.5)) * 3.6 * len; y += dir * 1.5 * len; ctx.lineTo(x, y); }
      }
    }
  };
  cracks(); ctx.strokeStyle = `rgba(124,199,214,${0.13 * glow})`; ctx.lineWidth = 4; ctx.stroke();
  cracks(); ctx.strokeStyle = `rgba(214,180,119,${Math.min(1, 0.5 * glow)})`; ctx.lineWidth = 1.4; ctx.stroke();
  cracks(); ctx.strokeStyle = `rgba(255,246,222,${Math.min(1, 0.9 * glow)})`; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.restore();
}

/** Sparks thrown out of the rift at each burst: a pure function of the time since the burst. */
export function drawSparks(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, t: number, bursts: readonly number[]) {
  const { mid, half } = span(g);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // a few motes always drifting up off the rim of an open rift: each loops with its own period, rising a few px and fading
  if (f.rift.open > 0.15 && f.rift.len > 0.9) {
    for (let i = 0; i < MOTES; i++) {
      const period = 1500 + 1700 * PL[i], u = ((t + PF[i] * period * 3) % period) / period, side = PA[i] < 0.5 ? -1 : 1;
      const x = g.rift + side * (WIDE * f.rift.open * (0.5 + 0.5 * PV[i]) + 0.8) + Math.sin(u * 6 + i) * 1.1, y = mid + (PZ[i] - 0.5) * 1.6 * half - u * 9;
      ctx.fillStyle = i % 2 ? `rgba(214,180,119,${0.7 * Math.sin(u * Math.PI)})` : `rgba(160,225,236,${0.7 * Math.sin(u * Math.PI)})`;
      ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
    }
  }
  for (const tb of bursts) {
    const tau = t - tb;
    if (tau < 0 || tau > 900) continue;
    for (let i = 0; i < SPARKS; i++) {
      const life = 420 + 480 * PL[i];
      if (tau > life) continue;
      const sec = tau / 1000, a = PA[i] * TAU, v = 28 + 70 * PV[i];
      const x = g.rift + Math.cos(a) * v * sec, y = mid + (PF[i] - 0.5) * 2 * half + Math.sin(a) * v * sec * 0.6 + 110 * sec * sec;
      const size = 0.8 + 1.1 * PZ[i], fade = 1 - tau / life;
      ctx.fillStyle = i % 3 ? `rgba(214,180,119,${0.9 * fade})` : `rgba(160,225,236,${0.9 * fade})`;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + sec * 6); ctx.fillRect(-size, -size / 2, size * 2, size); ctx.restore();
    }
  }
  ctx.restore();
  void f;
}

const font = (compact: boolean) => `500 ${compact ? 11.5 : 12.5}px "JetBrains Mono Variable", ui-monospace, "SFMono-Regular", Menlo, monospace`;
const widths = new Map<boolean, { hello: number; box: number }>();
function measure(ctx: CanvasRenderingContext2D, compact: boolean) {
  let w = widths.get(compact);
  if (!w) { ctx.font = font(compact); w = { hello: ctx.measureText(HELLO).width, box: Math.max(ctx.measureText(LINE1).width, ctx.measureText(LINE2).width) }; widths.set(compact, w); }
  return w;
}

/** The speech bubble hanging under the header, its tail up to the dummy, its text typed out as the script says. */
export function drawCaption(ctx: CanvasRenderingContext2D, g: Geometry, f: Frame, canvasLeft: number, canvasWidth: number) {
  const c = f.caption;
  if (c.id === 0 || c.alpha <= 0.01) return;
  const m = measure(ctx, g.compact), two = c.id === 2, textW = two ? m.box : m.hello;
  const padX = g.compact ? 9 : 11, boxW = textW + padX * 2, lineH = g.compact ? 14 : 17, padY = g.compact ? 5 : 7, boxH = (two ? lineH * 2 : lineH) + padY * 2;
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
  if (two) {
    ctx.fillText(LINE1.slice(0, c.chars1), left + padX, top + padY + lineH / 2);
    ctx.fillStyle = '#d6b477'; ctx.fillText(LINE2.slice(0, c.chars2), left + padX, top + padY + lineH * 1.5);
  } else ctx.fillText(HELLO.slice(0, c.chars1), left + padX, top + padY + lineH / 2);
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
