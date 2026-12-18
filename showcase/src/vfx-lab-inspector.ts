// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// VFX Lab Inspector for Showcase Runner (vfx.lenhon.dev):
// - Normalized time scrubber (0..1) with play/pause, seek, and 0.25x / 0.5x / 1x speed toggle
// - Frame stepping (, / .) at 24fps and 60fps intervals
// - Hit timestamp navigation ([ / ]) bound to canonical contacts.json v1.0.0 SSOT
// - Dirty rendering optimization: pause stops requestAnimationFrame loop; only re-renders on input/drag
// - V23 5-slot layer visibility toggles (0x1F): GROUND_DECAL, REAR_VFX, FRONT_VFX, BODY_RESIDUAL, DEBRIS_OVERLAY

import {
  ContactTimelineBinder,
  V23_LAYER_MASK_ALL,
  V23_LAYER_SLOTS,
  V23_LAYER_SLOT_BIT,
  deriveContactsManifest,
  normalizeV23LayerMask,
  type ContactsManifest,
  type V23LayerSlot,
} from '../../runtime/src/index';

export const LAB_SPEEDS = [0.25, 0.5, 1] as const;
export type LabSpeed = (typeof LAB_SPEEDS)[number];

export const LAB_STEP_FPS = [24, 60] as const;
export type LabStepFps = (typeof LAB_STEP_FPS)[number];

export interface VfxLabInspectorHooks {
  onTickerModeChange(running: boolean): void;
  onDirtyRender(): void;
  onSeek(normalizedT: number, timeMs: number): void;
  onSpeedChange(speed: LabSpeed): void;
  onLayerMaskChange(mask: number): void;
  onStateChange?: () => void;
}

export class VfxLabInspectorController {
  private _paused = false;
  private _normalizedT = 0;
  private _speed: LabSpeed = 1;
  private _stepFps: LabStepFps = 60;
  private _layerMask: number = V23_LAYER_MASK_ALL;
  private _binder: ContactTimelineBinder;

  constructor(private readonly hooks: VfxLabInspectorHooks, initialContacts?: ContactsManifest) {
    this._binder = new ContactTimelineBinder(
      initialContacts ?? deriveContactsManifest({ effectId: 'idle', durationMs: 1000, hitTimesMs: [] }),
    );
  }

  get paused(): boolean { return this._paused; }
  get normalizedT(): number { return this._normalizedT; }
  get durationMs(): number { return this._binder.durationMs; }
  get timeMs(): number { return this._normalizedT * this._binder.durationMs; }
  get speed(): LabSpeed { return this._speed; }
  get stepFps(): LabStepFps { return this._stepFps; }
  get layerMask(): number { return this._layerMask; }
  get contacts(): ContactsManifest { return this._binder.manifest; }
  get binder(): ContactTimelineBinder { return this._binder; }
  get contactCount(): number { return this._binder.count; }

  setContacts(manifest: ContactsManifest): void {
    this._binder = new ContactTimelineBinder(manifest);
    this._normalizedT = 0;
    this.hooks.onStateChange?.();
  }

  /** Called by the active playback loop (non-paused) to mirror live progress onto the scrubber. */
  syncLiveProgress(elapsedMs: number): void {
    if (this._paused) return;
    const dur = this._binder.durationMs;
    const t = dur > 0 ? Math.max(0, Math.min(1, elapsedMs / dur)) : 0;
    this._normalizedT = t;
    this.hooks.onStateChange?.();
  }

  pause(): void {
    if (this._paused) return;
    this._paused = true;
    this.hooks.onTickerModeChange(false);
    this.hooks.onStateChange?.();
  }

  play(): void {
    if (!this._paused) return;
    this._paused = false;
    this.hooks.onTickerModeChange(true);
    this.hooks.onStateChange?.();
  }

  togglePlayPause(): boolean {
    if (this._paused) this.play();
    else this.pause();
    return !this._paused;
  }

  seek(normalizedT: number): number {
    const clamped = normalizedT < 0 ? 0 : normalizedT > 1 ? 1 : normalizedT;
    this._normalizedT = clamped;
    this._binder.seek(clamped);
    this.hooks.onSeek(clamped, clamped * this._binder.durationMs);
    this.hooks.onDirtyRender();
    this.hooks.onStateChange?.();
    return clamped;
  }

  stepFrame(direction: -1 | 1): number {
    this.pause();
    const durSec = Math.max(0.001, this._binder.durationMs / 1000);
    const stepT = 1 / (this._stepFps * durSec);
    return this.seek(this._normalizedT + direction * stepT);
  }

  jumpPrevContact(): number {
    if (this._binder.count === 0) return this._normalizedT;
    this.pause();
    return this.seek(this._binder.prevContactT(this._normalizedT));
  }

