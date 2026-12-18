// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Canonical contacts.json v1.0.0 SSOT contract and Zero-GC typed-array timeline binder.

import { V23_LAYER_MASK_ALL, V23_LAYER_SLOT_BIT, type V23LayerSlot } from './v23-layers.js';
import { INK_A15_SUBMIT_AFTER_OUTPUT_MS } from './sfx-pool.js';

export const CONTACTS_SCHEMA_VERSION = '1.0.0' as const;

export type ContactType =
  | 'impact'
  | 'hit'
  | 'slash'
  | 'burst'
  | 'shockwave'
  | 'shatter'
  | 'tick'
  | 'telegraph'
  | 'climax';

export const CONTACT_TYPE_CODE: Readonly<Record<ContactType, number>> = {
  impact: 0,
  hit: 1,
  slash: 2,
  burst: 3,
  shockwave: 4,
  shatter: 5,
  tick: 6,
  telegraph: 7,
  climax: 8,
};

export const CONTACT_TYPES: readonly ContactType[] = [
  'impact', 'hit', 'slash', 'burst', 'shockwave', 'shatter', 'tick', 'telegraph', 'climax',
] as const;

export interface ContactPoint {
  t: number;
  timeMs?: number;
  type: ContactType;
  x: number;
  y: number;
  radius: number;
  soundId?: string;
  hitStopMs?: number;
  damageScale?: number;
  layerSlot?: V23LayerSlot;
}

export interface ContactsManifest {
  version: typeof CONTACTS_SCHEMA_VERSION;
  effectId: string;
  duration: number;
  fps?: number;
  contacts: readonly ContactPoint[];
}

export type ContactCallback = (index: number, binder: ContactTimelineBinder) => void;

const VALID_TYPES = new Set<string>(CONTACT_TYPES);
const VALID_SLOTS = new Set<string>(Object.keys(V23_LAYER_SLOT_BIT));

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validateContactsManifest(manifest: unknown): asserts manifest is ContactsManifest {
  if (!manifest || typeof manifest !== 'object') throw new Error('contacts.json: manifest must be an object');
  const m = manifest as Record<string, unknown>;
  if (m.version !== CONTACTS_SCHEMA_VERSION) {
    throw new Error(`contacts.json: version must be "${CONTACTS_SCHEMA_VERSION}"`);
  }
  if (typeof m.effectId !== 'string' || m.effectId.length === 0) {
    throw new Error('contacts.json: effectId must be a non-empty string');
  }
  if (!isFiniteNum(m.duration) || m.duration <= 0) {
    throw new Error('contacts.json: duration must be a finite number > 0');
  }
  const duration = m.duration;
  if (m.fps !== undefined && (!isFiniteNum(m.fps) || m.fps <= 0)) {
    throw new Error('contacts.json: fps must be > 0 when provided');
  }
  if (!Array.isArray(m.contacts)) throw new Error('contacts.json: contacts must be an array');
  const contacts = m.contacts as unknown[];

  let prevT = -1;
  for (let i = 0; i < contacts.length; i++) {
    const raw = contacts[i];
    if (!raw || typeof raw !== 'object') throw new Error(`contacts.json: contacts[${i}] must be an object`);
    const c = raw as Record<string, unknown>;
    const tVal = c.t;
    if (!isFiniteNum(tVal) || tVal < 0 || tVal > 1) {
      throw new Error(`contacts.json: contacts[${i}].t must be in [0, 1]`);
    }
    if (tVal < prevT - 1e-9) {
      throw new Error(`contacts.json: contacts must be sorted by ascending t (index ${i})`);
    }
    prevT = tVal;
    if (typeof c.type !== 'string' || !VALID_TYPES.has(c.type)) {
      throw new Error(`contacts.json: contacts[${i}].type "${String(c.type)}" is invalid`);
    }
    if (!isFiniteNum(c.x) || !isFiniteNum(c.y)) {
      throw new Error(`contacts.json: contacts[${i}] x/y must be finite numbers`);
    }
    if (!isFiniteNum(c.radius) || c.radius < 0) {
      throw new Error(`contacts.json: contacts[${i}].radius must be >= 0`);
    }
    if (c.timeMs !== undefined && (!isFiniteNum(c.timeMs) || c.timeMs < 0 || c.timeMs > duration + 1e-3)) {
      throw new Error(`contacts.json: contacts[${i}].timeMs out of [0, duration]`);
    }
    if (c.hitStopMs !== undefined && (!isFiniteNum(c.hitStopMs) || c.hitStopMs < 0)) {
      throw new Error(`contacts.json: contacts[${i}].hitStopMs must be >= 0`);
    }
    if (c.layerSlot !== undefined && (typeof c.layerSlot !== 'string' || !VALID_SLOTS.has(c.layerSlot))) {
      throw new Error(`contacts.json: contacts[${i}].layerSlot "${String(c.layerSlot)}" is invalid`);
    }
  }
}

