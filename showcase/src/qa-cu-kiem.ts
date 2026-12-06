// SPDX-License-Identifier: MIT
import type { Container, PointData } from 'pixi.js';
import { InstancedPack, InstancedPlayback } from '../../runtime/src/instanced';
import { INK_A15_SUBMIT_AFTER_OUTPUT_MS, SFX_MAX_ONSET_TOLERANCE_MS, triggerAudioTimestampMs } from '../../runtime/src/sfx-pool';
import type { createStage } from './stage';
import { timelineOf } from './stick';
import { useStudioIOSClock, type TramAudioTiming } from './qa-tram-audio';
import { sampleSwordStage, swordStageOf, swordStagePose, type SwordStage } from './sword-stage';
import catalog from './instanced-catalog.json';

const entry = catalog.packs.find(pack => pack.id === 'cu-kiem');
if (!entry || entry.format !== 'lenhon-vfx-instanced') throw Error('Thiếu Cự Kiếm v25 trong manifest gốc');
const e = entry; // Pin the original production candidate; no QA-only visual or SFX substitutes.
type File = { file: string; bytes: number; sha256: string };
const wav = e.audio.stems.find(s => s.mime === 'audio/wav');
if (!wav) throw Error('Cự Kiếm v25 thiếu WAV gốc');
const stem = wav;
const AUDIO_META: File = { file:e.audio.metadata, bytes:5706, sha256:'ce3ac984a87c830b7c707d84ff2510a769af6680b3f5e13a4b450df0d0e540c5' };
const APPROVED_LOOP_MS = 6500, GAP_MS = APPROVED_LOOP_MS - e.durationMs - e.hitStopMs;
const AUDIO_LEAD_SECONDS = .09, DECODE_THRESHOLD = .01;
const VIEWPORT_SCALE = Math.max(1000 / 960, 580 / 540);
const TINT = 0xd6b477;
export const CU_KIEM_QA = { id: e.id, name: e.name.vi, stageRange:e.stageRange, contactMs:e.contactMs,
  defaultHoldMs:e.hitStopMs, launchMs:1500, soundEdition:stem.sha256.slice(0,12) } as const;

type Host = {
  world: Container; under: Container; over: Container; caster: PointData; impact: PointData;
  scene: ReturnType<typeof createStage>; shake: HTMLInputElement; loop: HTMLInputElement;
};
type Rect = { x:number; top:number; bottom:number };
type Meta = { format?:string; assetId?:string; sampleRate?:number; samples?:number;
  channels?:number; clock?:{ sourceMs?:number; runtimeMs?:number; impactMs?:number; cycleMs?:number; holdMs?:number };
  foleySync?:{ renderOffsetMs?:number }; files?:{ wav?:{ sha256?:string; impactOnsetMs?:number } } };

