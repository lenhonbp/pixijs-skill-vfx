// SPDX-License-Identifier: MIT
import {
  INK_A15_SUBMIT_AFTER_OUTPUT_MS, SFX_MAX_ONSET_TOLERANCE_MS, triggerAudioTimestampMs,
} from '../../runtime/src/sfx-pool';

export const TRAM_APPROVED_HOLD_MS = 4 * 1000 / 30;
export const TRAM_APPROVED_CONTACT_MS = 118 * 1000 / 30;
export const TRAM_APPROVED_RELEASE_MS = 122 * 1000 / 30;
export const TRAM_STEM_SAMPLE_RATE = 48000;
export const TRAM_STEM_CONTACT_FRAME = 188800;
export const TRAM_STEM_SYNC_ANCHOR_MS = TRAM_STEM_CONTACT_FRAME * 1000 / TRAM_STEM_SAMPLE_RATE;

export const STUDIO_HIT_STOP_PRESETS = {
  light: { ms: 50, minMs: 40, maxMs: 60 },
  heavy: { ms: 95, minMs: 80, maxMs: 110 },
  ultimate: { ms: 150, minMs: 120, maxMs: 250 },
} as const;


/** Only authored or Studio diagnostic setpoints; no arbitrary millisecond slider. */
export function validateTramHoldMs(value: number): number {
  if (Math.abs(value - TRAM_APPROVED_HOLD_MS) < 0.001) return TRAM_APPROVED_HOLD_MS;
  if (value === STUDIO_HIT_STOP_PRESETS.light.ms || value === STUDIO_HIT_STOP_PRESETS.heavy.ms ||
      value === STUDIO_HIT_STOP_PRESETS.ultimate.ms) return value;
  throw Error('Trảm Ma hit-stop must use an authored or Studio preset');
}

export interface TramAudioTiming {
  /** Timing model selection, not detection of the device's chipset. */
  mode: 'studio-ios-webkit' | 'browser-output-clock';
  correctionMs: number;
  syncAnchorMs: number;
  onsetToleranceMs: number;
  onsetThresholdLinear: number;
  decodedOnsetMs: number | null;
  /** Residual after removing the intended studio offset, never speaker drift. */
  plannedOnsetErrorMs: number | null;
  plannedOnsetGate: 'pass' | 'fail' | 'unmeasured';
  scheduledAtSeconds: number;
  visualOriginSeconds: number;
  browserOutputDelayMs: number;
  physicalOutputVerified: false;
}

export function useStudioIOSClock(userAgent: string, maxTouchPoints: number): boolean {
  if (!/AppleWebKit\//.test(userAgent)) return false;
  if (/\b(iPhone|iPad|iPod)\b/.test(userAgent)) return true;
  // iPadOS can send a desktop Safari UA; a touch Mac-style device disambiguates it.
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

const PCM_THRESHOLD = .01; // −40 dBFS; confined to the approved pre-contact quiet window.
export function measureTramDecodedOnsetMs(samples: Float32Array, sampleRate: number): number | null {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return null;
  const first = Math.max(0, Math.ceil((TRAM_STEM_SYNC_ANCHOR_MS - 10) * sampleRate / 1000));
  const end = Math.min(samples.length, Math.floor((TRAM_STEM_SYNC_ANCHOR_MS + 30) * sampleRate / 1000));
  for (let i = first; i < end; i++) if (Math.abs(samples[i]) >= PCM_THRESHOLD) return i * 1000 / sampleRate;
  return null;
}

export function planTramAudio(
  leadClockSeconds: number, contactMs: number, browserOutputDelaySeconds: number,
  studioIOS: boolean, decodedOnsetMs: number | null, syncAnchorMs = TRAM_STEM_SYNC_ANCHOR_MS,
): TramAudioTiming {
  const correctionMs = studioIOS ? INK_A15_SUBMIT_AFTER_OUTPUT_MS : 0;
  // Do not apply both the empirically calibrated studio correction and the generic browser delay.
  const browserDelay = studioIOS ? 0 : browserOutputDelaySeconds;
  const scheduledAtSeconds = leadClockSeconds + triggerAudioTimestampMs(contactMs, syncAnchorMs, correctionMs) / 1000;
  const visualOriginSeconds = leadClockSeconds + browserDelay;
  const plannedOnsetErrorMs = decodedOnsetMs === null ? null
    : (scheduledAtSeconds + browserDelay - visualOriginSeconds) * 1000 + decodedOnsetMs - contactMs - correctionMs;
  return {
    mode: studioIOS ? 'studio-ios-webkit' : 'browser-output-clock',
    correctionMs, syncAnchorMs, onsetToleranceMs: SFX_MAX_ONSET_TOLERANCE_MS,
    onsetThresholdLinear: PCM_THRESHOLD, decodedOnsetMs, plannedOnsetErrorMs,
    plannedOnsetGate: plannedOnsetErrorMs === null ? 'unmeasured'
      : Math.abs(plannedOnsetErrorMs) < SFX_MAX_ONSET_TOLERANCE_MS ? 'pass' : 'fail',
    scheduledAtSeconds, visualOriginSeconds, browserOutputDelayMs: browserDelay * 1000,
    physicalOutputVerified: false,
  };
}