  jumpNextContact(): number {
    if (this._binder.count === 0) return this._normalizedT;
    this.pause();
    return this.seek(this._binder.nextContactT(this._normalizedT));
  }

  setSpeed(speed: LabSpeed): void {
    if (!LAB_SPEEDS.includes(speed)) return;
    this._speed = speed;
    this.hooks.onSpeedChange(speed);
    this.hooks.onStateChange?.();
  }

  setStepFps(fps: LabStepFps): void {
    if (!LAB_STEP_FPS.includes(fps)) return;
    this._stepFps = fps;
    this.hooks.onStateChange?.();
  }

  setLayerMask(mask: number): number {
    const normalized = normalizeV23LayerMask(mask);
    this._layerMask = normalized;
    this.hooks.onLayerMaskChange(normalized);
    if (this._paused) this.hooks.onDirtyRender();
    this.hooks.onStateChange?.();
    return normalized;
  }

  toggleLayerSlot(slot: V23LayerSlot): number {
    const bit = V23_LAYER_SLOT_BIT[slot];
    return this.setLayerMask(this._layerMask ^ bit);
  }

  /** Triggers a single on-demand render while paused (e.g. pointer drag / camera pan). */
  requestDirtyRender(): void {
    if (this._paused) this.hooks.onDirtyRender();
  }

  exportContactsJson(): string {
    return JSON.stringify(this._binder.manifest, null, 2);
  }
}

export interface MountedVfxLabInspector {
  controller: VfxLabInspectorController;
  root: HTMLElement;
  refresh(): void;
  destroy(): void;
}

const SLOT_LABELS: Record<V23LayerSlot, string> = {
  GROUND_DECAL: 'GROUND_DECAL',
  REAR_VFX: 'REAR_VFX',
  FRONT_VFX: 'FRONT_VFX',
  BODY_RESIDUAL: 'BODY_RESIDUAL',
  DEBRIS_OVERLAY: 'DEBRIS_OVERLAY',
};

