// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// What a skill writes down for the four-phase lifecycle: cast <= approach < impact <= aftermath. Played by four-phase-lifecycle.ts.

export const LIFECYCLE_DEFAULT_FPS = 60 as const;
export const LIFECYCLE_DEFAULT_HIT_STOP_MIN_MS = 60 as const;
export const LIFECYCLE_DEFAULT_HIT_STOP_MAX_MS = 90 as const;
export const LIFECYCLE_DEFAULT_HIT_STOP_MS = 75 as const;
export const LIFECYCLE_DEFAULT_TARGET_FLASH_FRAMES = 2 as const;
export const LIFECYCLE_DEFAULT_SHAKE_DURATION_MS = 160 as const;
export const LIFECYCLE_DEFAULT_DISSOLVE_MS = 300 as const;
export const LIFECYCLE_AUDIO_SYNC_OFFSET_MS = 19.44 as const;

export type LifecycleVisualTriggerKind = 'sigil' | 'charge' | 'aura' | 'flash' | 'emitter' | 'custom';
export type LifecycleTrajectoryKind = 'ballistic' | 'homing-bezier' | 'instant-beam' | 'orbital' | 'linear';
export type LifecycleShakeEase = 'linear' | 'quadratic' | 'outCubic';

export interface LifecycleVisualTriggerSpec {
  id: string;
  /** Offset in frames relative to cast start. */
  offsetFrames?: number;
  /** Optional offset in ms relative to cast start (overrides offsetFrames). */
  offsetMs?: number;
  kind?: LifecycleVisualTriggerKind;
  layer?: 'Ground_Under' | 'Actor' | 'Roof';
}

export interface CastPhaseSpec {
  /** Cast/build-up start frame. */
  castStart: number;
  /** Optional ms override for castStart. */
  castStartMs?: number;
  /** Cast/build-up duration in frames. */
  castDurationFrames?: number;
  /** Optional cast/build-up duration in ms (overrides castDurationFrames). */
  castDurationMs?: number;
  /** Visual triggers scheduled during cast/build-up (max 32). */
  visualTriggers?: LifecycleVisualTriggerSpec[];
}

export interface ApproachPhaseSpec {
  /** Approach/trajectory start frame. */
  approachStart: number;
  /** Optional ms override for approachStart. */
  approachStartMs?: number;
  /** Trajectory duration in frames. */
  trajectoryDurationFrames?: number;
  /** Optional trajectory duration in ms (overrides trajectoryDurationFrames; defaults to impact - approach). */
  trajectoryDurationMs?: number;
  trajectoryKind?: LifecycleTrajectoryKind;
}

export interface ImpactCameraShakeSpec {
  intensityPx: number;
  durationMs: number;
  ease?: LifecycleShakeEase;
}

export interface ImpactGroundDecalSpec {
  enabled: boolean;
  triggerOffsetMs?: number;
  layer?: 'Ground_Under' | 'Ground_Decal';
  socket?: 'feet_ground';
}

export interface ImpactAudioSpec {
  /** sfx.sync_anchor_ms: transient offset inside the SFX clip. */
  syncAnchorMs: number;
  /** Audio sync compensation offset in ms (default 19.44 ms). */
  syncOffsetMs?: number;
  cueId?: string;
}

export interface ImpactPhaseSpec {
  /** Impact/climax frame. */
  impactFrame: number;
  /** Optional ms override for impactFrame. */
  impactMs?: number;
  /** Impact hit-stop duration in ms (default band 60-90 ms, default 75 ms; max 250 ms). */
  hitStopMs?: number;
  /** Target flash duration in frames (default 2 frames). */
  targetFlashFrames?: number;
  /** Optional ms override for target flash duration. */
  targetFlashMs?: number;
  cameraShake?: ImpactCameraShakeSpec;
  groundDecal?: ImpactGroundDecalSpec;
  audio?: ImpactAudioSpec;
}

export interface AftermathPhaseSpec {
  /** Aftermath/residual start frame. */
  aftermathFrame: number;
  /** Optional ms override for aftermathFrame. */
  aftermathMs?: number;
  /** Dissolve duration in frames. */
  dissolveDurationFrames?: number;
  /** Optional dissolve duration in ms (overrides dissolveDurationFrames; default 300 ms). */
  dissolveDurationMs?: number;
  /** Lingering decal cleanup delay from aftermath start, in frames. */
  decalCleanupFrames?: number;
  /** Optional lingering decal cleanup delay from aftermath start, in ms (defaults to dissolveDurationMs). */
  decalCleanupMs?: number;
}

export interface FourPhaseLifecycleSpec {
  /** Reference frame rate for frame-to-ms conversion (default 60, range 1..240). */
  fps?: number;
  cast: CastPhaseSpec;
  approach: ApproachPhaseSpec;
  impact: ImpactPhaseSpec;
  aftermath: AftermathPhaseSpec;
}
