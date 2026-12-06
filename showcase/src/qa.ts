import 'pixi.js/unsafe-eval';
import { Application, Container } from 'pixi.js';
import { createStage } from './stage';
import { qaSideArt } from './qa-side-rig';
import { dummyTexture } from './qa-dummy';
import { TramMaPreview } from './tram-ma-preview';
import { CU_KIEM_QA, CuKiemPreview } from './qa-cu-kiem';
import { QaHeapSampler, formatQaHeap } from './qa-memory';
import { ALLOCATION_LIMIT, ONSET_TOLERANCE_MS, TEXTURE_LIMIT_BYTES, textureGate, strictErrorGate, holdTier, type Gate } from './qa-gates';
import { sampleTramMaCamera } from './tram-ma-camera';
import assets from './qa-assets.json';
import './qa.css';

declare const __QA_BUILD__: string;
const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const round = (n: number) => Math.round(n * 100) / 100;
const AUDIO_EDITION = 'd437d084deda', CONTACT = 118 * 1000 / 30, RELEASE = 122 * 1000 / 30, PERIOD = 6600;
type Preview = TramMaPreview | CuKiemPreview;
const qaHeap = new QaHeapSampler();
const arena = el('arena'), castStatus = el('cast'), state = el('state');
const heading = el<HTMLSelectElement>('heading'), duration = el<HTMLSelectElement>('duration');
const selector = el<HTMLSelectElement>('skill'), preset = el<HTMLSelectElement>('hold-preset');
const currentOverride = () => preset.value === '' ? undefined : Number(preset.value);
const replay = el<HTMLButtonElement>('replay'), measure = el<HTMLButtonElement>('measure');
const allHeadings = el<HTMLButtonElement>('all-headings');
const stop = el<HTMLButtonElement>('stop'), download = el<HTMLButtonElement>('download');
const sound = el<HTMLInputElement>('sound'), loop = el<HTMLInputElement>('loop'), shake = el<HTMLInputElement>('shake');
for (let d = 0; d < 360; d += 45) heading.add(new Option(d + '°', String(d), d === 45, d === 45));
el('build').textContent = 'Build ' + __QA_BUILD__.slice(0, 10);
replay.disabled = measure.disabled = allHeadings.disabled = selector.disabled = preset.disabled = true;
duration.onchange = hint;
const app = new Application();
const world = new Container();
const from = { x: 0, y: 0 }, to = { x: 0, y: 0 };
const ground = { centre: { x: 480, y: 350 }, range: 260, squash: .57735, arenaRadius: 325 };
const layout = { x: 480, top: 0, bottom: 580 };
const ritual = { move: 'open' as const, windup: 0, release: 1400 };
const dimensions = () => arena.clientWidth <= 620 ? 750 : 580;
let height = dimensions(), lastWidth = arena.clientWidth;
let audio: AudioContext | undefined, preview: Preview | undefined;
let isSword = false, runPeriod = PERIOD, runContact = CONTACT, runRelease = RELEASE;
let holdStart = -1, visibleHoldFrames = 0, holdObservedMs: number | undefined, wasFrozen = false;
let holdFirstFrame = -1, holdLastFrame = -1, holdOvershootMs = 0;
let audioClockExpected = false, arenaReady = false, switching = false;
const textureBasis = () => isSword ? (preview instanceof CuKiemPreview ? preview.textureBytes : undefined) : assets.uncompressedRGBA8Bytes;
const transferBasis = () => isSword ? (preview instanceof CuKiemPreview ? preview.transferBytes : undefined)
  : assets.sharedAssetBytes + assets.headingBytes[heading.value as keyof typeof assets.headingBytes];
