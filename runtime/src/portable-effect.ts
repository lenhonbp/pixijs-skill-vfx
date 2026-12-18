// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Canonical Portable Effect Contract: deterministic warm(), cast(), update(dt), renderAt(t), setLayerMask(), dispose().

import { V23_LAYER_MASK_ALL } from './v23-layers.js';
import {
  ContactTimelineBinder,
  validateContactsManifest,
  type ContactCallback,
  type ContactsManifest,
} from './contacts.js';

export const PortableEffectState = {
  IDLE: 0,
  WARMED: 1,
  ACTIVE: 2,
  DISPOSED: 3,
} as const;

export const PortableStateField = {
  ELAPSED_MS: 0,
  DURATION_MS: 1,
  SPEED: 2,
  FROM_X: 3,
  FROM_Y: 4,
  TO_X: 5,
  TO_Y: 6,
  NORMALIZED_T: 7,
  DT_MS: 8,
} as const;

export const PortableIntField = {
  LIFECYCLE: 0,
  LAYER_MASK: 1,
  SEED: 2,
} as const;

export type PortableEffectStateValue = typeof PortableEffectState[keyof typeof PortableEffectState];

export interface PortableCastParams {
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  speed?: number;
  seed?: number;
  layerMask?: number;
}

export interface PortableAudioBridge {
  cancelAll(): void;
  dispose?(): void;
}

export interface PortableEffect {
  readonly effectId: string;
  readonly durationMs: number;
  readonly contacts: ContactsManifest;
  readonly lifecycleState: PortableEffectStateValue;
  readonly layerMask: number;
  readonly normalizedTime: number;
  warm(): void;
  cast(params?: PortableCastParams): void;
  cancel?(): void;
  update(dtMs: number): boolean;
  renderAt(normalizedT: number): void;
  setLayerMask(mask: number): void;
  dispose(): void;
}

export interface PortableEffectAdapterConfig {
  effectId: string;
  contacts: ContactsManifest;
  audioBridge?: PortableAudioBridge;
  onWarm?: () => void;
  onCast?: (state: Float64Array, ints: Int32Array) => void;
  onCancel?: (state: Float64Array, ints: Int32Array) => void;
  onRenderAt: (state: Float64Array, ints: Int32Array) => void;
  onLayerMask?: (mask: number) => void;
  onContact?: ContactCallback;
  onDispose?: () => void;
}

const ST_ELAPSED_MS = PortableStateField.ELAPSED_MS;
const ST_DURATION_MS = PortableStateField.DURATION_MS;
const ST_SPEED = PortableStateField.SPEED;
const ST_FROM_X = PortableStateField.FROM_X;
const ST_FROM_Y = PortableStateField.FROM_Y;
const ST_TO_X = PortableStateField.TO_X;
const ST_TO_Y = PortableStateField.TO_Y;
const ST_NORMALIZED_T = PortableStateField.NORMALIZED_T;
const ST_DT_MS = PortableStateField.DT_MS;

const INT_LIFECYCLE = PortableIntField.LIFECYCLE;
const INT_LAYER_MASK = PortableIntField.LAYER_MASK;
const INT_SEED = PortableIntField.SEED;

export class PortableEffectAdapter implements PortableEffect {
  readonly effectId: string;
  readonly durationMs: number;
  readonly contacts: ContactsManifest;
  readonly binder: ContactTimelineBinder;
  readonly state: Float64Array;
  readonly ints: Int32Array;
  private audioBridgeRef: PortableAudioBridge | null;
  private onWarmCb: (() => void) | null;
  private onCastCb: ((state: Float64Array, ints: Int32Array) => void) | null;
  private onCancelCb: ((state: Float64Array, ints: Int32Array) => void) | null;
  private onRenderAtCb: ((state: Float64Array, ints: Int32Array) => void) | null;
  private onLayerMaskCb: ((mask: number) => void) | null;
  private onContactCb: ContactCallback | null;
  private onDisposeCb: (() => void) | null;

