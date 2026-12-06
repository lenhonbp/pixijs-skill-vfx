// SPDX-License-Identifier: MIT
import processorUrl from './qa-audio-processor.js?url&no-inline';
import {
  INK_A15_SUBMIT_AFTER_OUTPUT_MS, SFX_MAX_ONSET_TOLERANCE_MS, SFX_TARGET_LUFS, SFX_TRUE_PEAK_LIMIT,
} from '../../runtime/src/sfx-pool';
import type { TramAudioTiming } from './qa-tram-audio';

export const QA_STEM_TRAM = 0, QA_STEM_CU = 1;
type SoundId = typeof QA_STEM_TRAM | typeof QA_STEM_CU;
export type DecodedStem = { buffer: AudioBuffer; syncAnchorMs: number; onsetMs: number | null; lufs: number; truePeakDbtp: number };
const CAPACITY = 128, STRIDE = 3;
const engines = new WeakMap<AudioContext, Promise<QaAudioBus>>();

export function qaAudioBus(context: AudioContext): Promise<QaAudioBus> {
  const existing = engines.get(context);
  if (existing) return existing;
  const init = QaAudioBus.init(context).catch(error => { engines.delete(context); throw error; });
  engines.set(context, init);
  return init;
}

export function driftFromReceiptMs(actualOnsetFrame: number, decodedOnsetFrame: number,
  startSeconds: number, periodFrames: number, cycle: number, rate: number): number {
  const idealFrame = startSeconds * rate + periodFrames * cycle + decodedOnsetFrame;
  const rounded = Math.round(idealFrame);
  // Int32 ring storage wraps after ~12h at 48 kHz. Subtract in the same ring, keep sub-sample precision.
  return (((actualOnsetFrame - rounded) | 0) + rounded - idealFrame) * 1000 / rate;
}

export class QaAudioBus {
  private readonly loaded: Array<Promise<DecodedStem> | undefined> = [undefined, undefined];
  private readonly pending: Array<((value: void) => void) | undefined> = [undefined, undefined];
  private readonly buffers: Array<DecodedStem | undefined> = [undefined, undefined];
  private readonly markers = new Int32Array(2).fill(-1);
  private readonly command: AudioParam;
  private serial = 0;
  private token = 0;
  private read = 0;
  private periodFrames = 0;
  private marker = -1;
  private sourceLufs: number | null = null;
  private sourcePeak: number | null = null;
  private windowStart = 0;
  private observed = 0;
  private total = 0;
  private max = 0;
  private last = 0;
  private faulty = false;
  private invalid = false;
  private timing?: TramAudioTiming;

  private constructor(private readonly context: AudioContext, node: AudioWorkletNode, private readonly ring: Int32Array) {
    this.command = (node.parameters as unknown as Map<string, AudioParam>).get('command')!;
    this.node = node;
    node.port.onmessage = ({data}) => { this.pending[data as SoundId]?.(); };
    node.onprocessorerror = () => { this.faulty = true; };
  }
  private readonly node: AudioWorkletNode;