export interface DeriveContactsInput {
  effectId: string;
  durationMs: number;
  fps?: number;
  cues?: ReadonlyArray<{ t: number; type?: string; id?: string; ms?: number; x?: number; y?: number; radius?: number; hitStopMs?: number }>;
  hitTimesMs?: readonly number[];
  defaultX?: number;
  defaultY?: number;
  defaultRadius?: number;
  hitStopMs?: number;
}

export function deriveContactsManifest(input: DeriveContactsInput): ContactsManifest {
  const duration = Math.max(1, input.durationMs);
  const dx = input.defaultX ?? 0;
  const dy = input.defaultY ?? 0;
  const dr = input.defaultRadius ?? 48;
  const points: ContactPoint[] = [];

  if (input.cues) {
    for (let i = 0; i < input.cues.length; i++) {
      const cue = input.cues[i];
      if (!Number.isFinite(cue.t) || cue.t < 0 || cue.t > duration + 1) continue;
      const clampedMs = Math.max(0, Math.min(duration, cue.t));
      const rawType = (cue.type ?? 'hit').toLowerCase();
      let type: ContactType | null = null;
      if (VALID_TYPES.has(rawType)) type = rawType as ContactType;
      else if (rawType.includes('impact')) type = 'impact';
      else if (rawType.includes('telegraph')) type = 'telegraph';
      else if (rawType.includes('hit') || rawType.includes('slash') || rawType.includes('burst')) type = 'hit';
      if (!type) continue;
      const resolvedHitStop =
        cue.hitStopMs ??
        (typeof cue.ms === 'number' && Number.isFinite(cue.ms) && cue.ms >= 0 ? cue.ms : undefined) ??
        input.hitStopMs;
      points.push({
        t: Number((clampedMs / duration).toFixed(6)),
        timeMs: Number(clampedMs.toFixed(3)),
        type,
        x: cue.x ?? dx,
        y: cue.y ?? dy,
        radius: cue.radius ?? dr,
        ...(cue.id ? { soundId: cue.id } : {}),
        ...(resolvedHitStop !== undefined ? { hitStopMs: resolvedHitStop } : {}),
      });
    }
  }

  if (input.hitTimesMs) {
    for (let i = 0; i < input.hitTimesMs.length; i++) {
      const ms = Math.max(0, Math.min(duration, input.hitTimesMs[i]));
      points.push({
        t: Number((ms / duration).toFixed(6)),
        timeMs: Number(ms.toFixed(3)),
        type: 'impact',
        x: dx,
        y: dy,
        radius: dr,
        ...(input.hitStopMs !== undefined ? { hitStopMs: input.hitStopMs } : {}),
      });
    }
  }

  points.sort((a, b) => a.t - b.t);
  const deduped: ContactPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (deduped.length > 0 && Math.abs(p.t - deduped[deduped.length - 1].t) < 1e-4) continue;
    deduped.push(p);
  }

  const manifest: ContactsManifest = {
    version: CONTACTS_SCHEMA_VERSION,
    effectId: input.effectId,
    duration,
    ...(input.fps !== undefined ? { fps: input.fps } : {}),
    contacts: deduped,
  };
  validateContactsManifest(manifest);
  return manifest;
}

/**
 * Zero-GC Structure-of-Arrays (SoA) contact timeline binder.
 * All hot-path evaluation, seeking, and `[` / `]` hit navigation operate exclusively on typed arrays.
 */
export class ContactTimelineBinder {
  readonly count: number;
  readonly durationMs: number;
  readonly t: Float64Array;
  readonly timeMs: Float64Array;
  readonly typeCode: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly radius: Float32Array;
  readonly hitStopMs: Float32Array;
  readonly damageScale: Float32Array;
  readonly layerBit: Uint8Array;
  readonly soundIds: readonly (string | null)[];
  readonly fired: Uint8Array;
  readonly audioScheduled: Uint8Array;
  readonly clock: Float64Array;
  readonly manifest: ContactsManifest;

  constructor(manifest: ContactsManifest) {
    validateContactsManifest(manifest);
    this.manifest = manifest;
    const n = manifest.contacts.length;
    this.count = n;
    this.durationMs = manifest.duration;
    this.t = new Float64Array(n);
    this.timeMs = new Float64Array(n);
    this.typeCode = new Uint8Array(n);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.radius = new Float32Array(n);
    this.hitStopMs = new Float32Array(n);
    this.damageScale = new Float32Array(n);
    this.layerBit = new Uint8Array(n);
    this.fired = new Uint8Array(n);
    this.audioScheduled = new Uint8Array(n);
    this.clock = new Float64Array(1);

    const ids: (string | null)[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const c = manifest.contacts[i];
      this.t[i] = c.t;
      this.timeMs[i] = c.timeMs ?? c.t * manifest.duration;
      this.typeCode[i] = CONTACT_TYPE_CODE[c.type];
      this.x[i] = c.x;
      this.y[i] = c.y;
      this.radius[i] = c.radius;
      this.hitStopMs[i] = c.hitStopMs ?? 0;
      this.damageScale[i] = c.damageScale ?? 1;
      this.layerBit[i] = c.layerSlot ? V23_LAYER_SLOT_BIT[c.layerSlot] : V23_LAYER_MASK_ALL;
      ids[i] = c.soundId ?? null;
    }
    this.soundIds = ids;
  }