  constructor(config: PortableEffectAdapterConfig) {
    validateContactsManifest(config.contacts);
    this.audioBridgeRef = config.audioBridge ?? null;
    this.onWarmCb = config.onWarm ?? null;
    this.onCastCb = config.onCast ?? null;
    this.onCancelCb = config.onCancel ?? null;
    this.onRenderAtCb = config.onRenderAt;
    this.onLayerMaskCb = config.onLayerMask ?? null;
    this.onContactCb = config.onContact ?? null;
    this.onDisposeCb = config.onDispose ?? null;
    this.effectId = config.effectId;
    this.durationMs = config.contacts.duration;
    this.contacts = config.contacts;
    this.binder = new ContactTimelineBinder(config.contacts);
    this.state = new Float64Array(9);
    this.state[ST_DURATION_MS] = this.durationMs;
    this.state[ST_SPEED] = 1;
    this.ints = new Int32Array(3);
    this.ints[INT_LIFECYCLE] = PortableEffectState.IDLE;
    this.ints[INT_LAYER_MASK] = V23_LAYER_MASK_ALL;
    this.ints[INT_SEED] = 1;
  }

  get lifecycleState(): PortableEffectStateValue {
    return this.ints[INT_LIFECYCLE] as PortableEffectStateValue;
  }

  get layerMask(): number {
    return this.ints[INT_LAYER_MASK];
  }

  get normalizedTime(): number {
    return this.state[ST_NORMALIZED_T];
  }

  warm(): void {
    if (this.ints[INT_LIFECYCLE] === PortableEffectState.DISPOSED) {
      throw new Error(`PortableEffect(${this.effectId}): cannot warm after dispose()`);
    }
    if (this.ints[INT_LIFECYCLE] >= PortableEffectState.WARMED) return;
    this.onWarmCb?.();
    this.ints[INT_LIFECYCLE] = PortableEffectState.WARMED;
  }

  /** Interrupts an active cast: stops active audio voices, resets timeline/trails via onCancel, and returns to WARMED. */
  cancel(): void {
    const iv = this.ints;
    if (iv[INT_LIFECYCLE] !== PortableEffectState.ACTIVE) return;
    const s = this.state;
    this.audioBridgeRef?.cancelAll();
    this.binder.reset();
    s[ST_ELAPSED_MS] = 0;
    s[ST_NORMALIZED_T] = 0;
    s[ST_DT_MS] = 0;
    iv[INT_LIFECYCLE] = PortableEffectState.WARMED;
    this.onCancelCb?.(s, iv);
  }

  cast(params?: PortableCastParams): void {
    const iv = this.ints;
    if (iv[INT_LIFECYCLE] === PortableEffectState.DISPOSED) {
      throw new Error(`PortableEffect(${this.effectId}): cannot cast after dispose()`);
    }
    if (iv[INT_LIFECYCLE] === PortableEffectState.ACTIVE) {
      this.cancel();
    } else if (iv[INT_LIFECYCLE] === PortableEffectState.IDLE) {
      this.warm();
    }
    const s = this.state;
    s[ST_ELAPSED_MS] = 0;
    s[ST_NORMALIZED_T] = 0;
    s[ST_DT_MS] = 0;
    if (params) {
      if (params.speed !== undefined && params.speed > 0) s[ST_SPEED] = params.speed;
      if (params.fromX !== undefined) s[ST_FROM_X] = params.fromX;
      if (params.fromY !== undefined) s[ST_FROM_Y] = params.fromY;
      if (params.toX !== undefined) s[ST_TO_X] = params.toX;
      if (params.toY !== undefined) s[ST_TO_Y] = params.toY;
      if (params.seed !== undefined) iv[INT_SEED] = params.seed | 0;
      if (params.layerMask !== undefined) iv[INT_LAYER_MASK] = params.layerMask & V23_LAYER_MASK_ALL;
    }
    this.binder.reset();
    iv[INT_LIFECYCLE] = PortableEffectState.ACTIVE;
    this.onCastCb?.(s, iv);
    this.onRenderAtCb?.(s, iv);
  }

