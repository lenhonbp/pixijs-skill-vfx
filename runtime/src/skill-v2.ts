// SkillSpec v2: creative parameters decoupled from Hard Invariants I1-I5.
// Mirrors schemas/skill.v2.schema.json. Keep the two in sync.

/** Hard invariant constants. Skills cannot override these. */
export const SKILL_V2_VERSION = '2.0.0' as const;
export const ISO_Y_COMPRESSION = 0.57735 as const; // I3: ~1/sqrt(3)
export const ISO_PITCH_DEG = 35.264 as const;      // I3
export const ISO_YAW_DEG = 45 as const;            // I3
export const VRAM_BUDGET_BYTES = 45000000 as const; // I4: strictly < 45000000 B (decimal 45 MB, NOT 45 MiB)
export const DEFAULT_SCORCH_HEX = '#2b231a' as const;

export type SkillCategory = 'kim' | 'moc' | 'hoa' | 'tho' | 'thuy' | 'loi' | 'phong' | 'custom';
export type HexColor = `#${string}`;
export type Layer = 'Ground_Under' | 'Actor' | 'Roof';
export type AnchorName = 'feet_ground' | 'hand' | 'caster' | 'impact';
export type EasingName =
  | 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'easeOutBack' | 'easeInCubic' | 'easeOutCubic' | 'steps';
export type AtlasFormat = 'rgba8' | 'rgba16f' | 'rgb565' | 'bc1' | 'bc3' | 'bc7';

export interface SkillPalette {
  core: HexColor;
  main: HexColor;
  dark: HexColor;
  scorch?: HexColor;
}

export interface SkillProjection {
  kind: 'isometric';
  yCompression: typeof ISO_Y_COMPRESSION;
  pitchDeg: typeof ISO_PITCH_DEG;
  yawDeg: typeof ISO_YAW_DEG;
}

export interface TimelineBeat {
  name: string;
  startMs?: number;
  durationMs: number;
  holdMs: number;
  easing: EasingName;
}

export interface HitStopSpec {
  weight: 'light' | 'heavy' | 'ultimate';
  durationMs: number;
  accumulator: true;
}

export interface EmitterSpec {
  id: string;
  layer: Layer;
  anchor: AnchorName;
  maxParticles: number;
}

export interface MeshSliceSpec {
  id: string;
  layer: Layer;
  slices: number;
}

export interface AtlasRef {
  id: string;
  width: number;
  height: number;
  format: AtlasFormat;
  mipmaps: boolean;
}

export interface SkillVram {
  budgetBytes: typeof VRAM_BUDGET_BYTES;
  atlases: AtlasRef[];
}

export interface SkillInvariants {
  I1: 'zero-gc';
  I2: 'alpha-gating';
  I3: 'isometric-0.57735-35.264-45';
  I4: 'vram-lt-45000000B';
  I5: 'hitstop-accumulator-F';
}

export interface SkillSpecV2 {
  id: string;
  name: string;
  version: typeof SKILL_V2_VERSION;
  category: SkillCategory;
  palette: SkillPalette;
  projection: SkillProjection;
  timeline: TimelineBeat[];
  hitStop?: HitStopSpec;
  emitters: EmitterSpec[];
  meshSlices?: MeshSliceSpec[];
  vram: SkillVram;
  invariants: SkillInvariants;
  hybrid?: HybridSpec;
  lifecycle?: FourPhaseLifecycleSpec;
}

// ---- Generic Four-Phase Animation/Timing Lifecycle (cast <= approach < impact <= aftermath) ----

export const LIFECYCLE_DEFAULT_FPS = 60 as const;
export const LIFECYCLE_DEFAULT_HIT_STOP_MIN_MS = 60 as const;
export const LIFECYCLE_DEFAULT_HIT_STOP_MAX_MS = 90 as const;
export const LIFECYCLE_DEFAULT_HIT_STOP_MS = 75 as const;
export const LIFECYCLE_DEFAULT_TARGET_FLASH_FRAMES = 2 as const;
export const LIFECYCLE_DEFAULT_SHAKE_DURATION_MS = 160 as const;
export const LIFECYCLE_DEFAULT_DISSOLVE_MS = 300 as const;
export const LIFECYCLE_AUDIO_SYNC_OFFSET_MS = 19.44 as const;

