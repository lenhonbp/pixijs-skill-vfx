// SPDX-License-Identifier: MIT
// Chromium's legacy heap usage is a page/isolate observation, not allocation
// throughput. GC, quantization, and other frame work all affect these samples.
type HeapPerformance = Performance & { readonly memory?: { readonly usedJSHeapSize?: number } };

function chromiumHeapUsed(): number {
  return (performance as HeapPerformance).memory?.usedJSHeapSize ?? Number.NaN;
}

export class QaHeapSampler {
  private nextAt = Infinity;
  private firstBytes = 0;
  private lastBytes = 0;
  private peakBytes = 0;
  private firstFrame = 0;
  private lastFrame = 0;
  private samples = 0;
  private downwardSamples = 0;
  private unavailable = false;

  private readonly readUsedBytes: () => number;
  readonly intervalMs: number;

  constructor(readUsedBytes: () => number = chromiumHeapUsed, intervalMs = 2000) {
    if (!Number.isFinite(intervalMs) || intervalMs < 250) throw new RangeError('Heap sampling intervals must be at least 250 ms');
    this.intervalMs = intervalMs;
    this.readUsedBytes = readUsedBytes;
  }

  reset(nowMs: number): void {
    this.nextAt = nowMs;
    this.firstBytes = this.lastBytes = this.peakBytes = 0;
    this.firstFrame = this.lastFrame = this.samples = this.downwardSamples = 0;
    this.unavailable = false;
    this.sample(nowMs, 0);
  }

  /** Call from the measured RAF only. This produces no diagnostic objects. */
  sample(nowMs: number, frameCount: number): boolean {
    if (this.unavailable || !Number.isFinite(nowMs) || nowMs < this.nextAt) return false;
    this.nextAt = nowMs + this.intervalMs;
    const bytes = this.readUsedBytes();
    if (!Number.isFinite(bytes) || bytes < 0) {
      this.unavailable = true;
      return true;
    }
    if (!this.samples) {
      this.firstBytes = this.peakBytes = bytes;
      this.firstFrame = frameCount;
    } else if (bytes < this.lastBytes) {
      this.downwardSamples++;
    }
    if (bytes > this.peakBytes) this.peakBytes = bytes;
    this.lastBytes = bytes;
    this.lastFrame = frameCount;
    this.samples++;
    return true;
  }

  snapshot() {
    const span = this.lastFrame - this.firstFrame, delta = this.lastBytes - this.firstBytes;
    return {
      source: 'performance.memory.usedJSHeapSize' as const,
      availability: this.unavailable ? 'unavailable' : this.samples ? 'available' : 'not-sampled',
      sampleIntervalMs: this.intervalMs,
      sampleCount: this.samples,
      observedFrameSpan: span,
      firstHeapBytes: this.samples ? this.firstBytes : null,
      lastHeapBytes: this.samples ? this.lastBytes : null,
      sampledPeakHeapBytes: this.samples ? this.peakBytes : null,
      netHeapDeltaBytes: this.samples > 1 ? delta : null,
      netHeapDeltaBytesPerFrame: this.samples > 1 && span > 0 ? delta / span : null,
      downwardSamples: this.downwardSamples,
      allocatedBytesPerFrame: null,
      allocationBudgetBytesPerFrameExclusive: .5,
      allocationGate: 'unverified' as const,
    };
  }
}

/** Format only from the HUD's existing low-frequency update, not per frame. */
export function formatQaHeap(sampler: QaHeapSampler): string {
  const data = sampler.snapshot();
  const delta = data.netHeapDeltaBytes;
  if (data.availability === 'unavailable') return 'Heap N/A · Zero-GC chưa đo';
  if (delta === null) return 'Chờ mẫu heap · Zero-GC chưa đo';
  const value = delta / 1024;
  return 'Heap Δ ' + (value > 0 ? '+' : '') + value.toFixed(1) + ' KiB · Zero-GC chưa đo';
}