  static async init(context: AudioContext): Promise<QaAudioBus> {
    if (!crossOriginIsolated || typeof SharedArrayBuffer === 'undefined' || !context.audioWorklet)
      throw Error('Đo audio sync cần AudioWorklet và trang QA cách ly COOP/COEP');
    await context.audioWorklet.addModule(processorUrl);
    const memory = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * (1 + CAPACITY * STRIDE));
    const node = new AudioWorkletNode(context, 'lenhon-qa-master-stem', {
      numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[1], processorOptions:{ring:memory},
    });
    const bus = new QaAudioBus(context, node, new Int32Array(memory));
    node.connect(context.destination);
    return bus;
  }

  /** Fetch, decode and publish each integer slot once before any trigger. PCM mirror allocated here only. */
  load(id: SoundId, get: () => Promise<DecodedStem>): Promise<DecodedStem> {
    const cached = this.loaded[id];
    if (cached) return cached;
    const installing = get().then(async stem => {
      if (stem.buffer.numberOfChannels !== 1 || stem.buffer.sampleRate !== this.context.sampleRate)
        throw Error('QA stem must be mono at the AudioContext rate');
      if (!Number.isFinite(stem.lufs) || !Number.isFinite(stem.truePeakDbtp) || stem.truePeakDbtp >= SFX_TRUE_PEAK_LIMIT)
        throw Error('QA stem missing mastering evidence or above true-peak limit');
      const pcm = stem.buffer.getChannelData(0).slice();
      const marker = stem.onsetMs === null ? -1 : Math.round(stem.onsetMs * this.context.sampleRate / 1000);
      if (marker < 0 || marker >= pcm.length) throw Error('QA stem missing decoded contact onset');
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { this.pending[id] = undefined; reject(Error('QA worklet preload timed out')); }, 2000);
        this.pending[id] = () => { clearTimeout(timer); this.pending[id] = undefined; resolve(); };
        this.node.port.postMessage({id, pcm, marker}, [pcm.buffer]);
      });
      this.buffers[id] = stem;
      this.markers[id] = marker;
      return stem;
    }).catch(error => { this.loaded[id] = undefined; throw error; });
    this.loaded[id] = installing;
    return installing;
  }

  play(id: SoundId, looping: boolean, timing: TramAudioTiming): number {
    const stem = this.buffers[id];
    if (!stem || this.faulty) throw Error('QA audio pool is not ready');
    this.sourceLufs = stem.lufs; this.sourcePeak = stem.truePeakDbtp;
    this.periodFrames = stem.buffer.length;
    this.marker = this.markers[id];
    this.timing = timing;
    this.token = ((++this.serial & 0xfffff) << 3) | (looping ? 4 : 0) | (id + 1);
    this.resetWindow();
    this.command.setValueAtTime(this.token, timing.scheduledAtSeconds);
    return this.token;
  }
  playing(token: number): boolean { return !!token && token === this.token && !this.faulty; }
  stop(token: number): void {
    if (!token || token !== this.token) return;
    const now = this.context.currentTime;
    this.command.cancelScheduledValues(now);
    this.command.setValueAtTime(0, now);
    this.token = 0;
  }

  resetWindow(): void {
    this.read = Atomics.load(this.ring, 0);
    this.windowStart = Math.round(this.context.currentTime * this.context.sampleRate);
    this.observed = this.total = this.max = this.last = 0;
    this.invalid = false;
  }
  private poll(): void {
    const at = Atomics.load(this.ring, 0), timing = this.timing;
    if (at - this.read > CAPACITY) { this.read = at; this.invalid = true; return; }
    if (!this.token || !timing) { this.read = at; return; }
    const rate = this.context.sampleRate;
    while (this.read < at) {
      const slot = 1 + (this.read++ & (CAPACITY - 1)) * STRIDE;
      if (Atomics.load(this.ring, slot) !== this.token) continue;
      const frame = Atomics.load(this.ring, slot + 1);
      if (((frame - this.windowStart) | 0) < 0) continue;
      const cycle = Atomics.load(this.ring, slot + 2);
      const drift = driftFromReceiptMs(frame, this.marker, timing.scheduledAtSeconds, this.periodFrames, cycle, rate);
      const abs = Math.abs(drift);
      ++this.observed; this.total += abs; this.last = drift;
      if (abs > this.max) this.max = abs;
    }
  }
  snapshot() {
    this.poll();
    const measured = this.observed > 0 && !this.invalid && !this.faulty;
    return {
      sync_anchor_ms: this.timing?.syncAnchorMs ?? null,
      ink_a15_offset_ms: INK_A15_SUBMIT_AFTER_OUTPUT_MS,
      applied_offset_ms: this.timing?.correctionMs ?? null,
      avg_drift_ms: measured ? this.total / this.observed : null,
      max_drift_ms: measured ? this.max : null,
      last_drift_ms: measured ? this.last : null,
      onset_tolerance_ms: SFX_MAX_ONSET_TOLERANCE_MS,
      passed: measured ? this.max < SFX_MAX_ONSET_TOLERANCE_MS : null,
      samples: this.observed,
      decoded_anchor_error_ms: this.timing?.plannedOnsetErrorMs ?? null,
      target_lufs: SFX_TARGET_LUFS,
      true_peak_limit: SFX_TRUE_PEAK_LIMIT,
      clock: 'audio-worklet-output-sample' as const,
      source_lufs: this.sourceLufs,
      source_true_peak_dbtp: this.sourcePeak,
      physical_output_verified: false as const,
    };
  }
}
