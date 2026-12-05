// SPDX-License-Identifier: MIT
import { CALM, FL, FR, HF, HL, HR, LF, PH, PF, PR, RELAXED, TW, look, pose } from './stick-core';

const STAGGER = pose(-5, 3, 29, -11, 14, -7, -.30, 14, 24, 63, 10, -9, 56, 0, 9, 0, 0, -9, 0);
const GUARD = pose(0, 0, 49, 4, 0, 1, .09, 13, 12, 71, 9, -12, 65, 0, 9, 0, 0, -9, 0);
const PAIN = look(.60, -.6, -.6, .30, .34, 0, -.68, 0, .64, .34);
export const TRAM_MA_STEP_BACK = 24;

function eased(u: number): number {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
}

/** Preview-only reaction. Pose stays anchored to the initial ground point;
 * each ankle has its own contact window (never translate a planted foot). */
export function sampleTramMaReceiver(p: Float64Array, expression: Float64Array, ms: number, contact: number, release: number): number {
  if (ms < contact) { p.set(GUARD); expression.set(CALM); return 0; }
  const age = Math.max(0, ms - release);
  const stand = eased((age - 186) / 391);
  const shift = -20 * eased(age / 398);
  for (let i = 0; i < p.length; i++) p[i] = STAGGER[i] + (RELAXED[i] - STAGGER[i]) * stand;
  p[PF] += shift; p[HR] += shift; p[HL] += shift;
  const right = eased((age - 28) / 186), left = eased((age - 278) / 156);
  p[FR] = -TRAM_MA_STEP_BACK * right;
  p[FL] = -17 * left;
  p[FR + 2] = 6.5 * Math.sin(Math.PI * right);
  p[FL + 2] = 4.5 * Math.sin(Math.PI * left);
  // Push off the lead leg until the rear step lands, then settle over it.
  p[PH] -= 2.8 * Math.sin(Math.PI * eased(age / 235));
  p[PR] += 3 * Math.sin(Math.PI * eased(age / 412));
  const brace = Math.sin(Math.PI * eased(age / 300));
  p[LF] += 2 * brace; p[HF] += 1.8 * brace; p[TW] -= .22 * brace;
  const faceEase = eased((age - 100) / 465);
  for (let i = 0; i < expression.length; i++) expression[i] = PAIN[i] + (CALM[i] - PAIN[i]) * faceEase;
  return shift;
}
