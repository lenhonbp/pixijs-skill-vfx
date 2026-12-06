# Allocation telemetry on the QA runner

The on-page `performance.memory.usedJSHeapSize` sample is a Chromium-only
**heap-size observation**. The HUD reads it no more than once every two
seconds of the measured window. The JSON gives start, last, sampled peak,
net change, sample count, covered frame span, and downward sample count.
GC can erase evidence of continuous allocations. Quantization, shared
isolate work, and GC can perturb or hide the trend. In particular, neither a
flat/negative heap delta nor writes to preallocated TypedArrays prove
Zero-GC. On browsers without this legacy API, heap observation is **N/A**.
The on-page allocation gate is always **unverified**.

## Actual Chromium allocation sampling

Run the profiler against the same QA source revision. Generate maps only
for local profiling; the regular deployment does not need them.

```sh
npm run build:showcase -- --sourcemap --outDir /tmp/lenhon-dist-qa-profile
CHROMIUM_PATH=/path/to/chromium node showcase/test/qa-memory-audit.mjs \
  --dist /tmp/lenhon-dist-qa-profile --skill van-kiem-tram-ma --heading 45 \
  --duration 15 --sampling-interval 128 --out /tmp/qa-memory.json
node --test showcase/test/qa-memory.test.mjs
```

This runner clicks the actual QA measurement control, waits for a warmed
measurement window, samples V8 JS allocations using CDP
[HeapProfiler.startSampling](https://chromedevtools.github.io/devtools-protocol/tot/HeapProfiler/#method-startSampling),
then validates the export. Both GC-collection flags are enabled, so sampled
objects collected during the run are retained in the profile. It reports
sample counts, V8 probability-scaled byte estimates divided by the measured
RAF frame count, and the profiler/measurement window lengths. DevTools
polling and transition work can enter the profile; in particular, do not
treat FPS from a profiled run as device performance.

With source maps, the allocation estimate is separated into direct
`runtime/src` leaf sites, direct showcase sites, Pixi, other mapped JS and
unmapped stacks. The whole-page total also includes QA and rendering;
unmapped stacks are not silently credited to runtime. Native, GPU, and
external allocations are not measured. A calibrated independent runtime
test would be required to apply a strict release gate. At 0.5 B/frame, a
900-frame run allocates 450 B, which spans only about 3.5 expected events
at a 128 B sampling interval; a few or zero samples cannot certify a pass.
`sampled-over-budget` flags a Chromium estimate with at least 12 attributed
samples and a reasonable window match; it is not an exact counter. Use
`--strict` to reject a flagged (exit 2) or unverified (exit 3) result; no
sample is ever promoted to a strict pass. JavaScriptCore, physical iPhone
13 mini behavior, and audio-output latency remain separate device QA.
