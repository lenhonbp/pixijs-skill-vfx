// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Generalized, schema-driven four-phase animation/timing lifecycle engine for any SkillSpec v2 skill.
// Phases (strictly ordered cast <= approach < impact <= aftermath):
//   1. cast/build-up     (castStart, castDurationFrames/Ms, visual triggers)
//   2. approach/trajectory (approachStart, trajectory duration)
//   3. impact/climax     (impactFrame, hit-stop 60-90ms default, target flash 2f default, camera shake, ground decal,
//                         audio transient via trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + 19.44ms)
//   4. aftermath/residual (aftermathFrame, dissolve duration, lingering decal cleanup)
// Pixi-free and runtime-import-free. Hot-path step() uses preallocated TypedArrays and integer bitmasks only (0 B/frame).

import type {
  FourPhaseLifecycleSpec,
  LifecycleShakeEase,
  LifecycleTrajectoryKind,
  SkillSpecV2,
} from './skill-v2.js';

export const FOUR_PHASE_DEFAULT_FPS = 60 as const;
export const FOUR_PHASE_HIT_STOP_MIN_MS = 60 as const;
export const FOUR_PHASE_HIT_STOP_MAX_MS = 90 as const;
export const FOUR_PHASE_DEFAULT_HIT_STOP_MS = 75 as const;
export const FOUR_PHASE_DEFAULT_TARGET_FLASH_FRAMES = 2 as const;
export const FOUR_PHASE_DEFAULT_SHAKE_DURATION_MS = 160 as const;
export const FOUR_PHASE_DEFAULT_DISSOLVE_MS = 300 as const;
export const FOUR_PHASE_AUDIO_SYNC_OFFSET_MS = 19.44 as const;
export const FOUR_PHASE_MAX_VISUAL_TRIGGERS = 32 as const;
export const FOUR_PHASE_DEFAULT_MAX_VFX_DT_MS = 50 as const;

/** Runtime playback phases (integer IDs for zero-GC state transitions). */
export const FourPhase = {
  Idle: 0,
  Cast: 1,
  Approach: 2,
  Impact: 3,
  Aftermath: 4,
  Complete: 5,
} as const;
export type FourPhaseId = (typeof FourPhase)[keyof typeof FourPhase];

/** Single-tick and cumulative event bitmask flags (Smi integers, zero object allocations). */
export const PhaseEventBit = {
  NONE: 0,
  CAST_START: 1 << 0,
  CAST_VISUAL_TRIGGER: 1 << 1,
  APPROACH_START: 1 << 2,
  IMPACT_START: 1 << 3,
  HIT_STOP_TRIGGER: 1 << 4,
  TARGET_FLASH_START: 1 << 5,
  TARGET_FLASH_END: 1 << 6,
  CAMERA_SHAKE_TRIGGER: 1 << 7,
  GROUND_DECAL_TRIGGER: 1 << 8,
  AUDIO_TRANSIENT_TRIGGER: 1 << 9,
  AFTERMATH_START: 1 << 10,
  DECAL_CLEANUP: 1 << 11,
  COMPLETE: 1 << 12,
} as const;

/** Active runtime status bitmask flags. */
export const ActiveFlag = {
  NONE: 0,
  FROZEN: 1 << 0,
  TARGET_FLASH: 1 << 1,
  CAMERA_SHAKE: 1 << 2,
  GROUND_DECAL: 1 << 3,
  DISSOLVING: 1 << 4,
  COMPLETE: 1 << 5,
} as const;

export const ShakeEaseId = { Linear: 0, Quadratic: 1, OutCubic: 2 } as const;
export const LifecycleTrajectoryId = { Linear: 0, Ballistic: 1, HomingBezier: 2, InstantBeam: 3, Orbital: 4 } as const;

/** Indices into `CompiledFourPhasePlan.f64`. */
export const PLAN_F64 = {
  FPS: 0,
  CAST_START_MS: 1,
  CAST_DURATION_MS: 2,
  APPROACH_START_MS: 3,
  APPROACH_DURATION_MS: 4,
  IMPACT_MS: 5,
  HIT_STOP_MS: 6,
  TARGET_FLASH_MS: 7,
  TARGET_FLASH_END_MS: 8,
  SHAKE_INTENSITY_PX: 9,
  SHAKE_DURATION_MS: 10,
  GROUND_DECAL_MS: 11,
  AUDIO_SYNC_ANCHOR_MS: 12,
  AUDIO_SYNC_OFFSET_MS: 13,
  AUDIO_TRIGGER_MS: 14,
  AFTERMATH_MS: 15,
  DISSOLVE_DURATION_MS: 16,
  DECAL_CLEANUP_MS: 17,
  TOTAL_DURATION_MS: 18,
} as const;
const PLAN_F64_COUNT = 19;

/** Indices into `CompiledFourPhasePlan.i32`. */
export const PLAN_I32 = {
  AUDIO_ENABLED: 0,
  GROUND_DECAL_ENABLED: 1,
  SHAKE_ENABLED: 2,
  SHAKE_EASE_ID: 3,
  TRAJECTORY_KIND_ID: 4,
  TARGET_FLASH_FRAMES: 5,
  VISUAL_TRIGGER_COUNT: 6,
} as const;
const PLAN_I32_COUNT = 7;

/** Indices into `FourPhasePlaybackEngine.f64`. */
export const STATE_F64 = {
  /** Input: real frame delta in ms. Write before calling step(). */
  DT_REAL_MS: 0,
  /** Output: total real ms elapsed since start/reset. */
  REAL_MS: 1,
  /** Output: total VFX ms elapsed (excludes hit-stop freeze). */
  VFX_MS: 2,
  /** Output: VFX ms advanced on the most recent tick. */
  VFX_DT_MS: 3,
  /** Output: remaining hit-stop freeze budget in ms. */
  FREEZE_MS: 4,
  /** Config: cap on single-frame VFX advance in ms (default 50). */
  MAX_VFX_DT_MS: 5,
  /** Output: normalized 0..1 progress inside the current phase. */
  PHASE_PROGRESS: 6,
  /** Output: remaining target flash duration in ms. */
  TARGET_FLASH_REMAINING_MS: 7,
  /** Output: remaining camera shake duration in ms. */
  SHAKE_REMAINING_MS: 8,
  /** Output: normalized 0..1 dissolve progress during aftermath. */
  DISSOLVE_PROGRESS: 9,
  // Internal scratch slots so step() never boxes intermediate float64 values.
  SCRATCH_TO_IMPACT: 10,
  SCRATCH_LEFTOVER: 11,
  SCRATCH_DENOM: 12,
  SCRATCH_NUM: 13,
} as const;
const STATE_F64_COUNT = 14;

