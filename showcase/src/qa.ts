import 'pixi.js/unsafe-eval';
import { Application, Container } from 'pixi.js';
import { createStage } from './stage';
import { qaSideArt } from './qa-side-rig';
import { dummyTexture } from './qa-dummy';
import { TramMaPreview } from './tram-ma-preview';
import { sampleTramMaCamera } from './tram-ma-camera';
import assets from './qa-assets.json';
import './qa.css';

declare const __QA_BUILD__: string;
const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const round = (n: number) => Math.round(n * 100) / 100;
const AUDIO_EDITION = 'd437d084deda', CONTACT = 118 * 1000 / 30, RELEASE = 122 * 1000 / 30, PERIOD = 6600;
const arena = el('arena'), castStatus = el('cast'), state = el('state');
const heading = el<HTMLSelectElement>('heading'), duration = el<HTMLSelectElement>('duration');
const replay = el<HTMLButtonElement>('replay'), measure = el<HTMLButtonElement>('measure');
const allHeadings = el<HTMLButtonElement>('all-headings');
const stop = el<HTMLButtonElement>('stop'), download = el<HTMLButtonElement>('download');
const sound = el<HTMLInputElement>('sound'), loop = el<HTMLInputElement>('loop'), shake = el<HTMLInputElement>('shake');
for (let d = 0; d < 360; d += 45) heading.add(new Option(d + '°', String(d), d === 45, d === 45));
el('build').textContent = 'Build ' + __QA_BUILD__.slice(0, 10);
el('texture').textContent = (assets.uncompressedRGBA8Bytes / 1e6).toFixed(2) + ' MB';
function updateBytes() {
  el('stage-heading').textContent = heading.value + '°';
  const bytes = assets.sharedAssetBytes + assets.headingBytes[heading.value as keyof typeof assets.headingBytes];
  el('transfer').textContent = (bytes / 1e6).toFixed(2) + ' MB';
}
updateBytes();
replay.disabled = measure.disabled = allHeadings.disabled = true;
function hint() {
  el('measure-hint').textContent = duration.value === '15'
    ? 'Đo đủ 8 hướng: một lượt 6,6 giây mỗi hướng, khoảng 53 giây đo, chưa tính làm nóng.'
    : 'Đo đủ 8 hướng: tổng 300 giây đo, chia đều 37,5 giây mỗi hướng, chưa tính làm nóng.';
}
duration.onchange = hint;
hint();