const pathTo = (file: string) => e.base.replace(/\/+$/, '') + '/' + e.release + '/' + file;
const directions = e.directions as Record<string, File>;
function variant(heading:number): File {
  if (heading === 0) return e;
  const result = directions[String(heading)];
  if (!result) throw Error('Cự Kiếm không có hướng ' + heading);
  return result;
}
async function fetchFile(ref:File, signal:AbortSignal) {
  const url = pathTo(ref.file), r = await fetch(url,{signal});
  if (!r.ok) throw Error('Cự Kiếm v25 HTTP ' + r.status + ' · ' + ref.file);
  const data = await r.arrayBuffer();
  if (data.byteLength !== ref.bytes) throw Error('Cự Kiếm v25 sai dung lượng: ' + ref.file);
  if (!globalThis.crypto?.subtle) throw Error('Cần HTTPS để xác thực asset Cự Kiếm');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  const sha = Array.from(digest, b=>b.toString(16).padStart(2,'0')).join('');
  if (sha !== ref.sha256) throw Error('Cự Kiếm v25 sai SHA-256: ' + ref.file);
  signal.throwIfAborted();
  return data;
}
export function measureCuKiemDecodedOnsetMs(samples:Float32Array,rate:number): number|null {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const first = Math.max(0,Math.ceil((e.contactMs-10)*rate/1000));
  const end = Math.min(samples.length,Math.floor((e.contactMs+30)*rate/1000));
  for (let i=first;i<end;i++) if (Math.abs(samples[i])>=DECODE_THRESHOLD) return i*1000/rate;
  return null;
}
export function planCuKiemAudio(clockLead:number,contactMs:number,browserDelay:number,ios:boolean,decodedOnsetMs:number|null): TramAudioTiming {
  const correctionMs = ios ? INK_A15_SUBMIT_AFTER_OUTPUT_MS : 0;
  const delay = ios ? 0 : browserDelay;
  const syncAnchorMs = e.contactMs;
  const scheduledAtSeconds = clockLead + triggerAudioTimestampMs(contactMs,syncAnchorMs,correctionMs)/1000;
  const visualOriginSeconds = clockLead + delay;
  const plannedOnsetErrorMs = decodedOnsetMs === null ? null
    : (scheduledAtSeconds + delay - visualOriginSeconds)*1000 + decodedOnsetMs - contactMs - correctionMs;
  return {mode:ios?'studio-ios-webkit':'browser-output-clock',correctionMs,syncAnchorMs,
    onsetToleranceMs:SFX_MAX_ONSET_TOLERANCE_MS,onsetThresholdLinear:DECODE_THRESHOLD,decodedOnsetMs,plannedOnsetErrorMs,
    plannedOnsetGate:plannedOnsetErrorMs===null?'unmeasured':Math.abs(plannedOnsetErrorMs)<SFX_MAX_ONSET_TOLERANCE_MS?'pass':'fail',
    scheduledAtSeconds,visualOriginSeconds,browserOutputDelayMs:delay*1000,physicalOutputVerified:false};
}
function readMeta(bytes:ArrayBuffer): Meta {
  const m=JSON.parse(new TextDecoder().decode(bytes)) as Meta, clock=m.clock;
  if (m.assetId!==e.assetId || m.format!=='lenhon-sword-domain-audio/1' ||
    m.sampleRate!==48000 || m.channels!==1 || m.samples!==312000 ||
    clock?.sourceMs!==e.durationMs || clock.runtimeMs!==e.durationMs+e.hitStopMs ||
    clock.cycleMs!==APPROVED_LOOP_MS || clock.impactMs!==e.contactMs || clock.holdMs!==e.hitStopMs ||
    m.foleySync?.renderOffsetMs!==INK_A15_SUBMIT_AFTER_OUTPUT_MS || m.files?.wav?.sha256!==stem.sha256 ||
    typeof m.files.wav.impactOnsetMs!=='number' || !Number.isFinite(m.files.wav.impactOnsetMs) ||
    Math.abs(m.files.wav.impactOnsetMs)>=SFX_MAX_ONSET_TOLERANCE_MS)
    throw Error('Cự Kiếm v25: manifest âm và mốc thị giác không khớp');
  return m;
}
function reach(ms:number):number {
  const keys=e.camera.above;
  let i=0;
  while(i<keys.length-1 && keys[i+1][0]<=ms)i++;
  const a=keys[i],b=keys[Math.min(i+1,keys.length-1)];
  return b[0]>a[0] && ms>a[0] ? a[1]+(b[1]-a[1])*Math.min(1,(ms-a[0])/(b[0]-a[0])) : a[1];
}

/** The QA host owns the only canvas and requestAnimationFrame. This adapter owns
 * just the production v25 instance, one resident heading and one mastered voice. */
export class CuKiemPreview {
  private pack?: InstancedPack;
  private packDir = -1;
  private varBytes = 0;
  private playback?: InstancedPlayback;
  private stick?: SwordStage;
  private abort?: AbortController;
  private readonly audioLifetime = new AbortController();
  private epoch = 0;
  private gone = false;
  private heading = -1;
  private castFrom = 0;
  private visual = 0;
  private showing = false;
  private looping = false;
  private holdMs = e.hitStopMs;
  private audioCtx?: AudioContext;
  private loadedCtx?: AudioContext;
  private buffer?: Promise<AudioBuffer>;
  private usedAudio = false;
  private source?: AudioBufferSourceNode;
  private audioTiming?: TramAudioTiming;
  private decodedOnsetMs: number | null = null;
  private lastAudio = 0;
  private audioMovedAt = 0;
  private readonly pose = swordStagePose();
  private readonly viewport = {x:500,y:290,scale:VIEWPORT_SCALE};
  private readonly place;
  constructor(private readonly host:Host) {
    this.place = {caster:host.caster,target:host.impact,viewport:this.viewport,shake:0};
  }

