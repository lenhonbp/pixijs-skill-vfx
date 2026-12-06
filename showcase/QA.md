# VFX QA — stable branch

Cloudflare Pages branch `qa/vfx` owns the one QA entry point. The showroom
branch, previous preview branches and library exports are not modified by
promoting a candidate to this branch. The root emits one QA HTML page, no
catalog/packs pointer, and only the approved candidate's assets.

## Candidate and promotion

1. Approve the effect and final sound before enqueueing it here. Keep the
   original staged commit, approved WAV hash and runtime cue timings in the
   candidate's manifest/receipt.
2. Review all eight headings. On the target phone, run 300 s with the page
   foregrounded. Export JSON with the build, heading, renderer, raw spike
   offsets, FPS, max and p99. Rerun on a resize, interruption or audio fallback.
   No result is an automatic release approval.
3. A browser frame sample is presentation cadence, not a measurement of
   acoustic A/V latency, actual GPU residency, hot-path allocations or thermal
   state. Record physical sync and speaker audition separately. Record .vfxb
   size and actual gate results before presenting the release decision.
4. Promote the same verified pack by digest only after studio sign-off. Never
   rebuild as part of swapping the live catalog pointer. Keep previous builds
   for rollback without using their immutable URLs as the default review link.

## Current candidate

Vạn Kiếm Trảm Ma · Vang Nhẹ, audio reference `2004bd7`.
One approved WAV used for all eight angles. Preview f118 contact and f122
release, one shared 6.6 s audio/visual loop (including the 600 ms silent gap).
The browser warms one full loop before starting measurement.

```sh
npm run typecheck
npm run build:showcase
CHROMIUM_PATH=/path/to/chromium node showcase/test/qa-hub.mjs
```

## Eight-heading pass

Use the dedicated button rather than changing direction mid-measurement.
The quick pass measures one full 6.6 s loop in every direction. Endurance
measures 37.5 s in each direction (300 s of samples). Each direction gets
one extra warm-up loop, excluded from the export. The JSON retains eight
separate records. A manual stop, tab hide or lost audio clock invalidates
the batch. Reactions and target rigs are QA-only, not baked gameplay.

## Studio telemetry

- The selector switches Trảm Ma / Cự Kiếm on one Pixi application. It disposes the previous preview and its direction assets before selecting another. Cự Kiếm loads the existing v25 signed/immutable release. No live catalog is pulled into QA.
- **Bản gốc + âm** uses the matching approved audio and authored freeze (Trảm Ma 133⅓ ms; Cự Kiếm 120 ms). Light 50 ms (40–60), Heavy 95 ms (80–110) and Ultimate 150 ms (120–250) are visual-only diagnostic presets, not rebakes.
- **Audio Sync** uses one persistent mono AudioWorklet and two fixed integer PCM slots. Decode and manifest validation run during skill preparation before an audio-enabled cast or timed run, then the pool retains the decoded assets across replay and direction changes. The two approved full-cast stems are legacy assets: Trảm Ma maps to slot 0 from the staged WAV manifest; Cự Kiếm maps to slot 1 after binding its signed audio manifest hash to the loaded .vfxb. No embedded SFX-ID field is claimed for those legacy packs.
- iOS WebKit schedules with `visual_event_ms - sync_anchor_ms + 19.44` on the AudioContext clock, without adding output latency twice. The worklet writes the actual rendered contact sample position to a fixed shared ring. The HUD/JSON reconstruct the effective trigger timestamp from that position (subtracting the decoded contact marker), and compare it to the planned trigger per loop. This is digital render timing, not an acoustic measurement or display-to-speaker verdict.
- `audio_sync` includes signed last drift, mean/max absolute drift, count, planned anchor residual, applied offset, measured file loudness/true peak and strict `max < 5 ms` PASS. No measured sample = null, not PASS. The warm-up loop is excluded. The published WAVs are not remastered by QA. Mastering target is −14 LUFS and true peak strictly below −1 dBTP. Trảm Ma approved WAV measures −14.3 LUFS / −2.8 dBTP (EBU R128); the signed Cự Kiếm v25 manifest records −14.0 LUFS / −2.0498 dBTP.
- Audio QA requires secure, isolated WebKit/Chromium with AudioWorklet and SharedArrayBuffer; the QA branch serves COOP/COEP. Audio trigger/readout creates no new JavaScript buffers, nodes or message objects after initialization. Browser-internal allocations and the full `<0.5 B/frame` gate are not certified by this timing probe. Mobile Safari A15 and external synchronized speaker capture are separate checks.
- The texture badge is strict below **45 MiB = 47,185,920 bytes**, base RGBA8 estimate only. It does not represent total GPU residency or override a smaller per-pack factory ceiling. Report exact transfer bytes separately.
- Chromium `performance.memory` is sampled at low frequency when present. Net heap growth is neither allocated bytes nor a zero-allocation verdict. The report labels exact allocation unverified; use the separate CDP sampling runner for build-specific scoped evidence. Do not label Safari unsupported data as zero.
- A lost WebGL context stops the current run, preserves completed rows, and marks the report invalid with heading and phase. Reload the page before resuming. A direction is invalid if the measurement saw no actual rendered contact during hit-stop.