  updateFromState(): boolean {
    const iv = this.ints;
    if (iv[INT_LIFECYCLE] !== PortableEffectState.ACTIVE) return false;
    const s = this.state;
    const dtMs = s[ST_DT_MS];
    const step = dtMs > 0 ? dtMs * s[ST_SPEED] : 0;
    let elapsed = s[ST_ELAPSED_MS] + step;
    const dur = s[ST_DURATION_MS];
    let finished = false;
    if (elapsed >= dur) {
      elapsed = dur;
      finished = true;
    }
    const normT = dur > 0 ? elapsed / dur : 1;
    s[ST_ELAPSED_MS] = elapsed;
    s[ST_NORMALIZED_T] = normT;
    this.binder.clock[0] = normT;
    this.binder.evaluateClock(this.onContactCb ?? undefined);
    this.onRenderAtCb?.(s, iv);
    if (finished) {
      iv[INT_LIFECYCLE] = PortableEffectState.WARMED;
      return false;
    }
    return true;
  }

  update(dtMs: number): boolean {
    this.state[ST_DT_MS] = dtMs;
    return this.updateFromState();
  }

  renderFromState(): void {
    const iv = this.ints;
    if (iv[INT_LIFECYCLE] === PortableEffectState.DISPOSED) return;
    if (iv[INT_LIFECYCLE] === PortableEffectState.IDLE) this.warm();
    const s = this.state;
    const raw = s[ST_NORMALIZED_T];
    const clamped = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    s[ST_NORMALIZED_T] = clamped;
    s[ST_ELAPSED_MS] = clamped * s[ST_DURATION_MS];
    this.binder.clock[0] = clamped;
    this.binder.seekClock();
    this.onRenderAtCb?.(s, iv);
  }

  renderAt(normalizedT: number): void {
    this.state[ST_NORMALIZED_T] = normalizedT;
    this.renderFromState();
  }

  setLayerMask(mask: number): void {
    if (this.ints[INT_LIFECYCLE] === PortableEffectState.DISPOSED) return;
    const normalized = (mask | 0) & V23_LAYER_MASK_ALL;
    this.ints[INT_LAYER_MASK] = normalized;
    this.onLayerMaskCb?.(normalized);
  }

  dispose(): void {
    if (this.ints[INT_LIFECYCLE] === PortableEffectState.DISPOSED) return;
    if (this.ints[INT_LIFECYCLE] === PortableEffectState.ACTIVE) {
      this.cancel();
    } else {
      this.audioBridgeRef?.cancelAll();
    }
    const disposeCb = this.onDisposeCb;
    const bridge = this.audioBridgeRef;
    this.onWarmCb = null;
    this.onCastCb = null;
    this.onCancelCb = null;
    this.onRenderAtCb = null;
    this.onLayerMaskCb = null;
    this.onContactCb = null;
    this.onDisposeCb = null;
    this.audioBridgeRef = null;
    this.binder.reset();
    this.state.fill(0);
    this.ints.fill(0);
    this.ints[INT_LIFECYCLE] = PortableEffectState.DISPOSED;
    bridge?.dispose?.();
    disposeCb?.();
  }
}

export function createPortableEffectAdapter(config: PortableEffectAdapterConfig): PortableEffectAdapter {
  return new PortableEffectAdapter(config);
}

export function assertPortableEffectContract(effect: unknown): asserts effect is PortableEffect {
  if (!effect || typeof effect !== 'object') {
    throw new Error('PortableEffect: instance must be an object');
  }
  const e = effect as Record<string, unknown>;
  for (const method of ['warm', 'cast', 'update', 'renderAt', 'setLayerMask', 'dispose']) {
    if (typeof e[method] !== 'function') {
      throw new Error(`PortableEffect: missing required method "${method}()"`);
    }
  }
  validateContactsManifest(e.contacts);
}