export function mountVfxLabInspector(
  host: HTMLElement,
  hooks: Omit<VfxLabInspectorHooks, 'onStateChange'>,
  stageElement?: HTMLElement,
): MountedVfxLabInspector {
  const root = document.createElement('section');
  root.id = 'vfx-lab-inspector';
  root.className = 'vfx-lab-inspector';
  root.setAttribute('aria-label', 'VFX Lab Inspector');
  root.innerHTML = `
    <div class="lab-row lab-transport">
      <button type="button" id="lab-play-pause" class="lab-btn" aria-pressed="false" title="Play / Pause (pauses RAF loop)">Pause</button>
      <div class="lab-scrubber-wrap">
        <input id="lab-scrubber" type="range" min="0" max="1" step="0.001" value="0" aria-label="Normalized effect timeline" />
        <div id="lab-contact-markers" class="lab-contact-markers" aria-hidden="true"></div>
      </div>
      <span id="lab-time-readout" class="lab-readout">t=0.000 · 0ms</span>
    </div>
    <div class="lab-row lab-controls">
      <div class="lab-group" role="group" aria-label="Playback speed">
        ${LAB_SPEEDS.map(s => `<button type="button" class="lab-chip" data-lab-speed="${s}" aria-pressed="${s === 1}">${s}x</button>`).join('')}
      </div>
      <div class="lab-group" role="group" aria-label="Frame stepping">
        <button type="button" id="lab-step-back" class="lab-btn" title="Step back one frame (,)">, -1f</button>
        <button type="button" id="lab-step-fwd" class="lab-btn" title="Step forward one frame (.)">. +1f</button>
        ${LAB_STEP_FPS.map(f => `<button type="button" class="lab-chip" data-lab-fps="${f}" aria-pressed="${f === 60}">${f}fps</button>`).join('')}
      </div>
      <div class="lab-group" role="group" aria-label="Contact hit navigation">
        <button type="button" id="lab-prev-hit" class="lab-btn" title="Previous contact/hit point ([)">[ Hit</button>
        <button type="button" id="lab-next-hit" class="lab-btn" title="Next contact/hit point (])">Hit ]</button>
        <span id="lab-hit-count" class="lab-readout">0 hits</span>
      </div>
    </div>
    <div class="lab-row lab-layers" role="group" aria-label="V23 layer visibility toggles (0x1F)">
      <span class="lab-label">V23 Layers (<span id="lab-mask-hex">0x1F</span>):</span>
      ${V23_LAYER_SLOTS.map(slot => `<button type="button" class="lab-chip lab-slot" data-lab-slot="${slot}" aria-pressed="true">${SLOT_LABELS[slot]}</button>`).join('')}
    </div>
  `;
  host.append(root);

  const playPauseBtn = root.querySelector<HTMLButtonElement>('#lab-play-pause')!;
  const scrubber = root.querySelector<HTMLInputElement>('#lab-scrubber')!;
  const markersEl = root.querySelector<HTMLElement>('#lab-contact-markers')!;
  const readoutEl = root.querySelector<HTMLElement>('#lab-time-readout')!;
  const hitCountEl = root.querySelector<HTMLElement>('#lab-hit-count')!;
  const maskHexEl = root.querySelector<HTMLElement>('#lab-mask-hex')!;
  const stepBackBtn = root.querySelector<HTMLButtonElement>('#lab-step-back')!;
  const stepFwdBtn = root.querySelector<HTMLButtonElement>('#lab-step-fwd')!;
  const prevHitBtn = root.querySelector<HTMLButtonElement>('#lab-prev-hit')!;
  const nextHitBtn = root.querySelector<HTMLButtonElement>('#lab-next-hit')!;
  const speedBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lab-speed]'));
  const fpsBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lab-fps]'));
  const slotBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lab-slot]'));

  let lastContactsRef: ContactsManifest | undefined;

  function renderMarkers(manifest: ContactsManifest) {
    if (lastContactsRef === manifest) return;
    lastContactsRef = manifest;
    markersEl.innerHTML = '';
    for (let i = 0; i < manifest.contacts.length; i++) {
      const c = manifest.contacts[i];
      const dot = document.createElement('span');
      dot.className = 'lab-contact-dot';
      dot.style.left = `${(c.t * 100).toFixed(2)}%`;
      dot.title = `${c.type} @ t=${c.t.toFixed(3)} (${Math.round(c.timeMs ?? c.t * manifest.duration)}ms)`;
      markersEl.append(dot);
    }
  }

  let controller!: VfxLabInspectorController;
  function refresh() {
    playPauseBtn.textContent = controller.paused ? 'Play' : 'Pause';
    playPauseBtn.setAttribute('aria-pressed', String(controller.paused));
    scrubber.value = controller.normalizedT.toFixed(4);
    readoutEl.textContent = `t=${controller.normalizedT.toFixed(3)} · ${Math.round(controller.timeMs)}ms`;
    hitCountEl.textContent = `${controller.contactCount} hit${controller.contactCount === 1 ? '' : 's'}`;
    maskHexEl.textContent = `0x${controller.layerMask.toString(16).toUpperCase().padStart(2, '0')}`;
    for (const btn of speedBtns) btn.setAttribute('aria-pressed', String(Number(btn.dataset.labSpeed) === controller.speed));
    for (const btn of fpsBtns) btn.setAttribute('aria-pressed', String(Number(btn.dataset.labFps) === controller.stepFps));
    for (const btn of slotBtns) {
      const slot = btn.dataset.labSlot as V23LayerSlot;
      btn.setAttribute('aria-pressed', String((controller.layerMask & V23_LAYER_SLOT_BIT[slot]) !== 0));
    }
    renderMarkers(controller.contacts);
  }

  controller = new VfxLabInspectorController({
    ...hooks,
    onStateChange: refresh,
  });

  playPauseBtn.onclick = () => controller.togglePlayPause();
  scrubber.oninput = () => {
    controller.pause();
    controller.seek(Number(scrubber.value));
  };
  stepBackBtn.onclick = () => controller.stepFrame(-1);
  stepFwdBtn.onclick = () => controller.stepFrame(1);
  prevHitBtn.onclick = () => controller.jumpPrevContact();
  nextHitBtn.onclick = () => controller.jumpNextContact();
  for (const btn of speedBtns) {
    btn.onclick = () => controller.setSpeed(Number(btn.dataset.labSpeed) as LabSpeed);
  }
  for (const btn of fpsBtns) {
    btn.onclick = () => controller.setStepFps(Number(btn.dataset.labFps) as LabStepFps);
  }
  for (const btn of slotBtns) {
    btn.onclick = () => controller.toggleLayerSlot(btn.dataset.labSlot as V23LayerSlot);
  }

  // Dirty render on pointer drag over the stage while paused
  const onPointerMove = (event: PointerEvent) => {
    if (event.buttons !== 0 && controller.paused) controller.requestDirtyRender();
  };
  stageElement?.addEventListener('pointermove', onPointerMove);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.key === ',' || event.key === '<') {
      event.preventDefault();
      controller.stepFrame(-1);
    } else if (event.key === '.' || event.key === '>') {
      event.preventDefault();
      controller.stepFrame(1);
    } else if ((event.key === '[' || event.key === ']') && !event.shiftKey && controller.contactCount > 0) {
      event.preventDefault();
      if (event.key === '[') controller.jumpPrevContact();
      else controller.jumpNextContact();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  refresh();

  return {
    controller,
    root,
    refresh,
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      stageElement?.removeEventListener('pointermove', onPointerMove);
      root.remove();
    },
  };
}