/** Indices into `FourPhasePlaybackEngine.i32`. */
export const STATE_I32 = {
  PHASE: 0,
  PREV_PHASE: 1,
  EMITTED_MASK: 2,
  TICK_EVENTS: 3,
  FIRED_VISUAL_MASK: 4,
  TICK_VISUAL_MASK: 5,
  ACTIVE_FLAGS: 6,
} as const;
const STATE_I32_COUNT = 7;

/** Precompiled, immutable-in-hot-path four-phase timing plan backed by TypedArrays. */
export interface CompiledFourPhasePlan {
  readonly f64: Float64Array;
  readonly i32: Int32Array;
  readonly visualTriggerMs: Float64Array;
  readonly visualTriggerIds: readonly string[];
  readonly audioCueId: string;
}

/**
 * Optional runtime callbacks invoked synchronously on event edges.
 * Every hook receives only the engine (plus Smi triggerIndex for cast visual triggers), so no event objects,
 * arrays, closures, or boxed float64 arguments are allocated on ticks.
 */
export interface FourPhaseLifecycleHooks {
  onCastStart?(engine: FourPhasePlaybackEngine): void;
  onCastVisualTrigger?(engine: FourPhasePlaybackEngine, triggerIndex: number): void;
  onApproachStart?(engine: FourPhasePlaybackEngine): void;
  onImpact?(engine: FourPhasePlaybackEngine): void;
  onHitStop?(engine: FourPhasePlaybackEngine): void;
  onTargetFlashStart?(engine: FourPhasePlaybackEngine): void;
  onTargetFlashEnd?(engine: FourPhasePlaybackEngine): void;
  onCameraShake?(engine: FourPhasePlaybackEngine): void;
  onGroundDecal?(engine: FourPhasePlaybackEngine): void;
  onAudioTransient?(engine: FourPhasePlaybackEngine): void;
  onAftermathStart?(engine: FourPhasePlaybackEngine): void;
  onDecalCleanup?(engine: FourPhasePlaybackEngine): void;
  onComplete?(engine: FourPhasePlaybackEngine): void;
}

/**
 * Computes the audio transient trigger timestamp:
 *   trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + 19.44ms
 */
export function computeAudioTriggerTimestampMs(
  visualEventTimeMs: number,
  syncAnchorMs: number,
  syncOffsetMs: number = FOUR_PHASE_AUDIO_SYNC_OFFSET_MS,
): number {
  return visualEventTimeMs - syncAnchorMs + syncOffsetMs;
}

