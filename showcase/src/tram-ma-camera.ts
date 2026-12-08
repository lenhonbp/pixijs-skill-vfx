// SPDX-License-Identifier: MIT
// Showcase framing only. All coordinates below are in the already projected
// Pixi stage; camera motion is a uniform zoom/pan, never an art-space squish.
type XY = { x: number; y: number };
type Shot = { x: number; top: number; bottom: number };

function ease(t: number, from: number, to: number): number {
  const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Fit the three authored compositions to the actual panel aspect. Shot transitions
 * use the cast clock, not frame delta, and reach the contact pose before hit-stop. */
export function sampleTramMaCamera(
  out: Shot, caster: XY, target: XY, aspect: number, ms: number,
  launch: number, contact: number, release: number,
): void {
  const fx = caster.x, fy = caster.y, tx = target.x, ty = target.y;
  const windX = mix(fx, tx, .23), windY = fy - 102.5, windH = 493;
  const riseX = (Math.min(fx - 110, tx - 166) + Math.max(fx + 110, tx + 166)) / 2;
  const riseTop = Math.min(fy - 355, ty - 458), riseBase = Math.max(fy + 145, ty + 130);
  const riseY = (riseTop + riseBase) / 2, riseH = riseBase - riseTop;

  // Pad the world-space shockwave and both actors separately. At horizontal
  // headings the caster can be farther from the impact than its furthest ring.
  const hitL = Math.min(fx - 59, tx - 246), hitR = Math.max(fx + 59, tx + 246);
  const hitX = (hitL + hitR) / 2;
  const hitTop = Math.min(ty - 274, fy - 142), hitBase = Math.max(ty + 151, fy + 48);
  const hitY = (hitTop + hitBase) / 2, hitH = Math.max(hitBase - hitTop, (hitR - hitL) / aspect);
  const settleL = Math.min(fx - 52, tx - 199), settleR = Math.max(fx + 52, tx + 199);
  const settleX = (settleL + settleR) / 2;
  const settleTop = Math.min(ty - 206, fy - 137), settleBase = Math.max(ty + 154, fy + 50);
  const settleY = (settleTop + settleBase) / 2, settleH = Math.max(settleBase - settleTop, (settleR - settleL) / aspect);

  const rise = ease(ms, launch - 340, launch + 410);
  const fall = ease(ms, contact - 594, contact - 67);
  const close = ease(ms, release + 910, release + 1590);
  const x = mix(mix(mix(windX, riseX, rise), hitX, fall), settleX, close);
  const y = mix(mix(mix(windY, riseY, rise), hitY, fall), settleY, close);
  const h = mix(mix(mix(windH, riseH, rise), hitH, fall), settleH, close);
  out.x = x; out.top = y - h / 2; out.bottom = y + h / 2;
}