  reset(): void {
    this.fired.fill(0);
    this.audioScheduled.fill(0);
    this.clock[0] = 0;
  }

  evaluateClock(onContact?: ContactCallback): number {
    const nt = this.clock[0];
    let triggered = 0;
    const n = this.count;
    const ts = this.t;
    const f = this.fired;
    for (let i = 0; i < n; i++) {
      if (f[i] === 0 && ts[i] <= nt + 1e-9) {
        f[i] = 1;
        triggered++;
        if (onContact) onContact(i, this);
      }
    }
    return triggered;
  }

  evaluate(normalizedT: number, onContact?: ContactCallback): number {
    this.clock[0] = normalizedT < 0 ? 0 : normalizedT > 1 ? 1 : normalizedT;
    return this.evaluateClock(onContact);
  }

  seekClock(): void {
    const nt = this.clock[0];
    const n = this.count;
    const ts = this.t;
    const f = this.fired;
    const a = this.audioScheduled;
    for (let i = 0; i < n; i++) {
      const passed = ts[i] <= nt + 1e-9 ? 1 : 0;
      f[i] = passed;
      a[i] = passed;
    }
  }

  seek(normalizedT: number): void {
    this.clock[0] = normalizedT < 0 ? 0 : normalizedT > 1 ? 1 : normalizedT;
    this.seekClock();
  }

  /** Returns normalized `t` of the previous contact before `currentT`, clamped at the first contact (never wraps). */
  prevContactT(currentT: number, eps = 1e-4): number {
    const n = this.count;
    if (n === 0) return 0;
    const ts = this.t;
    for (let i = n - 1; i >= 0; i--) {
      if (ts[i] < currentT - eps) return ts[i];
    }
    return ts[0];
  }

  /** Returns normalized `t` of the next contact after `currentT`, clamped at the last contact (never wraps). */
  nextContactT(currentT: number, eps = 1e-4): number {
    const n = this.count;
    if (n === 0) return 1;
    const ts = this.t;
    for (let i = 0; i < n; i++) {
      if (ts[i] > currentT + eps) return ts[i];
    }
    return ts[n - 1];
  }
}

export interface ZeroGcAudioVoiceScheduler {
  trigger(soundId: number, atAudioTimeSec: number): boolean;
}

/**
 * Schedules unscheduled contact-linked sounds once (one-shot per cast/reset) onto a Zero-GC audio voice scheduler
 * with A15 19.44ms WebKit latency compensation. Validates `soundIndexByContact.length === binder.count` and guards
 * index bounds and non-finite timings.
 */
export function scheduleContactsAudio(
  binder: ContactTimelineBinder,
  scheduler: ZeroGcAudioVoiceScheduler,
  originAudioTimeSec: number,
  soundIndexByContact: Int32Array,
  syncAnchorMsBySoundId: Float64Array,
  submitAfterOutputMs = INK_A15_SUBMIT_AFTER_OUTPUT_MS,
): number {
  const n = binder.count;
  if (soundIndexByContact.length !== n) {
    throw new RangeError(
      `scheduleContactsAudio: soundIndexByContact length (${soundIndexByContact.length}) must match contact count (${n})`,
    );
  }
  if (!Number.isFinite(originAudioTimeSec) || !Number.isFinite(submitAfterOutputMs)) {
    return 0;
  }
  let scheduled = 0;
  const times = binder.timeMs;
  const done = binder.audioScheduled;
  const anchorLen = syncAnchorMsBySoundId.length;
  for (let i = 0; i < n; i++) {
    if (done[i] !== 0) continue;
    const sid = soundIndexByContact[i] | 0;
    if (sid < 0 || sid >= anchorLen) continue;
    const timeMs = times[i];
    const anchorMs = syncAnchorMsBySoundId[sid];
    if (!Number.isFinite(timeMs) || !Number.isFinite(anchorMs)) continue;
    const triggerSec = originAudioTimeSec + (timeMs - anchorMs + submitAfterOutputMs) * 0.001;
    if (!Number.isFinite(triggerSec)) continue;
    const clampedSec = triggerSec < 0 ? 0 : triggerSec;
    if (scheduler.trigger(sid, clampedSec)) {
      done[i] = 1;
      scheduled++;
    }
  }
  return scheduled;
}