const app = new Application();
const world = new Container();
const from = { x: 0, y: 0 }, to = { x: 0, y: 0 };
const ground = { centre: { x: 480, y: 350 }, range: 260, squash: .57735, arenaRadius: 325 };
const layout = { x: 480, top: 0, bottom: 580 };
const ritual = { move: 'open' as const, windup: 0, release: 1400 };
const dimensions = () => arena.clientWidth <= 620 ? 750 : 580;
let height = dimensions(), lastWidth = arena.clientWidth;
let audio: AudioContext | undefined, preview: TramMaPreview | undefined;
let scene: ReturnType<typeof createStage> | undefined, busy = false, running = false;
let phase = 0, requested = 300, warm = 0, started = 0, previousFrame = 0, count = 0, spikes = 0;
let maxFrame = 0, sum = 0, progressAt = 0, previousCastMs = -1, cueCount = 0, abortedBy = '';
let generation = 0, lastRaf = 0, savedSound = true, savedLoop = false;
const intervals = new Float32Array(90000), longFrames = new Float64Array(intervals.length);
const contactLateness = new Float32Array(64);
let report: Record<string, unknown> | undefined;
type DirectionResult = ReturnType<typeof directionResult>;
let batchIndex = -1, batchResults: DirectionResult[] = [];
const allDirections = [0,45,90,135,180,225,270,315] as const;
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
  const locked = busy || phase !== 0 || !preview;
  replay.disabled = measure.disabled = allHeadings.disabled = heading.disabled = duration.disabled = sound.disabled = loop.disabled = locked;
  stop.disabled = !busy && phase === 0 && !preview?.active;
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
  };
}
function finish(reason: string) {
  if (!phase) return;
  const hadWindow = phase === 2, multi = batchIndex >= 0;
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
  preview?.stop(); running = true; sound.checked = savedSound; loop.checked = savedLoop;
  textStats(row?.p99Ms ?? undefined);
  state.textContent = reason ? 'Lượt đo không hợp lệ: ' + reason
    : multi ? 'Đã đo đủ 8 hướng. Tải JSON để xem số liệu từng hướng.'
    : 'Đã đo xong. Tải JSON để lưu kết quả theo mã build.';
  castStatus.textContent = 'Sẵn sàng.';
  if (row || (multi && batchResults.length)) {
    report = {
      format:'lenhon-vfx-qa/2', mode:multi?'eight-headings':'single-heading',
      build:__QA_BUILD__, audioEdition:AUDIO_EDITION, skill:'van-kiem-tram-ma',
      recordedAt:new Date().toISOString(), renderer:app.renderer.name, userAgent:navigator.userAgent,
      ...(multi ? { directions:batchResults } : row ?? {}),
      panelWidthCss:lastWidth, resolution:app.renderer.resolution, valid:!abortedBy && (multi?batchResults.length===8:!!row?.valid),
      invalidReason:abortedBy||null,
      contactMs:CONTACT, releaseMs:RELEASE, measuresPhysicalAudioOutput:false,
      textureRGBA8EstimateBytes:assets.uncompressedRGBA8Bytes, signedOffForLive:false,
    };
    download.disabled = false;
  }
  lock();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  const view = scene, fx = preview;
  if (!view || !fx || (!running && !fx.active)) return;
  const delta = lastRaf ? Math.max(0, now - lastRaf) : 0; lastRaf = now;
  const elapsed = fx.tick(performance.now()), visual = elapsed >= 0 ? elapsed : fx.cameraMs;
  sampleTramMaCamera(layout, from, to, 1000 / height, visual, fx.launchMs ?? 1400, fx.contactMs ?? CONTACT, fx.releaseMs ?? RELEASE);
  const zoom = height / (layout.bottom - layout.top);
  app.stage.scale.set(zoom); app.stage.pivot.set(layout.x, (layout.top + layout.bottom) / 2); app.stage.position.set(500, height / 2);
  view.backdropEdge.alpha = Math.min(1, Math.max(0, ((layout.bottom - layout.top) / 580 - 1) * 5));
  view.animate(fx.frozen ? 0 : delta, undefined, undefined, elapsed < 0 ? undefined : elapsed,
    undefined, undefined, fx.directionDeg >= 0 ? (fx.frozen ? fx.contactMs : fx.cameraMs) : undefined, fx.directionDeg);
  view.poseTramMaReceiver(fx.directionDeg < 0 ? Number(heading.value) : fx.directionDeg, fx.cameraMs, fx.contactMs ?? CONTACT, fx.releaseMs ?? RELEASE);
  app.render(); running = false;
  if (!fx.active && !phase && !busy && !replay.disabled) { stop.disabled = true; castStatus.textContent = 'Sẵn sàng. Bấm Replay để phát lại.'; }
  if (!phase || busy) return;
  if (!fx.soundPlaying) { finish('mất đồng hồ âm thanh'); return; }
  if (phase === 1) {
    if (now - warm < PERIOD) return;
    phase = 2; started = previousFrame = progressAt = now;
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
  if (elapsed >= CONTACT && previousCastMs >= 0 && previousCastMs < CONTACT && cueCount < contactLateness.length) {
    contactLateness[cueCount++] = elapsed - CONTACT;
  }
  previousCastMs = elapsed;
  if (now - started >= requested * 1000) { finish(''); return; }
  if (now - progressAt >= 1000) {
    state.textContent = legStatus() + 'Đang đo · ' + Math.floor((now - started) / 1000) + ' / ' + requested + ' giây';
    progressAt = now; textStats();
  }
}
function begin(mode: 'replay' | 'single' | 'all') {
  if (busy || phase || !preview || !scene) return;
  if (mode !== 'replay') {
    savedLoop = loop.checked; savedSound = sound.checked;
    batchResults = [];
    batchIndex = mode === 'all' ? 0 : -1;
    if (batchIndex >= 0) { heading.value = String(allDirections[0]); updateBytes(); }
    requested = batchIndex < 0 ? Number(duration.value) : duration.value === '15' ? PERIOD / 1000 : 300 / 8;
    report = undefined; download.disabled = true;
  }
  void startLeg(mode === 'replay');
}
async function startLeg(replayOnly: boolean) {
  if (!preview || !scene) return;
  const token = ++generation, test = !replayOnly;
  if (test) {
    phase = 1; loop.checked = sound.checked = true;
    count = spikes = maxFrame = sum = cueCount = 0; previousCastMs = -1;
    textStats(); state.textContent = legStatus() + 'Đang chuẩn bị lượt làm nóng…';
  }
  busy = true; lock();
  castStatus.textContent = 'Đang chuẩn bị…';
  try {
    if (sound.checked) {
      audio ??= new AudioContext();
      if (audio.state !== 'running') await audio.resume();
    }
    if (token !== generation) return;
    layoutActors(); scene.prepare(ritual);
    await preview.start(Number(heading.value), sound.checked ? audio : undefined);
    if (token !== generation) return;
    if (test && !preview.soundPlaying) { finish('không mở được âm thanh'); return; }
    castStatus.textContent = preview.soundPlaying ? 'Đang phát · Vang Nhẹ' : sound.checked ? 'Đang phát · không mở được tiếng' : 'Đang phát · tắt tiếng';
    if (test) { warm = performance.now(); state.textContent = legStatus() + 'Đang làm nóng một vòng…'; }
  } catch (error) {
    if (token !== generation) return;
    if (test) finish('không phát được skill');
    else castStatus.textContent = 'Không phát được. Bấm Replay để thử lại.';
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
sound.onchange = loop.onchange = () => { if (preview?.active) begin('replay'); };
download.onclick = () => {
  if (!report) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type:'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'tram-ma-qa-' + __QA_BUILD__.slice(0, 10) + '.json';
  document.body.append(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 3000);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && phase) finish('đã rời trang'); });

try {
  await app.init({ width:1000, height, backgroundColor:0x0e1118, antialias:true, autoStart:false,
    resolution:Math.min(devicePixelRatio,2) * lastWidth / 1000, autoDensity:true });
  arena.append(app.canvas); app.stage.addChild(world);
  layoutActors(); scene = createStage(world, from, to, { dummy: dummyTexture() }, ground);
  const under = new Container(), over = new Container();
  world.addChildAt(under, Math.min(world.getChildIndex(scene.caster), world.getChildIndex(scene.dummy)));
  world.addChild(over);
  scene.compass.visible = false; // No aiming marks baked onto the QA art.
  preview = new TramMaPreview({world, under, over, sideArt:qaSideArt, caster:from, impact:to, dummy:scene.dummy, shake, loop});
  let resizePending = false;
  new ResizeObserver(() => {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(() => {
      resizePending = false;
      const w = arena.clientWidth, h = dimensions();
      if (!w || (w === lastWidth && h === height)) return;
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