  get directionDeg() { return this.heading; }
  get cameraMs() { return this.visual; }
  get launchMs() { return CU_KIEM_QA.launchMs; }
  get contactMs() { return this.playback?.contactMs ?? e.contactMs; }
  get releaseMs() { return this.contactMs + this.holdMs; }
  get durationMs() { return e.durationMs + this.holdMs; }
  get periodMs() { return this.durationMs + GAP_MS; }
  get frozen() { return this.showing && this.visual>=this.contactMs && this.visual<this.releaseMs; }
  get active() { return !!this.playback; }
  get frame() { return this.playback?.frame ?? -1; }
  get soundPlaying() { return !!this.source; }
  get soundEdition() { return CU_KIEM_QA.soundEdition; }
  get audioTelemetry() { return this.audioTiming; }
  get textureBytes() { return this.pack?.byteLength; }
  get transferBytes() { return this.varBytes + (this.usedAudio ? AUDIO_META.bytes + stem.bytes : 0); }

  private loadAudio(context:AudioContext): Promise<AudioBuffer> {
    if (this.loadedCtx===context && this.buffer) return this.buffer;
    this.loadedCtx=context;
    const signal=this.audioLifetime.signal;
    const result = Promise.all([fetchFile(AUDIO_META,signal),fetchFile(stem,signal)]).then(([meta,audio])=>{
      readMeta(meta);
      return context.decodeAudioData(audio);
    }).then(decoded=>{
      if (decoded.numberOfChannels!==1 || decoded.length!==Math.round(APPROVED_LOOP_MS*decoded.sampleRate/1000))
        throw Error('Cự Kiếm v25: độ dài WAV sau giải mã sai với vòng đã ký');
      signal.throwIfAborted();
      return decoded;
    });
    this.buffer=result;
    void result.catch(()=>{ if (this.buffer===result) this.buffer=undefined; });
    return result;
  }

  async start(heading:number,context?:AudioContext,presetMs?:number): Promise<void> {
    if(this.gone) throw Error('Cự Kiếm v25 runner đã đóng');
    const file=variant(heading);
    this.stop();
    this.audioTiming=undefined;
    const token=this.epoch, abort=new AbortController(), signal=abort.signal;
    this.abort=abort;
    this.usedAudio=false;
    const hold=presetMs ?? e.hitStopMs;
    if (!Number.isFinite(hold) || hold<0 || hold>250) throw RangeError('Hit-stop Cự Kiếm phải nằm trong 0–250 ms');
    // A diagnostic visual hold may never claim that the fixed mastered
    // release/afterglow cue has moved with it.
    const tryAudio=context?.state==='running' && hold===e.hitStopMs;
    const audioTask=tryAudio ? this.loadAudio(context).catch((error:unknown)=>{
      if (token===this.epoch) console.warn('Cự Kiếm v25 không tải được âm gốc',error);
      return undefined;
    }) : undefined;
    let staged: InstancedPack | undefined;
    try {
      if (this.packDir!==heading) {
        this.pack?.destroy(); this.pack=undefined; this.packDir=-1;
        const bytes=await fetchFile(file,signal);
        staged=await InstancedPack.fromBuffer(bytes);
        if (this.gone || token!==this.epoch) return;
        if (staged.manifest.id!==e.assetId || staged.manifest.direction!==heading ||
          staged.manifest.durationMs!==e.durationMs || staged.manifest.impact?.contactMs!==e.contactMs ||
          staged.manifest.audio?.sha256!==AUDIO_META.sha256) throw Error('Cự Kiếm v25 sai hướng, mốc chạm hoặc manifest audio');
        this.pack=staged; staged=undefined; this.packDir=heading;
      }
      const decoded=await audioTask;
      if (this.gone || token!==this.epoch) return;
      const pack=this.pack;
      if (!pack) throw Error('Cự Kiếm v25 không còn atlas đã giải mã');
      const rig=swordStageOf(pack);
      if (!rig) throw Error('Cự Kiếm v25 thiếu track rig theo mũi kiếm');
      const scene=this.host.scene;
      scene.poseTramMaReceiver(-1,0,Infinity,Infinity);
      const {timeline}=timelineOf(e.cues,e.category,e.id);
      timeline.move='sword-domain';
      scene.prepare(timeline);
      sampleSwordStage(this.pose,rig,0,0,false);
      scene.setSwordStand(this.pose);
      this.stick=rig;
      this.holdMs=hold; this.varBytes=file.bytes; this.heading=heading; this.visual=0;
      this.looping=this.host.loop.checked;
      const p=this.playback=new InstancedPlayback(pack,{caster:this.host.caster,target:this.host.impact,
        under:this.host.under,over:this.host.over,viewport:this.viewport,hitStopMs:hold,shake:this.host.shake.checked?1:0});
      this.decodedOnsetMs=decoded ? measureCuKiemDecodedOnsetMs(decoded.getChannelData(0),decoded.sampleRate) : null;
      this.castFrom=performance.now(); this.showing=true; p.update(0);
      if (decoded && context?.state==='running') {
        this.usedAudio=true;
        const current=context.currentTime;
        const planned=planCuKiemAudio(current+AUDIO_LEAD_SECONDS,this.contactMs,context.outputLatency || context.baseLatency || 0,
          useStudioIOSClock(navigator.userAgent,navigator.maxTouchPoints),this.decodedOnsetMs);
        const source=context.createBufferSource();
        source.buffer=decoded; source.loop=this.looping;source.loopEnd=APPROVED_LOOP_MS/1000;
        source.connect(context.destination);
        try { source.start(planned.scheduledAtSeconds); }
        catch(error) { source.disconnect();throw error; }
        this.source=source; this.audioCtx=context; this.audioTiming=planned;
        this.lastAudio=current; this.audioMovedAt=performance.now();
      }
    } catch (error) {
      if (token!==this.epoch || this.gone) return;
      this.stop();throw error;
    } finally {
      staged?.destroy();
      if (this.abort===abort) this.abort=undefined;
    }
  }