export type LifecycleVisualTriggerKind = 'sigil' | 'charge' | 'aura' | 'flash' | 'emitter' | 'custom';
export type LifecycleTrajectoryKind = HybridTrajectoryKind | 'linear';
export type LifecycleShakeEase = 'linear' | 'quadratic' | 'outCubic';

export interface LifecycleVisualTriggerSpec {
  id: string;
  /** Offset in frames relative to cast start. */
  offsetFrames?: number;
  /** Optional offset in ms relative to cast start (overrides offsetFrames). */
  offsetMs?: number;
  kind?: LifecycleVisualTriggerKind;
  layer?: Layer;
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

// ---- Hybrid VFX Rulebook (docs/HYBRID_VFX_RULEBOOK.md); runtime counterpart: kit/hybrid-contract.ts ----

export const HYBRID_RULEBOOK = 'hybrid-vfx-1' as const;
export const HYBRID_AUDIO_SYNC_OFFSET_MS = 19.44 as const; // playhead = visual_time - sfx.sync_anchor + 19.44 ms (A15)
export const HYBRID_ZERO_GC_BYTES_PER_FRAME = 0.5 as const;

export type HybridElement = 'hoa' | 'kim' | 'moc' | 'tho' | 'thuy' | 'bang' | 'loi' | 'phong';
export type HybridBeatName = 'telegraph' | 'release' | 'hold' | 'impact' | 'dissipate';
export type HybridTrajectoryKind = 'ballistic' | 'homing-bezier' | 'instant-beam' | 'orbital';
export type HybridTechnique =
  | 'ribbon-trail' | 'trajectory' | 'noise-field' | 'cellular-spread' | 'spline-growth' | 'l-system'
  | 'particle-vortex' | 'shockwave-ring' | 'wave' | 'lightning' | 'camera-shake' | 'hit-stop';
export type HybridBakedKind =
  | 'impact-burst' | 'climax-burst' | 'shockwave' | 'ground-decal' | 'smoke' | 'lingering-burn'
  | 'socket-fx' | 'debris' | 'weapon-model' | 'aura';
export type HybridLayer = 'Ground_Decal' | 'Actor_Socket' | 'Screen_FX';
export type HybridSocket =
  | 'feet_ground' | 'chest' | 'head' | 'mouth' | 'hand_r' | 'hand_l' | 'weapon_tip' | 'back' | 'overhead';

export interface HybridTrajectorySpec {
  kind: HybridTrajectoryKind;
  isoYRatio: typeof ISO_Y_COMPRESSION;
  shadow: { projection: 'ground-z0'; scale: 'inverse-height'; falloffPx?: number; min?: number };
}

export interface HybridBeatSpec {
  beat: HybridBeatName;
  durationMs: number;
}

export interface HybridProceduralSpec {
  id: string;
  technique: HybridTechnique;
  layer: Layer;
  blend: 'add' | 'normal';
  beat?: HybridBeatName;
}

export interface HybridBakedSpec {
  id: string;
  kind: HybridBakedKind;
  source: 'dot' | 'blender-cycles';
  layer: HybridLayer;
  socket?: HybridSocket;
  beat: HybridBeatName;
  alphaClip: true;
}

export interface HybridSpec {
  rulebook: typeof HYBRID_RULEBOOK;
  element: HybridElement;
  trajectory: HybridTrajectorySpec;
  /** Exactly telegraph, release, hold, impact, dissipate, in that order. */
  lifecycle: HybridBeatSpec[];
  procedural: HybridProceduralSpec[];
  baked: HybridBakedSpec[];
  impact: { authority: 'gameplay'; dedupKey: 'attack_id'; hitStopHandoff: 'accumulator'; audioSyncOffsetMs: typeof HYBRID_AUDIO_SYNC_OFFSET_MS };
  budgets: { zeroGcBytesPerFrame: typeof HYBRID_ZERO_GC_BYTES_PER_FRAME; packResidentBytes: typeof VRAM_BUDGET_BYTES };
}

/** Validator result, as printed by `vfxgate-validate --json`. */
export interface VfxGateResult {
  valid: boolean;
  errors: string[];
}