let scene: ReturnType<typeof createStage> | undefined, busy = false, running = false;
let phase = 0, requested = 300, warm = 0, started = 0, previousFrame = 0, count = 0, spikes = 0;
let maxFrame = 0, sum = 0, progressAt = 0, previousCastMs = -1, cueCount = 0, abortedBy = '';
let rendererInvalidated = false;
let generation = 0, lastRaf = 0, savedSound = true, savedLoop = false;
const intervals = new Float32Array(90000), longFrames = new Float64Array(intervals.length);
const contactLateness = new Float32Array(64);
let nextReplayAudioUi = 0;
let report: Record<string, unknown> | undefined;
type DirectionResult = ReturnType<typeof directionResult>;
let batchIndex = -1, batchResults: DirectionResult[] = [];
const allDirections = [0,45,90,135,180,225,270,315] as const;
const periodOf = () => preview instanceof CuKiemPreview ? preview.periodMs
  : preview?.durationMs !== undefined ? preview.durationMs + 600 : PERIOD;
const edition = () => preview instanceof CuKiemPreview ? preview.soundEdition : AUDIO_EDITION;
const gateLabel = (g: Gate) => g === 'pass' ? 'PASS' : g === 'fail' ? 'FAIL' : 'Chưa xác minh';
const setGate = (id: string, gate: Gate, value: string) => {
  const node = el(id); node.dataset.gate = gate; node.textContent = value;
};
function hint() {
  el('measure-hint').textContent = duration.value === '15'
    ? 'Đo đủ 8 hướng: mỗi hướng 1 vòng đo + 1 vòng làm nóng (~' + Math.ceil(16*periodOf()/1000) + ' giây cả lượt).'
    : 'Đo đủ 8 hướng: 300 giây đo + 8 vòng làm nóng (~' + Math.ceil(300+8*periodOf()/1000) + ' giây cả lượt).';
}
function updateBytes() {
  el('stage-heading').textContent = heading.value + '°';
  const raw = textureBasis(), bytes = transferBasis(), state = textureGate(raw);
  el('texture').textContent = typeof raw === 'number' ? (raw / 1048576).toFixed(2) + ' MiB' : 'Chưa tải hướng này';
  el('transfer').textContent = typeof bytes === 'number' ? (bytes / 1e6).toFixed(2) + ' MB' : 'Chưa tải hướng này';
  setGate('vram-gate',state,state === 'unverified' ? 'Chưa có ước tính' : gateLabel(state) + ' · ' + (raw!/1048576).toFixed(2) + ' / 45 MiB');
}
function clockSnapshot() {
  return preview?.audioTelemetry;
}
function audioSyncSnapshot() {
  return clockSnapshot() ? preview?.audioObserver?.snapshot() ?? null : null;
}
function updateAudioQuality() {
  const a = audioSyncSnapshot();
  if (a?.passed == null) {
    setGate('sync','unverified',currentOverride() ? 'Preset không phát âm' :
      preview?.soundPlaying ? 'Đang đợi mẫu va chạm…' : 'Chưa thu được mẫu âm');
    el('sync-detail').textContent = 'Đo trên AudioWorklet, không phải thời điểm nghe tại loa.';
    return;
  }
  const offset = a.applied_offset_ms ?? 0, gate = a.passed ? 'pass' : 'fail';
  setGate('sync',gate,gateLabel(gate) + ' · Drift ' + (a.last_drift_ms! >= 0 ? '+' : '−') +
    Math.abs(a.last_drift_ms!).toFixed(2) + ' ms · Offset +' + offset.toFixed(2) + ' ms' + (offset ? ' (A15)' : ''));
  el('sync-detail').textContent = a.samples + ' mẫu · Max |drift| ' + a.max_drift_ms!.toFixed(2) +
    ' ms · Mục tiêu < 5 ms · đo ở đầu ra AudioWorklet, không đo loa.';
}
function aggregateAudioSync(rows: readonly DirectionResult[]) {
  const base = rows.find(r => r.audio_sync !== null)?.audio_sync;
  if (!base) return null;
  let samples = 0, total = 0, max = 0, measurable = rows.length === 8, last: number | null = null;
  for (const r of rows) {
    const a = r.audio_sync;
    if (a?.passed == null) { measurable = false; continue; }
    samples += a.samples; total += a.avg_drift_ms! * a.samples;
    max = Math.max(max, a.max_drift_ms!); last = a.last_drift_ms;
  }
  return { ...base, samples, avg_drift_ms: samples ? total/samples : null, max_drift_ms: samples ? max : null,
    last_drift_ms:last, passed: samples && max >= ONSET_TOLERANCE_MS ? false :
      measurable && samples > 0 ? true : null };
}
function updateQuality() {
  const heap = qaHeap.snapshot();
  el('heap').textContent = formatQaHeap(qaHeap) + (heap.netHeapDeltaBytesPerFrame === null ? ''
    : ' · Δ ròng ' + round(heap.netHeapDeltaBytesPerFrame) + ' B/frame (không phải allocation)');
  updateAudioQuality();
  const theoretical = runRelease-runContact, tier = holdTier(theoretical);
  el('cue-time').textContent = (runContact/1000).toFixed(3) + ' s / ' + (runRelease/1000).toFixed(3) + ' s';
  const presetTarget = currentOverride(), validated = presetTarget === undefined || Math.abs(theoretical-presetTarget)<.01;
  const holdGate: Gate = !tier || !validated ? 'fail' : visibleHoldFrames>0 ? 'pass' : 'unverified';
  setGate('hold',holdGate,round(theoretical) + ' ms · ' + (tier ?? 'ngoài chuẩn'));
  el('hold-detail').textContent = visibleHoldFrames ? 'Đã thấy ' + visibleHoldFrames + ' khung giữ; cửa sổ lấy mẫu '
    + (holdObservedMs === undefined ? 'đang đo' : '≈ ' + round(holdObservedMs) + ' ms') : 'Chưa thấy khung giữ trong lượt này.';
}
const legStatus = () => batchIndex < 0 ? '' : 'Hướng ' + (batchIndex + 1) + '/8 · ' + heading.value + '° · ';

