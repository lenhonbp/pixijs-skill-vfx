// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// SFX Manifest Sync Protocol (lenhon-sfx/1) on the runtime side: AudioBuffers decoded once into a fixed pool indexed by
// integer soundId, and deterministic triggering at
//   trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + INK_A15_SUBMIT_AFTER_OUTPUT_MS
// Loading allocates (fetch, decode, worklet setup). trigger() does not: it only schedules one AudioParam automation event
// on a node built once; the worklet mixes preallocated PCM in fixed voice slots.

/** A15 Safari: ms from submitting audio until it is heard, measured on the ink foley schedule (pixijs-vfx-factory). */
export const INK_A15_SUBMIT_AFTER_OUTPUT_MS = 19.44;
export const SFX_FORMAT = 'lenhon-sfx/1';
export const SFX_TARGET_LUFS = -14, SFX_TRUE_PEAK_LIMIT = -1, SFX_MAX_ONSET_TOLERANCE_MS = 5;

export interface SfxFile { file: string; mime?: string; sha256?: string; onsetMs: number; lufs?: number; truePeakDb?: number; durationMs?: number }
export interface SfxCue {
  id: string; soundId: number; mixDb?: number;
  sync_anchor_ms: number; fits_range_ms?: [number, number];
  target_lufs?: number; true_peak_limit?: number; onset_tolerance_ms?: number;
  files: Record<string, SfxFile>; [key: string]: unknown;
}
export interface SfxManifest {
  format: typeof SFX_FORMAT; formats: string[]; cues: SfxCue[];
  target_lufs?: number; true_peak_limit?: number; onset_tolerance_ms?: number; [key: string]: unknown;
}

/** The ms after a visual event at which its sound must be triggered. */
export function triggerAudioTimestampMs(visualEventTimeMs: number, syncAnchorMs: number, submitAfterOutputMs = INK_A15_SUBMIT_AFTER_OUTPUT_MS): number {
  return visualEventTimeMs - syncAnchorMs + submitAfterOutputMs;
}
/** Safari and every iOS browser use WebKit's audio clock, where the A15 submit offset applies. */
export function isWebKitAudioClock(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return true;
  return /AppleWebKit\//.test(ua) && /Safari\//.test(ua) && !/(Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android)\//.test(ua);
}

/** Throws unless `m` honours the protocol: dense integer soundIds, onset < 5 ms, -14 LUFS target, true peak <= -1 dBTP. */
export function validateSfxManifest(m: SfxManifest): void {
  const fail = (msg: string) => { throw Error(`SFX manifest: ${msg}`); };
  if (!m || m.format !== SFX_FORMAT) fail(`format must be ${SFX_FORMAT}`);
  if (!Array.isArray(m.cues) || !m.cues.length) fail('no cues');
  const seen = new Uint8Array(m.cues.length);
  for (const c of m.cues) {
    const at = `cue ${c.id}`;
    if (!Number.isInteger(c.soundId) || c.soundId < 0 || c.soundId >= m.cues.length || seen[c.soundId]++) fail(`${at}: soundIds must be 0..${m.cues.length - 1}, each once`);
    if (!Number.isFinite(c.sync_anchor_ms) || c.sync_anchor_ms < 0) fail(`${at}: sync_anchor_ms must be a finite ms >= 0`);
    const lufs = c.target_lufs ?? m.target_lufs, peak = c.true_peak_limit ?? m.true_peak_limit, tol = c.onset_tolerance_ms ?? m.onset_tolerance_ms;
    if (lufs !== SFX_TARGET_LUFS) fail(`${at}: target_lufs must be ${SFX_TARGET_LUFS}`);
    if (!(typeof peak === 'number' && peak <= SFX_TRUE_PEAK_LIMIT)) fail(`${at}: true_peak_limit must be <= ${SFX_TRUE_PEAK_LIMIT} dBTP`);
    if (!(typeof tol === 'number' && tol > 0 && tol < SFX_MAX_ONSET_TOLERANCE_MS)) fail(`${at}: onset_tolerance_ms must be within (0, ${SFX_MAX_ONSET_TOLERANCE_MS})`);
    for (const fmt of m.formats) {
      const f = c.files?.[fmt];
      if (!f) fail(`${at}: missing ${fmt} file`);
      if (!(f.onsetMs >= 0 && f.onsetMs < tol!)) fail(`${at}: ${fmt} onset ${f.onsetMs} ms exceeds ${tol} ms`);
      if (f.truePeakDb !== undefined && f.truePeakDb > SFX_TRUE_PEAK_LIMIT) fail(`${at}: ${fmt} true peak ${f.truePeakDb} dBTP exceeds ${SFX_TRUE_PEAK_LIMIT}`);
    }
  }
}

