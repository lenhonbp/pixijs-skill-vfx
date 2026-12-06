// SPDX-License-Identifier: MIT
export const TEXTURE_LIMIT_BYTES = 45 * 1024 * 1024;
export const ALLOCATION_LIMIT = .5;
export const ONSET_TOLERANCE_MS = 5;
export const HOLE_MS = 1e-3;
export type Gate = 'pass' | 'fail' | 'unverified';
export type HoldTier = 'light' | 'heavy' | 'ultimate';
export const HOLD_RANGES = {
  light: { minMs: 40, maxMs: 60, presetMs: 50 },
  heavy: { minMs: 80, maxMs: 110, presetMs: 95 },
  ultimate: { minMs: 120, maxMs: 250, presetMs: 150 },
} as const;
export function holdTier(ms: number): HoldTier | undefined {
  if (ms >= 40 && ms <= 60) return 'light';
  if (ms >= 80 && ms <= 110) return 'heavy';
  if (ms >= 120 && ms <= 250) return 'ultimate';
}
export function textureGate(bytes: number | undefined): Gate {
  return bytes === undefined || !Number.isSafeInteger(bytes) || bytes <= 0 ? 'unverified'
    : bytes < TEXTURE_LIMIT_BYTES ? 'pass' : 'fail';
}
export function strictErrorGate(error: number | undefined, limit: number): Gate {
  return error === undefined || !Number.isFinite(error) ? 'unverified'
    : Math.abs(error) < limit ? 'pass' : 'fail';
}
