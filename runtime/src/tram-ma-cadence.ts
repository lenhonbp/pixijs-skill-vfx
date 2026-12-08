// SPDX-License-Identifier: MIT
export const TRAM_MA_HANDOFF_MS = 1400;

export function smoothUnit(value: number): number {
  const u = Math.min(1, Math.max(0, value));
  return u * u * (3 - 2 * u);
}

/** Native-pixel lift of the optional articulated preview caster. Shared with
 * the casting orbit so it rises with the caster, not as an independent layer. */
export function tramMaCasterLift(ms: number): number {
  return 39 * smoothUnit((ms - 240) / 780) * (1 - smoothUnit((ms - 2210) / 1290));
}