/** First format of `m.formats` the browser decodes. */
export function pickSfxFormat(m: SfxManifest, canPlay: (mime: string) => boolean): string | undefined {
  return m.formats.find(fmt => { const mime = m.cues[0].files[fmt]?.mime; return !!mime && canPlay(mime); });
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
/** Decoded sounds in fixed typed arrays indexed by soundId. */
export class SfxBufferPool {
  readonly buffers: AudioBuffer[];
  readonly onsetFrames: Int32Array;
  readonly syncAnchorMs: Float64Array;
  readonly gain: Float32Array;
  readonly ids: Readonly<Record<string, number>>;
  private constructor(readonly manifest: SfxManifest, buffers: AudioBuffer[], readonly format: string) {
    const n = manifest.cues.length;
    this.buffers = buffers; this.onsetFrames = new Int32Array(n); this.syncAnchorMs = new Float64Array(n); this.gain = new Float32Array(n);
    const ids: Record<string, number> = {};
    for (const c of manifest.cues) {
      const i = c.soundId;
      ids[c.id] = i;
      this.onsetFrames[i] = Math.round(c.files[format].onsetMs * buffers[i].sampleRate / 1000);
      this.syncAnchorMs[i] = c.sync_anchor_ms;
      this.gain[i] = Math.pow(10, (c.mixDb ?? 0) / 20);
    }
    this.ids = ids;
  }
  get size(): number { return this.buffers.length; }
  /** Fetches (sha256-checked when listed), decodes and pools every cue of `manifestUrl`. */
  static async load(context: BaseAudioContext, manifestUrl: string, options: { format?: string; canPlay?: (mime: string) => boolean } = {}): Promise<SfxBufferPool> {
    const res = await fetch(manifestUrl);
    if (!res.ok) throw Error(`${manifestUrl}: HTTP ${res.status}`);
    const manifest = await res.json() as SfxManifest;
    validateSfxManifest(manifest);
    const probe = typeof document === 'undefined' ? null : document.createElement('audio');
    const format = options.format ?? pickSfxFormat(manifest, options.canPlay ?? (mime => !!probe && probe.canPlayType(mime) !== ''));
    if (!format || !manifest.formats.includes(format)) throw Error('SFX manifest: no playable format');
    const buffers = new Array<AudioBuffer>(manifest.cues.length);
    await Promise.all(manifest.cues.map(async c => {
      const f = c.files[format], url = new URL(f.file, new URL(manifestUrl, location.href)).href, r = await fetch(url);
      if (!r.ok) throw Error(`${url}: HTTP ${r.status}`);
      const bytes = await r.arrayBuffer();
      if (f.sha256 && globalThis.crypto?.subtle && hex(await crypto.subtle.digest('SHA-256', bytes)) !== f.sha256) throw Error(`${url}: sha256 mismatch`);
      buffers[c.soundId] = await context.decodeAudioData(bytes);
    }));
    return new SfxBufferPool(manifest, buffers, format);
  }
}

const PROCESSOR = 'lenhon-sfx-voices';
const WORKLET = `class V extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [0, 1, 2, 3].map(i => ({ name: 'trigger' + i, defaultValue: 0, automationRate: 'a-rate' })); }
  constructor(o) {
    super(); const p = o.processorOptions; this.pcm = p.pcm; this.onset = p.onset; this.gain = p.gain;
    this.sound = new Int32Array(p.voices).fill(-1); this.pos = new Int32Array(p.voices); this.next = 0; this.last = new Float32Array(4);
    this.alive = true; this.port.onmessage = () => { this.alive = false; this.pcm = null; };
  }
  start(id) { const v = this.next; this.next = (v + 1) % this.sound.length; this.sound[v] = id; this.pos[v] = this.onset[id]; }
  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0][0], n = out.length;
    for (let i = 0; i < n; i++) {
      for (let l = 0; l < 4; l++) {
        const trig = params['trigger' + l], t = trig.length > 1 ? trig[i] : trig[0];
        if (t !== this.last[l]) { this.last[l] = t; if (t > 0) this.start((t - 1) & 1023); }
      }
      let s = 0;
      for (let v = 0; v < this.sound.length; v++) {
        const id = this.sound[v]; if (id < 0) continue;
        const pcm = this.pcm[id], k = this.pos[v]++;
        if (k >= pcm.length) { this.sound[v] = -1; continue; }
        s += pcm[k] * this.gain[id];
      }
      out[i] = s;
    }
    return true;
  }
}
registerProcessor('${PROCESSOR}', V);`;

/**
 * Plays pooled sounds through one AudioWorkletNode with `voices` fixed slots. `trigger(id, at)` schedules a single
 * automation event (on one of four lanes) and allocates nothing in JS. Mono mix of channel 0 (the protocol's cues are mono).
 */
export class SfxVoices {
  private seq = 0;
  private lane = 0;
  private constructor(readonly context: AudioContext, readonly node: AudioWorkletNode, private readonly lanes: AudioParam[], readonly pool: SfxBufferPool) {}
  static async create(context: AudioContext, pool: SfxBufferPool, options: { voices?: number; destination?: AudioNode } = {}): Promise<SfxVoices> {
    if (pool.size > 1024) throw RangeError('SFX pool holds at most 1024 sounds');
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const pcm = pool.buffers.map(b => b.getChannelData(0).slice());
    const node = new AudioWorkletNode(context, PROCESSOR, {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
      processorOptions: { pcm, onset: pool.onsetFrames, gain: pool.gain, voices: options.voices ?? 8 },
    });
    node.connect(options.destination ?? context.destination);
    return new SfxVoices(context, node, [0, 1, 2, 3].map(i => (node.parameters as unknown as Map<string, AudioParam>).get(`trigger${i}`)!), pool);
  }
  /** Starts sound `id` at AudioContext time `at` (s), from its measured onset. */
  trigger(id: number, at: number): void {
    // Alternate between two codes per sound so back-to-back triggers of the same id still change the parameter value.
    // Four automation lanes, round robin, so cues sharing one timestamp (impact + hold) do not overwrite each other.
    this.lane = (this.lane + 1) & 3;
    if (!this.lane) this.seq ^= 1;
    // A time already past starts at the next render quantum (Web Audio clamps it); reading currentTime would allocate.
    this.lanes[this.lane].setValueAtTime(id + 1 + this.seq * 1024, at);
  }
  /**
   * `trigger(id, times[k])` for a caller in a hot loop: the time stays in its Float64Array up to the Web Audio call, so
   * the caller passes no computed double (V8 boxes one per call it does not inline). `setValueAtTime` itself still takes
   * the time as a heap number: one per cue, at event rate, not per frame.
   */
  triggerFrom(id: number, times: Float64Array, k: number): void {
    this.lane = (this.lane + 1) & 3;
    if (!this.lane) this.seq ^= 1;
    this.lanes[this.lane].setValueAtTime(id + 1 + this.seq * 1024, times[k]);
  }
  /** Schedules sound `id` for a visual event `visualEventTimeMs` after the visual clock origin, which is `originTime` (s) on the audio clock. */
  triggerAtVisual(id: number, visualEventTimeMs: number, originTime: number, submitAfterOutputMs = INK_A15_SUBMIT_AFTER_OUTPUT_MS): void {
    this.trigger(id, originTime + triggerAudioTimestampMs(visualEventTimeMs, this.pool.syncAnchorMs[id], submitAfterOutputMs) / 1000);
  }
  /** Drops every scheduled trigger still in the future (cancelled cast); sounding voices finish. */
  cancel(): void { for (let i = 0; i < 4; i++) this.lanes[i].cancelScheduledValues(this.context.currentTime); }
  destroy(): void { this.cancel(); this.node.port.postMessage('stop'); this.node.disconnect(); }
}