function layoutActors() {
  const a = Number(heading.value) * Math.PI / 180;
  const x = Math.cos(a) * ground.range * .5, y = Math.sin(a) * ground.range * ground.squash * .5;
  const c = ground.centre;
  from.x = c.x - x; from.y = c.y - y;
  to.x = c.x + x; to.y = c.y + y;
  scene?.layout();
}
function lock() {
  const locked = rendererInvalidated || busy || phase !== 0 || !preview;
  selector.disabled = preset.disabled = replay.disabled = measure.disabled = allHeadings.disabled = heading.disabled = duration.disabled = sound.disabled = loop.disabled = locked;
  if (!locked && currentOverride() !== undefined) sound.disabled = true;
  stop.disabled = rendererInvalidated || switching || (!busy && phase === 0 && !preview?.active);
}
function textStats(p99?: number) {
  el('fps').textContent = count && sum ? (1000 * count / sum).toFixed(2) : '—';
  el('max').textContent = count ? maxFrame.toFixed(2) + ' ms' : '—';
  el('spikes').textContent = count ? String(spikes) : '—';
  el('p99').textContent = p99 === undefined ? '—' : p99.toFixed(2) + ' ms';
}
function directionResult(reason: string) {
  const ordered = intervals.slice(0, count).sort();
  const p99 = count ? ordered[Math.ceil(count * .99) - 1] : undefined;
  return {
    headingDeg:Number(heading.value), valid:!reason && count>0, invalidReason:reason||null,
    durationRequestedSeconds:requested, durationObservedMs:round(sum), sampleCount:count,
    averageFps:sum ? round(1000*count/sum) : null,
    p99Ms:p99===undefined ? null : round(p99), maxFrameMs:count ? round(maxFrame) : null,
    spikesAtLeast24ms:spikes,
    spikesOver20ms:Array.from(longFrames.subarray(0,count)).flatMap((atMs,i) =>
      atMs<0 ? [] : [{atMs:round(atMs),intervalMs:round(intervals[i])}]),
    visualContactLatenessVsPlaybackClockMs:Array.from(contactLateness.subarray(0,cueCount),round),
    visualContactPhaseDeltaMs:cueCount>1?round(contactLateness[cueCount-1]-contactLateness[0]):null,
    audio_sync:audioSyncSnapshot(),
    audioSchedule:clockSnapshot() ?? null,
    audioScheduleGate:strictErrorGate(clockSnapshot()?.plannedOnsetErrorMs ?? undefined,ONSET_TOLERANCE_MS),
    hitStop:{authoredMs:round(runRelease-runContact),tier:holdTier(runRelease-runContact)??null,
      presetMs:currentOverride()??null,observedFrames:visibleHoldFrames,observedMs:holdObservedMs===undefined?null:round(holdObservedMs),
      firstObservedAtMs:holdFirstFrame<0?null:round(holdFirstFrame),lastObservedAtMs:holdLastFrame<0?null:round(holdLastFrame),lastTransitionResolutionMs:round(holdOvershootMs)},
    heap:qaHeap.snapshot(), allocationLimitBytesPerFrame:ALLOCATION_LIMIT,
    exactAllocationVerified:false, textureRGBA8EstimateBytes:textureBasis()??null,
    textureBudgetBytes:TEXTURE_LIMIT_BYTES, textureEstimateGate:textureGate(textureBasis()),
  };
}
function finish(reason: string) {
  if (!phase) return;
  const hadWindow = phase === 2, multi = batchIndex >= 0;
  const interrupted = phase === 2 ? 'measurement' : busy ? 'setup' : 'warmup';
  const interruptedHeadingDeg = Number(heading.value);
  if (!reason && (!count || !cueCount)) reason = 'thiếu khung tiếp đất trong lượt đo';
  const row = hadWindow ? directionResult(reason) : undefined;
  if (multi && row) batchResults.push(row);
  if (multi && row?.valid && batchIndex < allDirections.length - 1) {
    batchIndex++;
    heading.value = String(allDirections[batchIndex]); updateBytes();
    void startLeg(false);
    return;
  }
  phase = 0; busy = false; generation++;
  abortedBy = reason; batchIndex = -1;
  updateQuality();
  preview?.stop(); running = true; sound.checked = savedSound; loop.checked = savedLoop;
  textStats(row?.p99Ms ?? undefined);
  state.textContent = reason ? 'Lượt đo không hợp lệ: ' + reason
    : multi ? 'Đã đo đủ 8 hướng. Tải JSON để xem số liệu từng hướng.'
    : 'Đã đo xong. Tải JSON để lưu kết quả theo mã build.';
  castStatus.textContent = 'Sẵn sàng.';
  if (row || reason) {
    report = {
      format:'lenhon-vfx-qa/3', mode:multi?'eight-headings':'single-heading',
      build:__QA_BUILD__, audioEdition:edition(), skill:selector.value, holdPresetMs:currentOverride()??null,
      recordedAt:new Date().toISOString(), renderer:app.renderer.name, userAgent:navigator.userAgent,
      ...(multi ? { directions:batchResults, audio_sync:aggregateAudioSync(batchResults) } : row ?? { audio_sync:null }),
      panelWidthCss:lastWidth, resolution:app.renderer.resolution, valid:!abortedBy && (multi?batchResults.length===8:!!row?.valid),
      invalidReason:abortedBy||null,
      interruption:reason ? { headingDeg:interruptedHeadingDeg, phase:interrupted } : null,
      contactMs:runContact, releaseMs:runRelease, measuresPhysicalAudioOutput:false,
      textureRGBA8EstimateBytes:textureBasis()??null, signedOffForLive:false,
    };
    download.disabled = false;
  }
  lock();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  const view = scene, fx = preview;
  if (rendererInvalidated || !view || !fx || (!running && !fx.active)) return;
  const delta = lastRaf ? Math.max(0, now - lastRaf) : 0; lastRaf = now;
  const elapsed = fx.tick(performance.now()), visual = elapsed >= 0 ? elapsed : fx.cameraMs;
  if (fx instanceof CuKiemPreview) fx.fitCamera(layout,1000/height,visual);
  else sampleTramMaCamera(layout, from, to, 1000 / height, visual, fx.launchMs ?? 1400, fx.contactMs ?? runContact, fx.releaseMs ?? runRelease);
  const zoom = height / (layout.bottom - layout.top);
  app.stage.scale.set(zoom); app.stage.pivot.set(layout.x, (layout.top + layout.bottom) / 2); app.stage.position.set(500, height / 2);
  view.backdropEdge.alpha = Math.min(1, Math.max(0, ((layout.bottom - layout.top) / 580 - 1) * 5));
  if (fx instanceof CuKiemPreview) {
    fx.setViewport(layout.x,(layout.top+layout.bottom)/2,Math.max(1000/960,580/540)/zoom);
    fx.drawActors(delta);
  } else {
    view.animate(fx.frozen ? 0 : delta, undefined, undefined, elapsed < 0 ? undefined : elapsed,
      undefined, undefined, fx.directionDeg >= 0 ? (fx.frozen ? fx.contactMs : fx.cameraMs) : undefined, fx.directionDeg);
    view.poseTramMaReceiver(fx.directionDeg < 0 ? Number(heading.value) : fx.directionDeg, fx.cameraMs, fx.contactMs ?? runContact, fx.releaseMs ?? runRelease);
  }
  app.render(); running = false;
  if (fx.frozen && elapsed >= runContact && (phase !== 1 || !busy)) {
    if (!wasFrozen) { holdStart = elapsed; holdFirstFrame = elapsed; visibleHoldFrames = 0; holdObservedMs = undefined; }
    holdLastFrame = elapsed; visibleHoldFrames++;
  } else if (wasFrozen && elapsed >= runRelease && holdStart >= 0) {
    holdObservedMs = elapsed - holdStart;
    holdOvershootMs = delta;
    if (!phase) updateQuality();
  }
  wasFrozen = fx.frozen;
  if (!fx.active && !phase && !busy && !replay.disabled) { stop.disabled = true; castStatus.textContent = 'Sẵn sàng. Bấm Replay để phát lại.'; }
  if (!phase || busy) {
    if (!busy && fx.audioTelemetry && now >= nextReplayAudioUi) {
      nextReplayAudioUi = now + 250; updateAudioQuality();
    }
    return;
  }
  if (audioClockExpected && !fx.soundPlaying) { finish('mất đồng hồ âm thanh'); return; }
  if (phase === 1) {
    if (now - warm < runPeriod) return;
    phase = 2; started = previousFrame = progressAt = now; qaHeap.reset(now); fx.audioObserver?.resetWindow();
    state.textContent = legStatus() + 'Đang đo…';
    return;
  }
  const interval = now - previousFrame;
  if (interval > 0) {
    if (count >= intervals.length) { finish('vượt sức chứa mẫu đo'); return; }
    intervals[count] = interval; longFrames[count] = interval > 20 ? now - started : -1;
    count++; sum += interval; if (interval >= 24) spikes++; maxFrame = Math.max(maxFrame, interval);
    previousFrame = now;
  }
  if (fx.frozen && elapsed >= runContact && elapsed < runRelease && previousCastMs >= 0 && previousCastMs < runContact && cueCount < contactLateness.length) {
    contactLateness[cueCount++] = elapsed - runContact;
  }
  qaHeap.sample(now, count);
  previousCastMs = elapsed;
  if (now - started >= requested * 1000) { finish(''); return; }
  if (now - progressAt >= 1000) {
    state.textContent = legStatus() + 'Đang đo · ' + Math.floor((now - started) / 1000) + ' / ' + requested + ' giây';
    progressAt = now; textStats(); updateQuality();
  }
}
function begin(mode: 'replay' | 'single' | 'all') {
  if (rendererInvalidated || busy || phase || !preview || !scene) return;
  if (mode !== 'replay') {
    savedLoop = loop.checked; savedSound = sound.checked;
    batchResults = [];
    batchIndex = mode === 'all' ? 0 : -1;
    if (batchIndex >= 0) { heading.value = String(allDirections[0]); updateBytes(); }
    requested = batchIndex < 0 ? Number(duration.value) : duration.value === '15' ? periodOf() / 1000 : 300 / 8;
    report = undefined; download.disabled = true;
  }
  void startLeg(mode === 'replay');
}
async function startLeg(replayOnly: boolean) {
  if (!preview || !scene) return;
  const token = ++generation, test = !replayOnly;
  if (test) {
    phase = 1; loop.checked = true; sound.checked = currentOverride() === undefined;
    count = spikes = maxFrame = sum = cueCount = 0; previousCastMs = -1;
    qaHeap.reset(performance.now()); textStats(); state.textContent = legStatus() + 'Đang chuẩn bị lượt làm nóng…';
  }
  const override = currentOverride();
  const useAudio = override === undefined && sound.checked;
  audioClockExpected = test && useAudio;
  holdStart = holdLastFrame = holdFirstFrame = -1; holdObservedMs = undefined; visibleHoldFrames = 0; wasFrozen = false;
  busy = true; lock();
  castStatus.textContent = 'Đang chuẩn bị…';
  try {
    if (useAudio) {
      audio ??= new AudioContext();
      if (audio.state !== 'running') await audio.resume();
    }
    if (token !== generation) return;
    layoutActors(); if (!isSword) scene.prepare(ritual);
    await preview.start(Number(heading.value), useAudio ? audio : undefined, override);
    if (token !== generation) return;
    if (test && useAudio && !preview.soundPlaying) { finish('không mở được âm thanh'); return; }
    runContact = preview.contactMs ?? runContact; runRelease = preview.releaseMs ?? runRelease; runPeriod = periodOf();
    if (test && batchIndex >= 0 && duration.value === '15') requested = runPeriod/1000;
    updateBytes(); updateQuality(); hint();
    castStatus.textContent = preview.soundPlaying ? 'Đang phát · ' + (isSword ? 'Cự Kiếm' : 'Vang Nhẹ')
      : override !== undefined ? 'Đang phát · preset thử hình, không tiếng' : useAudio ? 'Đang phát · không mở được tiếng' : 'Đang phát · tắt tiếng';
    if (test) { warm = performance.now(); state.textContent = legStatus() + 'Đang làm nóng một vòng…'; }
  } catch (error) {
    if (token !== generation) return;
    if (test) finish(error instanceof Error ? error.message : 'không phát được skill');
    else { preview.stop(); running = true; castStatus.textContent = 'Không phát được. Bấm Replay để thử lại.'; }
    console.warn(error);
  } finally { if (token === generation) { busy = false; lock(); } }
}
replay.onclick = () => { begin('replay'); };
measure.onclick = () => { begin('single'); };
allHeadings.onclick = () => { begin('all'); };
stop.onclick = () => {
  if (phase) finish('đã dừng thủ công');
  else { generation++; busy = false; preview?.stop(); running = true; castStatus.textContent = 'Đã dừng.'; lock(); }
};
heading.onchange = () => { updateBytes(); begin('replay'); };
preset.onchange = () => {
  lock();
  el('preset-note').textContent = currentOverride() === undefined ? 'Bản gốc dùng đúng timeline âm thanh đã duyệt.'
    : 'Đang chọn bản thử hình. Âm đã duyệt chỉ phát ở preset Bản gốc + âm.';
  if (preview?.active) begin('replay');
};
sound.onchange = loop.onchange = () => { if (preview?.active) begin('replay'); };
download.onclick = () => {
  if (!report) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type:'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = selector.value + '-qa-' + __QA_BUILD__.slice(0, 10) + '.json';
  document.body.append(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 3000);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && phase) finish('đã rời trang'); });

