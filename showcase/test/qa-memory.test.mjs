// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QaHeapSampler, formatQaHeap } from '../src/qa-memory.ts';

test('chromium heap deltas are rate limited and cannot pass the allocation gate', ()=>{
  let n=0;
  const heap=new QaHeapSampler(()=>[32_000,36_096,30_976][n++],250);
  heap.reset(0);
  assert.equal(n,1);
  assert.equal(heap.sample(16,1),false);
  assert.equal(heap.sample(249,14),false);
  assert.equal(heap.sample(250,15),true);
  assert.equal(heap.sample(499,29),false);
  assert.equal(heap.sample(500,30),true);
  const out=heap.snapshot();
  assert.equal(out.availability,'available');
  assert.equal(out.sampleCount,3);
  assert.equal(out.observedFrameSpan,30);
  assert.equal(out.netHeapDeltaBytes,-1024);
  assert.equal(out.downwardSamples,1);
  assert.equal(out.sampledPeakHeapBytes,36096);
  assert.equal(out.allocatedBytesPerFrame,null);
  assert.equal(out.allocationGate,'unverified');
  assert.equal(formatQaHeap(heap),'Heap Δ -1.0 KiB · Zero-GC chưa đo');
});

test('unsupported browser shows N/A rather than zero and does not keep probing', ()=>{
  let n=0;
  const heap=new QaHeapSampler(()=>{n++;return Number.NaN});
  heap.reset(1000);
  assert.equal(heap.sample(6000,300),false);
  assert.equal(n,1);
  assert.equal(heap.snapshot().availability,'unavailable');
  assert.equal(heap.snapshot().netHeapDeltaBytes,null);
  assert.equal(heap.snapshot().allocatedBytesPerFrame,null);
  assert.equal(formatQaHeap(heap),'Heap N/A · Zero-GC chưa đo');
});
