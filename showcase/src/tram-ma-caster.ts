// SPDX-License-Identifier: MIT
import { smoothUnit, TRAM_MA_HANDOFF_MS } from '../../runtime/src/tram-ma-cadence';
import { CALM, HF, HL, HR, FL, FR, IDLE, look, pose } from './stick-core';

const SPREAD = pose(0, 0, 49, -3, 0, -2, 0, 1, 43, 94, 1, -43, 68, -8, 9, 2, 5, -10, 0);
const GUIDE = pose(1, 0, 47, 9, 0, 3, 0, 40, 10, 92, 40, -10, 87, -10, 9, 3, 2, -10, 0);
const FOCUS = look(.28, -.32, -.32, .72, .72, 0, -.09, 0, .16, -.08);

export function sampleTramMaCaster(body: Float64Array, face: Float64Array, ms: number, heading = 45): void {
  const spread = smoothUnit((ms - 260) / 600);
  const guide = smoothUnit((ms - TRAM_MA_HANDOFF_MS + 110) / 360);
  const recovery = smoothUnit((ms - 2810) / 690);
  for (let i = 0; i < body.length; i++) {
    const rise = IDLE[i] + (SPREAD[i] - IDLE[i]) * spread;
    const aim = rise + (GUIDE[i] - rise) * guide;
    body[i] = aim + (IDLE[i] - aim) * recovery;
  }
  // Compensate for foreshortening while the arms are spread. By definition
  // the approved 45-degree pose is unchanged; the cue works in every yaw.
  const correction = (Math.cos(heading * Math.PI / 180) / Math.SQRT1_2 - 1) * 13 * spread * (1 - guide) * (1 - recovery);
  body[HR + 2] += correction; body[HL + 2] -= correction;
  // Keep the apex poised rather than completely static; no recurring bob once grounded.
  const suspended = spread * (1 - recovery), breathe = Math.sin(ms * .004);
  body[HF] += .8 * breathe * suspended;
  body[HR + 2] += 1.5 * breathe * suspended;
  body[HL + 2] -= 1.2 * breathe * suspended;
  body[FR + 2] += .7 * (1 + breathe) * suspended;
  body[FL + 2] += .6 * (1 - breathe) * suspended;
  for (let i = 0; i < face.length; i++) face[i] = CALM[i] + (FOCUS[i] - CALM[i]) * suspended;
}