try {
  await app.init({ width:1000, height, backgroundColor:0x0e1118, antialias:true, autoStart:false,
    resolution:Math.min(devicePixelRatio,2) * lastWidth / 1000, autoDensity:true });
  app.canvas.addEventListener('webglcontextlost', () => {
    // Do not splice an interrupted graphics context back into a valid QA run.
    rendererInvalidated = true;
    if (phase) finish('mất ngữ cảnh WebGL');
    else { generation++; busy = running = false; preview?.stop(); lock(); }
    castStatus.textContent = 'WebGL đã ngắt. Tải lại trang trước khi thử lại.';
  });
  arena.append(app.canvas); app.stage.addChild(world);
  layoutActors(); scene = createStage(world, from, to, { dummy: dummyTexture() }, ground);
  const under = new Container(), over = new Container();
  world.addChildAt(under, Math.min(world.getChildIndex(scene.caster), world.getChildIndex(scene.dummy)));
  world.addChild(over);
  scene.compass.visible = false; // No aiming marks baked onto the QA art.
  const sceneRef = scene;
  const makeTram = () => new TramMaPreview({world, under, over, sideArt:qaSideArt, caster:from, impact:to, dummy:sceneRef.dummy, shake, loop, studioAudioQa:true});
  preview = makeTram(); arenaReady = true; updateBytes(); updateQuality(); hint();
  selector.onchange = async () => {
    if (!arenaReady || busy || phase || rendererInvalidated) return;
    const token = ++generation; busy = switching = true; lock();
    const prior = preview; prior?.stop();
    try {
      await prior?.destroy();
      if (token !== generation) return;
      sceneRef.setSwordStand(undefined);
      sceneRef.poseTramMaReceiver(-1,0,Infinity,Infinity);
      preset.value = '';
      report = undefined; download.disabled = true;
      state.textContent = 'Chưa đo skill này trên thiết bị.';
      el('preset-note').textContent = 'Bản gốc dùng đúng timeline âm thanh đã duyệt.';
      isSword = selector.value === 'cu-kiem';
      ground.range = isSword ? CU_KIEM_QA.stageRange : 260;
      layoutActors();
      preview = isSword ? new CuKiemPreview({world,under,over,caster:from,impact:to,scene:sceneRef,shake,loop}) : makeTram();
      el('skill-name').textContent = isSword ? 'Cự Kiếm' : 'Vạn Kiếm Trảm Ma';
      el('skill-revision').textContent = isSword ? 'v25 · Bản đối chiếu QA' : 'Vang Nhẹ · Bản đã duyệt';
      runContact = isSword ? 4000 : CONTACT; runRelease = isSword ? 4120 : RELEASE;
      visibleHoldFrames = cueCount = 0; holdObservedMs = undefined; qaHeap.reset(performance.now());
      count = spikes = maxFrame = sum = 0; textStats();
      updateBytes(); updateQuality(); hint(); running = true;
      castStatus.textContent = 'Sẵn sàng. Bấm Replay hoặc chọn hướng.';
    } catch (error) { preview = undefined; castStatus.textContent = 'Không chuyển được skill. Tải lại trang.'; console.warn(error); }
    finally { switching = false; if (token === generation) { busy = false; lock(); } }
  };
  let resizePending = false;
  new ResizeObserver(() => {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(() => {
      resizePending = false;
      const w = arena.clientWidth, h = dimensions();
      if (rendererInvalidated || !w || (w === lastWidth && h === height)) return;
      if (phase) finish('kích thước sân đổi trong lúc đo');
      lastWidth = w; height = h;
      app.renderer.resize(1000, h, Math.min(devicePixelRatio,2) * w / 1000);
      running = true;
    });
  }).observe(arena);
  running = true; requestAnimationFrame(frame);
  castStatus.textContent = 'Sẵn sàng. Bấm Replay hoặc chọn hướng.';
  lock();
} catch (error) {
  castStatus.textContent = 'Không khởi tạo được sân thử trên trình duyệt này.';
  console.warn(error);
}