function assertFiniteRange(value: number, min: number, max: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} (${value}) must be a finite number in [${min}, ${max}]`);
  }
}

function resolveShakeEaseId(ease?: LifecycleShakeEase): number {
  if (ease === 'linear') return ShakeEaseId.Linear;
  if (ease === 'outCubic') return ShakeEaseId.OutCubic;
  return ShakeEaseId.Quadratic;
}

function resolveTrajectoryKindId(kind?: LifecycleTrajectoryKind): number {
  if (kind === 'ballistic') return LifecycleTrajectoryId.Ballistic;
  if (kind === 'homing-bezier') return LifecycleTrajectoryId.HomingBezier;
  if (kind === 'instant-beam') return LifecycleTrajectoryId.InstantBeam;
  if (kind === 'orbital') return LifecycleTrajectoryId.Orbital;
  return LifecycleTrajectoryId.Linear;
}

/**
 * Parses and validates a generic `FourPhaseLifecycleSpec` into a flat TypedArray `CompiledFourPhasePlan`.
 * Enforces strict phase ordering: cast <= approach < impact <= aftermath.
 */
export function parseFourPhaseLifecycle(
  spec: FourPhaseLifecycleSpec,
  fallbackHitStopMs?: number,
): CompiledFourPhasePlan {
  if (!spec || typeof spec !== 'object') throw new RangeError('lifecycle spec must be an object');
  if (!spec.cast || !spec.approach || !spec.impact || !spec.aftermath) {
    throw new RangeError('lifecycle spec requires cast, approach, impact, and aftermath phases');
  }

  const fps = spec.fps ?? FOUR_PHASE_DEFAULT_FPS;
  assertFiniteRange(fps, 1, 240, 'lifecycle.fps');
  const toMs = (frames: number): number => (frames * 1000) / fps;

  assertFiniteRange(spec.cast.castStart, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.cast.castStart');
  if (spec.cast.castStartMs !== undefined) assertFiniteRange(spec.cast.castStartMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.cast.castStartMs');
  if (spec.cast.castDurationFrames !== undefined) assertFiniteRange(spec.cast.castDurationFrames, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.cast.castDurationFrames');
  if (spec.cast.castDurationMs !== undefined) assertFiniteRange(spec.cast.castDurationMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.cast.castDurationMs');

  assertFiniteRange(spec.approach.approachStart, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.approach.approachStart');
  if (spec.approach.approachStartMs !== undefined) assertFiniteRange(spec.approach.approachStartMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.approach.approachStartMs');
  if (spec.approach.trajectoryDurationFrames !== undefined) assertFiniteRange(spec.approach.trajectoryDurationFrames, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.approach.trajectoryDurationFrames');
  if (spec.approach.trajectoryDurationMs !== undefined) assertFiniteRange(spec.approach.trajectoryDurationMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.approach.trajectoryDurationMs');

  assertFiniteRange(spec.impact.impactFrame, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.impact.impactFrame');
  if (spec.impact.impactMs !== undefined) assertFiniteRange(spec.impact.impactMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.impact.impactMs');

  assertFiniteRange(spec.aftermath.aftermathFrame, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.aftermath.aftermathFrame');
  if (spec.aftermath.aftermathMs !== undefined) assertFiniteRange(spec.aftermath.aftermathMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.aftermath.aftermathMs');
  if (spec.aftermath.dissolveDurationFrames !== undefined) assertFiniteRange(spec.aftermath.dissolveDurationFrames, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.aftermath.dissolveDurationFrames');
  if (spec.aftermath.dissolveDurationMs !== undefined) assertFiniteRange(spec.aftermath.dissolveDurationMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.aftermath.dissolveDurationMs');
  if (spec.aftermath.decalCleanupFrames !== undefined) assertFiniteRange(spec.aftermath.decalCleanupFrames, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.aftermath.decalCleanupFrames');
  if (spec.aftermath.decalCleanupMs !== undefined) assertFiniteRange(spec.aftermath.decalCleanupMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.aftermath.decalCleanupMs');

  const castStartMs = spec.cast.castStartMs ?? toMs(spec.cast.castStart);
  const approachStartMs = spec.approach.approachStartMs ?? toMs(spec.approach.approachStart);
  const impactMs = spec.impact.impactMs ?? toMs(spec.impact.impactFrame);
  const aftermathMs = spec.aftermath.aftermathMs ?? toMs(spec.aftermath.aftermathFrame);

  // Strict ordering: cast <= approach < impact <= aftermath.
  if (!(castStartMs <= approachStartMs)) {
    throw new RangeError(`lifecycle ordering violated: cast (${castStartMs} ms) must be <= approach (${approachStartMs} ms)`);
  }
  if (!(approachStartMs < impactMs)) {
    throw new RangeError(`lifecycle ordering violated: approach (${approachStartMs} ms) must be < impact (${impactMs} ms)`);
  }
  if (!(impactMs <= aftermathMs)) {
    throw new RangeError(`lifecycle ordering violated: impact (${impactMs} ms) must be <= aftermath (${aftermathMs} ms)`);
  }

  const castDurationMs =
    spec.cast.castDurationMs ??
    (spec.cast.castDurationFrames !== undefined ? toMs(spec.cast.castDurationFrames) : approachStartMs - castStartMs);

  const approachDurationMs =
    spec.approach.trajectoryDurationMs ??
    (spec.approach.trajectoryDurationFrames !== undefined
      ? toMs(spec.approach.trajectoryDurationFrames)
      : impactMs - approachStartMs);

  // Impact parameters with schema defaults & bounds.
  const hitStopMs = spec.impact.hitStopMs ?? fallbackHitStopMs ?? FOUR_PHASE_DEFAULT_HIT_STOP_MS;
  assertFiniteRange(hitStopMs, 0, 250, 'lifecycle.impact.hitStopMs');

  const targetFlashFrames = spec.impact.targetFlashFrames ?? FOUR_PHASE_DEFAULT_TARGET_FLASH_FRAMES;
  if (!Number.isInteger(targetFlashFrames) || targetFlashFrames < 0 || targetFlashFrames > 30) {
    throw new RangeError(`lifecycle.impact.targetFlashFrames (${targetFlashFrames}) must be an integer in [0, 30]`);
  }
  if (spec.impact.targetFlashMs !== undefined) {
    assertFiniteRange(spec.impact.targetFlashMs, 0, 500, 'lifecycle.impact.targetFlashMs');
  }
  const targetFlashMs = spec.impact.targetFlashMs ?? toMs(targetFlashFrames);

  const shakeEnabled = spec.impact.cameraShake !== undefined && spec.impact.cameraShake.intensityPx > 0 && spec.impact.cameraShake.durationMs > 0;
  const shakeIntensityPx = spec.impact.cameraShake?.intensityPx ?? 0;
  const shakeDurationMs = spec.impact.cameraShake?.durationMs ?? FOUR_PHASE_DEFAULT_SHAKE_DURATION_MS;
  if (spec.impact.cameraShake) {
    assertFiniteRange(shakeIntensityPx, 0, 64, 'lifecycle.impact.cameraShake.intensityPx');
    assertFiniteRange(shakeDurationMs, 0, 2000, 'lifecycle.impact.cameraShake.durationMs');
  }

  const groundDecalEnabled = spec.impact.groundDecal ? spec.impact.groundDecal.enabled : true;
  const groundDecalOffsetMs = spec.impact.groundDecal?.triggerOffsetMs ?? 0;
  assertFiniteRange(groundDecalOffsetMs, 0, 5000, 'lifecycle.impact.groundDecal.triggerOffsetMs');
  const groundDecalMs = impactMs + groundDecalOffsetMs;

  const audioEnabled = spec.impact.audio !== undefined;
  let audioSyncAnchorMs = 0;
  let audioSyncOffsetMs: number = FOUR_PHASE_AUDIO_SYNC_OFFSET_MS;
  let audioTriggerMs = 0;
  let audioCueId = '';
  if (spec.impact.audio) {
    audioSyncAnchorMs = spec.impact.audio.syncAnchorMs;
    assertFiniteRange(audioSyncAnchorMs, 0, Number.MAX_SAFE_INTEGER, 'lifecycle.impact.audio.syncAnchorMs');
    audioSyncOffsetMs = spec.impact.audio.syncOffsetMs ?? FOUR_PHASE_AUDIO_SYNC_OFFSET_MS;
    assertFiniteRange(audioSyncOffsetMs, -100, 100, 'lifecycle.impact.audio.syncOffsetMs');
    audioTriggerMs = computeAudioTriggerTimestampMs(impactMs, audioSyncAnchorMs, audioSyncOffsetMs);
    audioCueId = spec.impact.audio.cueId ?? '';
  }

  const dissolveDurationMs =
    spec.aftermath.dissolveDurationMs ??
    (spec.aftermath.dissolveDurationFrames !== undefined
      ? toMs(spec.aftermath.dissolveDurationFrames)
      : FOUR_PHASE_DEFAULT_DISSOLVE_MS);

  const decalCleanupDurationMs =
    spec.aftermath.decalCleanupMs ??
    (spec.aftermath.decalCleanupFrames !== undefined
      ? toMs(spec.aftermath.decalCleanupFrames)
      : dissolveDurationMs);
  const decalCleanupMs = aftermathMs + decalCleanupDurationMs;

  // Cast visual triggers (up to 32, tracked in a 32-bit integer mask).
  const rawTriggers = spec.cast.visualTriggers ?? [];
  if (rawTriggers.length > FOUR_PHASE_MAX_VISUAL_TRIGGERS) {
    throw new RangeError(`lifecycle.cast.visualTriggers allows at most ${FOUR_PHASE_MAX_VISUAL_TRIGGERS} triggers`);
  }
  const visualTriggerMs = new Float64Array(rawTriggers.length);
  const visualTriggerIds: string[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawTriggers.length; i++) {
    const tr = rawTriggers[i];
    if (!tr.id) throw new RangeError(`lifecycle.cast.visualTriggers[${i}] requires a non-empty id`);
    if (seenIds.has(tr.id)) throw new RangeError(`duplicate lifecycle.cast.visualTriggers id "${tr.id}"`);
    seenIds.add(tr.id);
    if (tr.offsetFrames !== undefined) assertFiniteRange(tr.offsetFrames, 0, Number.MAX_SAFE_INTEGER, `visualTriggers[${i}].offsetFrames`);
    if (tr.offsetMs !== undefined) assertFiniteRange(tr.offsetMs, 0, Number.MAX_SAFE_INTEGER, `visualTriggers[${i}].offsetMs`);
    const offsetMs = tr.offsetMs ?? (tr.offsetFrames !== undefined ? toMs(tr.offsetFrames) : 0);
    visualTriggerMs[i] = castStartMs + offsetMs;
    visualTriggerIds.push(tr.id);
  }

  const targetFlashEndMs = impactMs + targetFlashMs;
  const shakeEndMs = impactMs + shakeDurationMs;
  let totalDurationMs = aftermathMs + dissolveDurationMs;
  if (groundDecalEnabled && decalCleanupMs > totalDurationMs) totalDurationMs = decalCleanupMs;
  if (groundDecalEnabled && groundDecalMs > totalDurationMs) totalDurationMs = groundDecalMs;
  if (targetFlashEndMs > totalDurationMs) totalDurationMs = targetFlashEndMs;
  if (shakeEnabled && shakeEndMs > totalDurationMs) totalDurationMs = shakeEndMs;
  if (audioEnabled && audioTriggerMs > totalDurationMs) totalDurationMs = audioTriggerMs;

  const f64 = new Float64Array(PLAN_F64_COUNT);
  f64[PLAN_F64.FPS] = fps;
  f64[PLAN_F64.CAST_START_MS] = castStartMs;
  f64[PLAN_F64.CAST_DURATION_MS] = castDurationMs;
  f64[PLAN_F64.APPROACH_START_MS] = approachStartMs;
  f64[PLAN_F64.APPROACH_DURATION_MS] = approachDurationMs;
  f64[PLAN_F64.IMPACT_MS] = impactMs;
  f64[PLAN_F64.HIT_STOP_MS] = hitStopMs;
  f64[PLAN_F64.TARGET_FLASH_MS] = targetFlashMs;
  f64[PLAN_F64.TARGET_FLASH_END_MS] = targetFlashEndMs;
  f64[PLAN_F64.SHAKE_INTENSITY_PX] = shakeIntensityPx;
  f64[PLAN_F64.SHAKE_DURATION_MS] = shakeDurationMs;
  f64[PLAN_F64.GROUND_DECAL_MS] = groundDecalMs;
  f64[PLAN_F64.AUDIO_SYNC_ANCHOR_MS] = audioSyncAnchorMs;
  f64[PLAN_F64.AUDIO_SYNC_OFFSET_MS] = audioSyncOffsetMs;
  f64[PLAN_F64.AUDIO_TRIGGER_MS] = audioTriggerMs;
  f64[PLAN_F64.AFTERMATH_MS] = aftermathMs;
  f64[PLAN_F64.DISSOLVE_DURATION_MS] = dissolveDurationMs;
  f64[PLAN_F64.DECAL_CLEANUP_MS] = decalCleanupMs;
  f64[PLAN_F64.TOTAL_DURATION_MS] = totalDurationMs;

  const i32 = new Int32Array(PLAN_I32_COUNT);
  i32[PLAN_I32.AUDIO_ENABLED] = audioEnabled ? 1 : 0;
  i32[PLAN_I32.GROUND_DECAL_ENABLED] = groundDecalEnabled ? 1 : 0;
  i32[PLAN_I32.SHAKE_ENABLED] = shakeEnabled ? 1 : 0;
  i32[PLAN_I32.SHAKE_EASE_ID] = resolveShakeEaseId(spec.impact.cameraShake?.ease);
  i32[PLAN_I32.TRAJECTORY_KIND_ID] = resolveTrajectoryKindId(spec.approach.trajectoryKind);
  i32[PLAN_I32.TARGET_FLASH_FRAMES] = targetFlashFrames;
  i32[PLAN_I32.VISUAL_TRIGGER_COUNT] = rawTriggers.length;

  return { f64, i32, visualTriggerMs, visualTriggerIds, audioCueId };
}

/**
 * Generic SkillSpec v2 compiler (zero skill-name checks).
 * Uses `spec.lifecycle` when declared; otherwise derives a valid four-phase plan structurally
 * from `spec.hybrid.lifecycle` or `spec.timeline`.
 */
export function compileSkillLifecycle(spec: SkillSpecV2): CompiledFourPhasePlan {
  const fallbackHitStopMs = spec.hitStop?.durationMs;
  if (spec.lifecycle) return parseFourPhaseLifecycle(spec.lifecycle, fallbackHitStopMs);

  // Structural derivation from hybrid 5-beat lifecycle (telegraph, release, hold, impact, dissipate).
  if (spec.hybrid && spec.hybrid.lifecycle.length === 5) {
    const [telegraph, release, _hold, impactBeat, dissipate] = spec.hybrid.lifecycle;
    const castStartMs = 0;
    const castDurationMs = telegraph.durationMs;
    const approachStartMs = castStartMs + castDurationMs;
    const approachDurationMs = release.durationMs;
    // Strict ordering requires approach < impact; if instant-beam has release=0, offset impact after cast or >= 1 ms.
    const impactMs = approachDurationMs > 0 ? approachStartMs + approachDurationMs : approachStartMs + 1;
    const aftermathMs = impactMs + impactBeat.durationMs;
    return parseFourPhaseLifecycle(
      {
        fps: FOUR_PHASE_DEFAULT_FPS,
        cast: { castStart: 0, castStartMs, castDurationMs },
        approach: {
          approachStart: 0,
          approachStartMs,
          trajectoryDurationMs: approachDurationMs,
          trajectoryKind: spec.hybrid.trajectory.kind,
        },
        impact: {
          impactFrame: 0,
          impactMs,
          hitStopMs: fallbackHitStopMs,
          audio: { syncAnchorMs: 0, syncOffsetMs: spec.hybrid.impact.audioSyncOffsetMs },
        },
        aftermath: {
          aftermathFrame: 0,
          aftermathMs,
          dissolveDurationMs: dissipate.durationMs,
        },
      },
      fallbackHitStopMs,
    );
  }

  // Structural derivation from generic SkillSpec v2 timeline beats (no skill-name inspection).
  const beats = spec.timeline;
  if (!beats || beats.length === 0) {
    throw new RangeError('SkillSpec v2 must provide lifecycle, hybrid.lifecycle, or at least one timeline beat');
  }
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const s = b.startMs ?? cursor;
    const e = s + b.durationMs + b.holdMs;
    starts.push(s);
    ends.push(e);
    cursor = Math.max(cursor, e);
  }

  let castStartMs = starts[0];
  let approachStartMs: number;
  let impactMs: number;
  let aftermathMs: number;
  let dissolveDurationMs: number;

  if (beats.length === 1) {
    approachStartMs = castStartMs;
    impactMs = Math.max(approachStartMs + 1, ends[0]);
    aftermathMs = impactMs;
    dissolveDurationMs = 0;
  } else if (beats.length === 2) {
    approachStartMs = starts[0];
    impactMs = Math.max(approachStartMs + 1, starts[1]);
    aftermathMs = ends[1];
    dissolveDurationMs = 0;
  } else if (beats.length === 3) {
    approachStartMs = starts[1];
    impactMs = Math.max(approachStartMs + 1, starts[2]);
    aftermathMs = ends[2];
    dissolveDurationMs = 0;
  } else {
    // 4+ beats: first beat = cast, second beat = approach; prefer a beat whose generic role name
    // denotes impact/climax (excluding first/last beats), otherwise fall back to the penultimate beat.
    const lastIdx = beats.length - 1;
    let impactIdx = lastIdx - 1;
    // Start at index 2 (after cast=0, approach=1) and require the beat name to start with
    // impact/climax so qualifiers like "pre-impact-telegraph" are not selected over the impact beat.
    for (let i = 2; i < lastIdx; i++) {
      if (/^(?:impact|climax)(?:$|[-_\s])/i.test(beats[i].name)) {
        impactIdx = i;
        break;
      }
    }
    approachStartMs = starts[1];
    impactMs = Math.max(approachStartMs + 1, starts[impactIdx]);
    aftermathMs = Math.max(impactMs, starts[impactIdx + 1]);
    dissolveDurationMs = Math.max(0, ends[lastIdx] - aftermathMs);
  }

  return parseFourPhaseLifecycle(
    {
      fps: FOUR_PHASE_DEFAULT_FPS,
      cast: { castStart: 0, castStartMs, castDurationMs: Math.max(0, approachStartMs - castStartMs) },
      approach: { approachStart: 0, approachStartMs, trajectoryDurationMs: Math.max(0, impactMs - approachStartMs) },
      impact: { impactFrame: 0, impactMs, hitStopMs: fallbackHitStopMs },
      aftermath: { aftermathFrame: 0, aftermathMs, dissolveDurationMs },
    },
    fallbackHitStopMs,
  );
}

/**
 * Zero-GC runtime playback clock and hook dispatcher for any `CompiledFourPhasePlan`.
 *
 * Steady-state hot path (`step()`):
 * - Write `engine.f64[STATE_F64.DT_REAL_MS] = dtRealMs` then call `engine.step()` (returns Smi bitmask `PhaseEventBit`).
 * - Zero object, array, closure, or HeapNumber allocations per frame (target 0.0 B/frame, strictly < 0.5 B/frame).
 * - Reusable across casts via `reset()` or `load(plan)` with zero allocations.
 */
export class FourPhasePlaybackEngine {
  readonly f64 = new Float64Array(STATE_F64_COUNT);
  readonly i32 = new Int32Array(STATE_I32_COUNT);
  plan: CompiledFourPhasePlan;
  hooks: FourPhaseLifecycleHooks | null;

  constructor(plan: CompiledFourPhasePlan, hooks: FourPhaseLifecycleHooks | null = null, maxVfxDtMs = FOUR_PHASE_DEFAULT_MAX_VFX_DT_MS) {
    this.plan = plan;
    this.hooks = hooks;
    this.f64[STATE_F64.MAX_VFX_DT_MS] = maxVfxDtMs > 0 ? maxVfxDtMs : FOUR_PHASE_DEFAULT_MAX_VFX_DT_MS;
    this.reset();
  }

  /** Switches to another compiled plan and resets state with zero allocations. */
  load(plan: CompiledFourPhasePlan): void {
    this.plan = plan;
    this.reset();
  }

  /** Resets runtime clock, phase, and event bitmasks in place (zero allocations). */
  reset(): void {
    const f = this.f64;
    const s = this.i32;
    for (let i = 0; i < STATE_F64_COUNT; i++) {
      if (i !== STATE_F64.MAX_VFX_DT_MS) f[i] = 0;
    }
    for (let i = 0; i < STATE_I32_COUNT; i++) s[i] = 0;
  }

  /** Convenience wrapper for `f64[DT_REAL_MS] = dtRealMs; return step();`. */
  tick(dtRealMs: number): number {
    this.f64[STATE_F64.DT_REAL_MS] = dtRealMs;
    return this.step();
  }

  /**
   * Advances the playback clock by `this.f64[STATE_F64.DT_REAL_MS]` real ms.
   * Returns a Smi bitmask of `PhaseEventBit` flags that fired on this tick.
   * Zero allocations: all float64 arithmetic stays in `this.f64` and `this.plan.f64`.
   */
  step(): number {
    const f = this.f64;
    const s = this.i32;
    const p = this.plan.f64;
    const pi = this.plan.i32;

    s[STATE_I32.PREV_PHASE] = s[STATE_I32.PHASE];
    s[STATE_I32.TICK_EVENTS] = PhaseEventBit.NONE;
    s[STATE_I32.TICK_VISUAL_MASK] = 0;

    if ((s[STATE_I32.EMITTED_MASK] & PhaseEventBit.COMPLETE) !== 0) {
      f[STATE_F64.VFX_DT_MS] = 0;
      return PhaseEventBit.NONE;
    }

    // Clamp negative/NaN input dt to 0 without mixing tagged/float phi nodes.
    if (!(f[STATE_F64.DT_REAL_MS] > 0)) f[STATE_F64.DT_REAL_MS] = 0;
    f[STATE_F64.REAL_MS] += f[STATE_F64.DT_REAL_MS];

    // Step 1: Consume existing hit-stop accumulator freeze budget (Issue #61: exact real-time expiry).
    // Keep uncapped real time left after prior freeze in SCRATCH_LEFTOVER so a slow capped frame that
    // crosses impactMs still charges the new hit-stop freeze for all real time elapsed after impact.
    if (!(f[STATE_F64.FREEZE_MS] > 0)) f[STATE_F64.FREEZE_MS] = 0;
    f[STATE_F64.SCRATCH_LEFTOVER] = f[STATE_F64.DT_REAL_MS];
    if (f[STATE_F64.FREEZE_MS] < f[STATE_F64.SCRATCH_LEFTOVER]) {
      f[STATE_F64.SCRATCH_LEFTOVER] -= f[STATE_F64.FREEZE_MS];
      f[STATE_F64.FREEZE_MS] -= f[STATE_F64.FREEZE_MS];
    } else {
      f[STATE_F64.FREEZE_MS] -= f[STATE_F64.SCRATCH_LEFTOVER];
      f[STATE_F64.SCRATCH_LEFTOVER] -= f[STATE_F64.SCRATCH_LEFTOVER];
    }
    f[STATE_F64.VFX_DT_MS] = f[STATE_F64.SCRATCH_LEFTOVER];
    if (!(f[STATE_F64.VFX_DT_MS] < f[STATE_F64.MAX_VFX_DT_MS])) {
      f[STATE_F64.VFX_DT_MS] = f[STATE_F64.MAX_VFX_DT_MS];
    }

    // Step 2: Advance VFX clock, splitting cleanly at impactMs when impact triggers a hit-stop freeze.
    let emitted = s[STATE_I32.EMITTED_MASK];
    let tickEvents = 0;

    if ((emitted & PhaseEventBit.IMPACT_START) === 0 && p[PLAN_F64.HIT_STOP_MS] > 0) {
      if (f[STATE_F64.VFX_MS] + f[STATE_F64.VFX_DT_MS] >= p[PLAN_F64.IMPACT_MS]) {
        f[STATE_F64.SCRATCH_TO_IMPACT] = p[PLAN_F64.IMPACT_MS] - f[STATE_F64.VFX_MS];
        if (!(f[STATE_F64.SCRATCH_TO_IMPACT] > 0)) f[STATE_F64.SCRATCH_TO_IMPACT] = 0;
        if (f[STATE_F64.SCRATCH_TO_IMPACT] > f[STATE_F64.VFX_DT_MS]) {
          f[STATE_F64.SCRATCH_TO_IMPACT] = f[STATE_F64.VFX_DT_MS];
        }
        f[STATE_F64.SCRATCH_LEFTOVER] -= f[STATE_F64.SCRATCH_TO_IMPACT];
        f[STATE_F64.VFX_MS] = p[PLAN_F64.IMPACT_MS];
        // Load impact hit-stop freeze budget and consume all remaining real time from this same frame.
        f[STATE_F64.FREEZE_MS] = p[PLAN_F64.HIT_STOP_MS];
        tickEvents |= PhaseEventBit.HIT_STOP_TRIGGER;
        emitted |= PhaseEventBit.HIT_STOP_TRIGGER;
        if (f[STATE_F64.FREEZE_MS] < f[STATE_F64.SCRATCH_LEFTOVER]) {
          f[STATE_F64.SCRATCH_LEFTOVER] -= f[STATE_F64.FREEZE_MS];
          f[STATE_F64.FREEZE_MS] -= f[STATE_F64.FREEZE_MS];
          f[STATE_F64.VFX_DT_MS] = f[STATE_F64.SCRATCH_TO_IMPACT] + f[STATE_F64.SCRATCH_LEFTOVER];
          if (!(f[STATE_F64.VFX_DT_MS] < f[STATE_F64.MAX_VFX_DT_MS])) {
            f[STATE_F64.VFX_DT_MS] = f[STATE_F64.MAX_VFX_DT_MS];
          }
          f[STATE_F64.VFX_MS] = p[PLAN_F64.IMPACT_MS] + (f[STATE_F64.VFX_DT_MS] - f[STATE_F64.SCRATCH_TO_IMPACT]);
        } else {
          f[STATE_F64.FREEZE_MS] -= f[STATE_F64.SCRATCH_LEFTOVER];
          f[STATE_F64.VFX_DT_MS] = f[STATE_F64.SCRATCH_TO_IMPACT];
        }
      } else {
        f[STATE_F64.VFX_MS] += f[STATE_F64.VFX_DT_MS];
      }
    } else {
      f[STATE_F64.VFX_MS] += f[STATE_F64.VFX_DT_MS];
    }

    // Step 3: Evaluate ordered phase boundaries & event edges.
    const hooks = this.hooks;

    // 3a. Cast start
    if ((emitted & PhaseEventBit.CAST_START) === 0 && f[STATE_F64.VFX_MS] >= p[PLAN_F64.CAST_START_MS]) {
      emitted |= PhaseEventBit.CAST_START;
      tickEvents |= PhaseEventBit.CAST_START;
      s[STATE_I32.PHASE] = FourPhase.Cast;
    }

    // 3b. Cast visual triggers (up to 32 tracked in FIRED_VISUAL_MASK)
    const trigCount = pi[PLAN_I32.VISUAL_TRIGGER_COUNT];
    if (trigCount > 0) {
      const trigMs = this.plan.visualTriggerMs;
      let firedMask = s[STATE_I32.FIRED_VISUAL_MASK];
      let tickTrigMask = 0;
      for (let i = 0; i < trigCount; i++) {
        const bit = 1 << i;
        if ((firedMask & bit) === 0 && f[STATE_F64.VFX_MS] >= trigMs[i]) {
          firedMask |= bit;
          tickTrigMask |= bit;
        }
      }
      if (tickTrigMask !== 0) {
        s[STATE_I32.FIRED_VISUAL_MASK] = firedMask;
        s[STATE_I32.TICK_VISUAL_MASK] = tickTrigMask;
        emitted |= PhaseEventBit.CAST_VISUAL_TRIGGER;
        tickEvents |= PhaseEventBit.CAST_VISUAL_TRIGGER;
      }
    }

    // 3c. Approach / trajectory start
    if ((emitted & PhaseEventBit.APPROACH_START) === 0 && f[STATE_F64.VFX_MS] >= p[PLAN_F64.APPROACH_START_MS]) {
      emitted |= PhaseEventBit.APPROACH_START;
      tickEvents |= PhaseEventBit.APPROACH_START;
      s[STATE_I32.PHASE] = FourPhase.Approach;
    }

    // 3d. Audio transient (may lead impact when syncAnchorMs > syncOffsetMs)
    if (pi[PLAN_I32.AUDIO_ENABLED] !== 0 && (emitted & PhaseEventBit.AUDIO_TRANSIENT_TRIGGER) === 0) {
      if (p[PLAN_F64.AUDIO_TRIGGER_MS] <= 0 || f[STATE_F64.VFX_MS] >= p[PLAN_F64.AUDIO_TRIGGER_MS]) {
        emitted |= PhaseEventBit.AUDIO_TRANSIENT_TRIGGER;
        tickEvents |= PhaseEventBit.AUDIO_TRANSIENT_TRIGGER;
      }
    }

    // 3e. Impact / climax start
    if ((emitted & PhaseEventBit.IMPACT_START) === 0 && f[STATE_F64.VFX_MS] >= p[PLAN_F64.IMPACT_MS]) {
      emitted |= PhaseEventBit.IMPACT_START;
      tickEvents |= PhaseEventBit.IMPACT_START;
      s[STATE_I32.PHASE] = FourPhase.Impact;

      if (p[PLAN_F64.TARGET_FLASH_MS] > 0) {
        emitted |= PhaseEventBit.TARGET_FLASH_START;
        tickEvents |= PhaseEventBit.TARGET_FLASH_START;
        f[STATE_F64.TARGET_FLASH_REMAINING_MS] = p[PLAN_F64.TARGET_FLASH_MS];
      }
    }

    // 3f. Target flash countdown & end
    if ((emitted & PhaseEventBit.TARGET_FLASH_START) !== 0 && (emitted & PhaseEventBit.TARGET_FLASH_END) === 0) {
      f[STATE_F64.TARGET_FLASH_REMAINING_MS] = p[PLAN_F64.TARGET_FLASH_END_MS] - f[STATE_F64.VFX_MS];
      if (!(f[STATE_F64.TARGET_FLASH_REMAINING_MS] > 0)) {
        f[STATE_F64.TARGET_FLASH_REMAINING_MS] = 0;
        emitted |= PhaseEventBit.TARGET_FLASH_END;
        tickEvents |= PhaseEventBit.TARGET_FLASH_END;
      }
    }

    // 3g. Camera shake: starts once the impact hit-stop has ended (VFX time moves past impact again), never during the hold,
    // then counts down on VFX time.
    if (
      pi[PLAN_I32.SHAKE_ENABLED] !== 0 &&
      (emitted & PhaseEventBit.CAMERA_SHAKE_TRIGGER) === 0 &&
      (emitted & PhaseEventBit.IMPACT_START) !== 0 &&
      (f[STATE_F64.VFX_MS] > p[PLAN_F64.IMPACT_MS] || !(p[PLAN_F64.HIT_STOP_MS] > 0))
    ) {
      emitted |= PhaseEventBit.CAMERA_SHAKE_TRIGGER;
      tickEvents |= PhaseEventBit.CAMERA_SHAKE_TRIGGER;
      f[STATE_F64.SHAKE_REMAINING_MS] = p[PLAN_F64.SHAKE_DURATION_MS];
    }
    if ((emitted & PhaseEventBit.CAMERA_SHAKE_TRIGGER) !== 0 && f[STATE_F64.SHAKE_REMAINING_MS] > 0) {
      f[STATE_F64.SHAKE_REMAINING_MS] = p[PLAN_F64.IMPACT_MS] + p[PLAN_F64.SHAKE_DURATION_MS] - f[STATE_F64.VFX_MS];
      if (!(f[STATE_F64.SHAKE_REMAINING_MS] > 0)) f[STATE_F64.SHAKE_REMAINING_MS] = 0;
    }

    // 3h. Ground decal trigger
    if (pi[PLAN_I32.GROUND_DECAL_ENABLED] !== 0 && (emitted & PhaseEventBit.GROUND_DECAL_TRIGGER) === 0) {
      if (f[STATE_F64.VFX_MS] >= p[PLAN_F64.GROUND_DECAL_MS]) {
        emitted |= PhaseEventBit.GROUND_DECAL_TRIGGER;
        tickEvents |= PhaseEventBit.GROUND_DECAL_TRIGGER;
      }
    }

    // 3i. Aftermath / residual start (waits for impact hit-stop to expire if aftermathMs === impactMs)
    if ((emitted & PhaseEventBit.AFTERMATH_START) === 0 && f[STATE_F64.VFX_MS] >= p[PLAN_F64.AFTERMATH_MS]) {
      if (!(f[STATE_F64.FREEZE_MS] > 0)) {
        emitted |= PhaseEventBit.AFTERMATH_START;
        tickEvents |= PhaseEventBit.AFTERMATH_START;
        s[STATE_I32.PHASE] = FourPhase.Aftermath;
      }
    }

    // 3j. Aftermath dissolve progress & lingering decal cleanup
    if ((emitted & PhaseEventBit.AFTERMATH_START) !== 0) {
      if (p[PLAN_F64.DISSOLVE_DURATION_MS] > 0) {
        f[STATE_F64.DISSOLVE_PROGRESS] = (f[STATE_F64.VFX_MS] - p[PLAN_F64.AFTERMATH_MS]) / p[PLAN_F64.DISSOLVE_DURATION_MS];
        if (!(f[STATE_F64.DISSOLVE_PROGRESS] > 0)) f[STATE_F64.DISSOLVE_PROGRESS] = 0;
        if (!(f[STATE_F64.DISSOLVE_PROGRESS] < 1)) f[STATE_F64.DISSOLVE_PROGRESS] = 1;
      } else {
        f[STATE_F64.DISSOLVE_PROGRESS] = 1;
      }
    }

    if (
      pi[PLAN_I32.GROUND_DECAL_ENABLED] !== 0 &&
      (emitted & PhaseEventBit.GROUND_DECAL_TRIGGER) !== 0 &&
      (emitted & PhaseEventBit.DECAL_CLEANUP) === 0 &&
      f[STATE_F64.VFX_MS] >= p[PLAN_F64.DECAL_CLEANUP_MS] &&
      !(f[STATE_F64.FREEZE_MS] > 0)
    ) {
      emitted |= PhaseEventBit.DECAL_CLEANUP;
      tickEvents |= PhaseEventBit.DECAL_CLEANUP;
    }

    // 3k. Completion
    if (
      (emitted & PhaseEventBit.AFTERMATH_START) !== 0 &&
      f[STATE_F64.VFX_MS] >= p[PLAN_F64.TOTAL_DURATION_MS] &&
      !(f[STATE_F64.FREEZE_MS] > 0)
    ) {
      emitted |= PhaseEventBit.COMPLETE;
      tickEvents |= PhaseEventBit.COMPLETE;
      s[STATE_I32.PHASE] = FourPhase.Complete;
    }

    s[STATE_I32.EMITTED_MASK] = emitted;
    s[STATE_I32.TICK_EVENTS] = tickEvents;

    // Step 4: Update active flags bitmask and normalized phase progress.
    let active = ActiveFlag.NONE;
    if (f[STATE_F64.FREEZE_MS] > 0) active |= ActiveFlag.FROZEN;
    if (f[STATE_F64.TARGET_FLASH_REMAINING_MS] > 0) active |= ActiveFlag.TARGET_FLASH;
    if (f[STATE_F64.SHAKE_REMAINING_MS] > 0) active |= ActiveFlag.CAMERA_SHAKE;
    if ((emitted & PhaseEventBit.GROUND_DECAL_TRIGGER) !== 0 && (emitted & PhaseEventBit.DECAL_CLEANUP) === 0) {
      active |= ActiveFlag.GROUND_DECAL;
    }
    if (
      (emitted & PhaseEventBit.AFTERMATH_START) !== 0 &&
      (emitted & PhaseEventBit.COMPLETE) === 0 &&
      f[STATE_F64.DISSOLVE_PROGRESS] < 1
    ) {
      active |= ActiveFlag.DISSOLVING;
    }
    if ((emitted & PhaseEventBit.COMPLETE) !== 0) active |= ActiveFlag.COMPLETE;
    s[STATE_I32.ACTIVE_FLAGS] = active;

    // Normalized phase progress (0..1) using scratch slots to avoid boxed float merges.
    const phase = s[STATE_I32.PHASE];
    if (phase === FourPhase.Cast) {
      f[STATE_F64.SCRATCH_DENOM] = p[PLAN_F64.CAST_DURATION_MS];
      f[STATE_F64.SCRATCH_NUM] = f[STATE_F64.VFX_MS] - p[PLAN_F64.CAST_START_MS];
      this.writeClampedProgress();
    } else if (phase === FourPhase.Approach) {
      f[STATE_F64.SCRATCH_DENOM] = p[PLAN_F64.APPROACH_DURATION_MS];
      f[STATE_F64.SCRATCH_NUM] = f[STATE_F64.VFX_MS] - p[PLAN_F64.APPROACH_START_MS];
      this.writeClampedProgress();
    } else if (phase === FourPhase.Impact) {
      f[STATE_F64.SCRATCH_DENOM] = p[PLAN_F64.AFTERMATH_MS] - p[PLAN_F64.IMPACT_MS];
      f[STATE_F64.SCRATCH_NUM] = f[STATE_F64.VFX_MS] - p[PLAN_F64.IMPACT_MS];
      this.writeClampedProgress();
    } else if (phase === FourPhase.Aftermath) {
      f[STATE_F64.PHASE_PROGRESS] = f[STATE_F64.DISSOLVE_PROGRESS];
    } else if (phase === FourPhase.Complete) {
      f[STATE_F64.PHASE_PROGRESS] = 1;
    } else {
      f[STATE_F64.PHASE_PROGRESS] = 0;
    }

    // Step 5: Dispatch zero-allocation hooks in deterministic phase order.
    if (hooks !== null && tickEvents !== 0) {
      if ((tickEvents & PhaseEventBit.CAST_START) !== 0 && hooks.onCastStart !== undefined) hooks.onCastStart(this);
      if ((tickEvents & PhaseEventBit.CAST_VISUAL_TRIGGER) !== 0 && hooks.onCastVisualTrigger !== undefined) {
        const mask = s[STATE_I32.TICK_VISUAL_MASK];
        for (let i = 0; i < trigCount; i++) {
          if ((mask & (1 << i)) !== 0) hooks.onCastVisualTrigger(this, i);
        }
      }
      if ((tickEvents & PhaseEventBit.APPROACH_START) !== 0 && hooks.onApproachStart !== undefined) hooks.onApproachStart(this);
      if ((tickEvents & PhaseEventBit.AUDIO_TRANSIENT_TRIGGER) !== 0 && hooks.onAudioTransient !== undefined) hooks.onAudioTransient(this);
      if ((tickEvents & PhaseEventBit.IMPACT_START) !== 0 && hooks.onImpact !== undefined) hooks.onImpact(this);
      if ((tickEvents & PhaseEventBit.HIT_STOP_TRIGGER) !== 0 && hooks.onHitStop !== undefined) hooks.onHitStop(this);
      if ((tickEvents & PhaseEventBit.TARGET_FLASH_START) !== 0 && hooks.onTargetFlashStart !== undefined) hooks.onTargetFlashStart(this);
      if ((tickEvents & PhaseEventBit.CAMERA_SHAKE_TRIGGER) !== 0 && hooks.onCameraShake !== undefined) hooks.onCameraShake(this);
      if ((tickEvents & PhaseEventBit.GROUND_DECAL_TRIGGER) !== 0 && hooks.onGroundDecal !== undefined) hooks.onGroundDecal(this);
      if ((tickEvents & PhaseEventBit.TARGET_FLASH_END) !== 0 && hooks.onTargetFlashEnd !== undefined) hooks.onTargetFlashEnd(this);
      if ((tickEvents & PhaseEventBit.AFTERMATH_START) !== 0 && hooks.onAftermathStart !== undefined) hooks.onAftermathStart(this);
      if ((tickEvents & PhaseEventBit.DECAL_CLEANUP) !== 0 && hooks.onDecalCleanup !== undefined) hooks.onDecalCleanup(this);
      if ((tickEvents & PhaseEventBit.COMPLETE) !== 0 && hooks.onComplete !== undefined) hooks.onComplete(this);
    }

    return tickEvents;
  }

  private writeClampedProgress(): void {
    const f = this.f64;
    if (f[STATE_F64.SCRATCH_DENOM] > 0) {
      f[STATE_F64.PHASE_PROGRESS] = f[STATE_F64.SCRATCH_NUM] / f[STATE_F64.SCRATCH_DENOM];
      if (!(f[STATE_F64.PHASE_PROGRESS] > 0)) f[STATE_F64.PHASE_PROGRESS] = 0;
      if (!(f[STATE_F64.PHASE_PROGRESS] < 1)) f[STATE_F64.PHASE_PROGRESS] = 1;
    } else {
      f[STATE_F64.PHASE_PROGRESS] = 1;
    }
  }
}