  setViewport(x:number,y:number,scale:number):void {
    this.viewport.x=x; this.viewport.y=y; this.viewport.scale=scale;
  }

  /** Same baked Cự Kiếm framing envelope as the store, without the shop camera state. */
  fitCamera(out:Rect,aspect:number,ms:number):void {
    const a=this.host.caster,b=this.host.impact, authored=Math.max(0,ms-Math.min(this.holdMs,Math.max(0,ms-this.contactMs)));
    let above=0;
    for(let t=Math.max(0,authored-300);t<=authored+400;t+=50)above=Math.max(above,reach(t));
    const left=Math.min(a.x-105,b.x-210),right=Math.max(a.x+105,b.x+210);
    const top=Math.min(b.y-above,a.y-e.camera.casterAbove),bottom=Math.max(480,b.y+e.camera.below,a.y+35);
    const h=Math.max(475,bottom-top,(right-left)/aspect)+20,y=(top+bottom)*.5;
    out.x=(left+right)*.5;out.top=y-h*.5;out.bottom=y+h*.5;
  }

  tick(now:number):number {
    if (!this.playback) return -1;
    const ctx=this.audioCtx;
    let time=now-this.castFrom;
    if (ctx && this.audioTiming) {
      const clock=ctx.currentTime;
      if(clock>this.lastAudio){this.lastAudio=clock;this.audioMovedAt=now;}
      if(ctx.state!=='running' || now-this.audioMovedAt>320) {
        this.castFrom=now-this.visual;time=this.visual;this.stopAudio();
      } else time=(clock-this.audioTiming.visualOriginSeconds)*1000;
    }
    if(time<0){this.showing=false;return -1;}
    const period=this.periodMs;
    if(this.looping)time-=Math.floor(time/period)*period;
    else if(time>=this.durationMs){this.stop();return -1;}
    this.visual=Math.min(time,this.durationMs); this.showing=time<this.durationMs;
    return this.showing?time:-1;
  }

  drawActors(deltaMs:number):void {
    const playback=this.playback,rig=this.stick;
    if(!playback || !rig) return;
    this.place.shake=this.host.shake.checked?1:0;
    playback.place(this.place);
    playback.update(this.showing?this.visual:this.durationMs);
    const authored=this.visual-Math.min(this.holdMs,Math.max(0,this.visual-this.contactMs));
    sampleSwordStage(this.pose,rig,Math.min(playback.frame,playback.pack.track.frameCount-1),authored,this.showing && this.host.shake.checked);
    this.host.scene.animate(this.frozen?0:deltaMs,undefined,undefined,authored,undefined,this.pose);
  }

  private stopAudio():void {
    if(this.source){try{this.source.stop();}catch{} this.source.disconnect();}
    this.source=undefined;this.audioCtx=undefined;
  }

  stop():void {
    this.epoch++;
    this.abort?.abort();this.abort=undefined;
    this.stopAudio();
    this.playback?.destroy();this.playback=undefined;this.stick=undefined;
    this.visual=0;this.showing=false;
    this.host.scene.setSwordStand(undefined);
    this.host.scene.reset();
  }

  destroy():void {
    if(this.gone) return;
    this.gone=true;this.audioLifetime.abort();this.stop();
    this.pack?.destroy();this.pack=undefined;this.packDir=-1;
    this.buffer=undefined;this.loadedCtx=undefined;
  }
}
/** Projection scale from the original store composition. Divide by QA camera zoom. */
export const CU_KIEM_QA_VIEWPORT_SCALE = VIEWPORT_SCALE;
