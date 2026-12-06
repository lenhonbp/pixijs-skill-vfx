// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
import { Assets, ColorMatrixFilter, Container, Graphics, Rectangle, Texture } from 'pixi.js';
import type { PointData } from 'pixi.js';
import { VanKiemTramMa, tramMaWaveArrival, VK_GROUND_Y } from '../../runtime/src/van-kiem';
import { climaxHeadingFile, decodeClimaxHeading, type ClimaxHeading } from '../../runtime/src/climax';
import type { PreviewSkill } from './preview-skill';
import { qaAudioBus, QA_STEM_TRAM, type QaAudioBus } from './qa-audio-bus';
import tramAudioMetadata from '../../staging/van-kiem-tram-ma/tram-ma-vang-nhe.json';
import {
  TRAM_APPROVED_HOLD_MS, TRAM_APPROVED_CONTACT_MS, TRAM_APPROVED_RELEASE_MS,
  measureTramDecodedOnsetMs, planTramAudio, useStudioIOSClock, validateTramHoldMs, type TramAudioTiming,
} from './qa-tram-audio';

type Atlas = { meta: { image: string; related_multi_packs?: string[] }; frames: Record<string, Cell> };
type Cell = { frame: { x: number; y: number; w: number; h: number }; pivot?: PointData };
type Direction = { heading: ClimaxHeading; sides: [number, number][] };
export type PreviewSideArt = { body: Container; faceToward(dx: number, dy: number): void; draw(age: number): void; destroy(): void };
type Host = { studioAudioQa?: boolean; sideArt?: (root: Container) => PreviewSideArt; world: Container; under: Container; over: Container; caster: PointData; impact: PointData; dummy: Container; shake: HTMLInputElement; loop: HTMLInputElement };

const root = new URL(import.meta.env.BASE_URL, location.href);
const fx = (folder: string, file: string) => new URL('fx/' + folder + '/' + file, root).href;
const AUDIO_LEAD = 0.06, LOOP_GAP_MS = 600, AUDIO_DEADLINE_MS = 1250;
const AUDIO_FILE = 'tram-ma-vang-nhe-d437d084deda.wav';
const climax = 'climax-sword-impact', tramMa = 'van-kiem-tram-ma', firstAtlas = 'atlas-climax-sword.json';

async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('VFX asset: HTTP ' + response.status + ' ' + url);
  return response.json();
}

function sideDummy(i: number, rigged = false) {
  const shadow = new Graphics().ellipse(0, 2, 17, 17 / Math.sqrt(3)).fill({ color: 0x000000, alpha: 0.35 });
  if (rigged) return new Container({ label: 'tram-ma-side-' + i, children: [shadow] });
  const g = new Graphics({ label: 'tram-ma-side-body-' + i });
  g.roundRect(-6, -87, 12, 87, 4).fill(0x8e724f);
  g.roundRect(-22, -70, 44, 8, 4).fill(0xbca07b);
  g.circle(0, -97, 10).fill(0xbca07b);
  return new Container({ label: 'tram-ma-side-' + i, children: [shadow, g] });
}

export class TramMaPreview implements PreviewSkill {
  private readonly under = new Container({ label: 'tram-ma-ground' });
  private readonly over = new Container({ label: 'tram-ma-air' });
  private readonly sides: Container[];
  private readonly targets: Container[];
  private readonly sideArt: readonly PreviewSideArt[];
  // x/y at rest, outward projected vector, and wave arrival. Actors in downloads
  // are supplied by the game; this reaction belongs to the stage placeholders only.
  private readonly sidePose = new Float64Array(10);
  private readonly textures: Record<string, Texture> = {};
  private readonly art: Record<string, Texture> = {};
  private readonly pages = new Map<string, Texture>();
  private readonly abort = new AbortController();
  private readonly headings = new Map<number, Promise<Direction>>();
  private cells: string[] = [];
  private boot?: Promise<void>;
  private disposal?: Promise<void>;
  private fx?: VanKiemTramMa;
  private epoch = 0;
  private heading = -1;
  private startAt = -1;
  private disposed = false;
  private playing = false;
  private audioBuffer?: Promise<AudioBuffer>;
  private source?: AudioBufferSourceNode;
  private qaBus?: QaAudioBus;
  private qaToken = 0;
  private qaLooping = false;
  private audioClock?: AudioContext;
  private audioAt = 0;
  private audioTiming?: TramAudioTiming;
  private effectiveHoldMs = TRAM_APPROVED_HOLD_MS;
  private decodedOnsetMs: number | null = null;
  private cycle = 0;
  private lastVisualMs = 0;
  private lastAudioTime = 0;
  private lastAudioAdvance = 0;

  private loadAudio(context: AudioContext) {
    return this.audioBuffer ??= fetch(fx(tramMa, AUDIO_FILE), { signal: this.abort.signal }).then(response => {
      if (!response.ok) throw Error('Trảm Ma SFX: HTTP ' + response.status);
      return response.arrayBuffer();
    }).then(async bytes => {
      if (this.host.studioAudioQa) {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        const hash = Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
        if (hash !== tramAudioMetadata.sha256) throw Error('Trảm Ma: audio does not match approved SHA-256');
      }
      return context.decodeAudioData(bytes);
    }).then(buffer => {
      this.decodedOnsetMs = measureTramDecodedOnsetMs(buffer.getChannelData(0), buffer.sampleRate);
      return buffer;
    }).catch(error => {
      this.audioBuffer = undefined;
      throw error;
    });
  }
  constructor(private readonly host: Host) {
    this.sides = [sideDummy(0, !!host.sideArt), sideDummy(1, !!host.sideArt)];
    this.sideArt = host.sideArt ? this.sides.map(host.sideArt) : [];
    this.targets = [host.dummy, this.sideArt[0]?.body ?? this.sides[0].children[1], this.sideArt[1]?.body ?? this.sides[1].children[1]];
    host.under.addChild(this.under); host.over.addChild(this.over);
    for (const side of this.sides) {
      side.visible = false;
      host.world.addChildAt(side, host.world.getChildIndex(host.dummy));
    }
  }

  private async page(folder: string, name: string) {
    const url = fx(folder, name);
    const old = this.pages.get(url);
    if (old) return old;
    const texture = await Assets.load<Texture>(url);
    this.pages.set(url, texture);
    this.abort.signal.throwIfAborted();
    return texture;
  }

  private async load() {
    const signal = this.abort.signal;
    const first = await json<Atlas>(fx(climax, firstAtlas), signal);
    const files = first.meta.related_multi_packs ?? [];
    for (let i = -1; i < files.length; i++) {
      const sheet = i < 0 ? first : await json<Atlas>(fx(climax, files[i]), signal);
      const page = await this.page(climax, sheet.meta.image);
      for (const [name, cell] of Object.entries(sheet.frames)) this.cell(this.textures, name, cell, page);
    }
    const art = await json<{ format: string; frames: Record<string, Cell & { page: string }> }>(fx(tramMa, 'atlas.json'), signal);
    if (art.format !== 'lenhon-spritesheet-atlas-v1') throw Error('Unexpected Trảm Ma atlas format');
    for (const [name, cell] of Object.entries(art.frames)) this.cell(this.art, name, cell, await this.page(tramMa, cell.page));
    this.cells = Object.keys(this.textures);
  }

  private cell(out: Record<string, Texture>, name: string, cell: Cell, page: Texture) {
    const { x, y, w, h } = cell.frame;
    out[name] = new Texture({ source: page.source, frame: new Rectangle(x, y, w, h), defaultAnchor: cell.pivot });
  }

  private direction(heading: number): Promise<Direction> {
    let data = this.headings.get(heading);
    if (!data) {
      data = json<Parameters<typeof decodeClimaxHeading>[0] & { sideAnchorsRelativePx: [number, number][] }>(
        fx(climax, climaxHeadingFile(heading)), this.abort.signal
      ).then(raw => {
        // The older C layer baked an entire concentric smoke/pressure ring.
        // Trảm Ma installs one live ground wave instead. Curated D tip is the
        // only contact flash; side arcs are scheduled at the live wavefront.
        for (const f of raw.timeline) {
          delete f.layers.C;
          if (f.layers.D) f.layers.D = f.layers.D.filter(ref => ref.cell === 'D-soft-white-tip');
        }
        return { heading: decodeClimaxHeading(raw, this.cells), sides: raw.sideAnchorsRelativePx };
      });
      this.headings.set(heading, data);
      data.catch(() => this.headings.delete(heading));
    }
    return data;
  }

  async init(heading: number) {
    await (this.boot ??= this.load());
    await this.direction(heading);
  }

  async start(heading: number, context?: AudioContext, presetMs = TRAM_APPROVED_HOLD_MS) {
    this.stop();
    this.audioTiming = undefined;
    // An altered hold has an altered release and loop; the approved post-mix
    // WAV stays unmodified and plays only against its authored timeline.
    const holdMs = validateTramHoldMs(presetMs);
    const authored = holdMs === TRAM_APPROVED_HOLD_MS;
    const token = this.epoch;
    const bus = context && authored && this.host.studioAudioQa ? await qaAudioBus(context) : undefined;
    const load = () => this.loadAudio(context!);
    const sound = context && authored ? (bus ? bus.load(QA_STEM_TRAM, async () => {
      const buffer = await load();
      return {buffer, syncAnchorMs: tramAudioMetadata.contactSample * 1000 / tramAudioMetadata.sampleRate,
        onsetMs: this.decodedOnsetMs, lufs: tramAudioMetadata.mastering.integratedLufs,
        truePeakDbtp: tramAudioMetadata.mastering.truePeakDbtp};
    }) : load().catch(error => {
      if (!this.abort.signal.aborted) console.warn('Trảm Ma audio unavailable:', error);
      return undefined;
    })) : undefined;
    await this.init(heading);
    const stem = bus ? await sound : undefined;
    let buffer: AudioBuffer | undefined;
    if (bus) {
      buffer = stem && 'buffer' in stem ? stem.buffer : undefined;
    } else if (sound && context) {
      let timer: number | undefined;
      try {
        const value = await Promise.race([sound, new Promise<undefined>(resolve => {
          timer = window.setTimeout(resolve, AUDIO_DEADLINE_MS);
        })]);
        buffer = value && 'sampleRate' in value ? value : undefined;
      } finally { window.clearTimeout(timer); }
    }
    const data = await this.direction(heading);
    if (this.disposed || token !== this.epoch) return;
    if (!this.fx || this.heading !== heading || this.effectiveHoldMs !== holdMs) {
      this.fx?.destroy();
      const host = this.host;
      for (let i = 0; i < this.sides.length; i++) {
        const side = this.sides[i], offset = data.sides[i];
        const p = i * 5, radius = Math.hypot(offset[0], offset[1] / VK_GROUND_Y);
        const recoil = radius > 0 ? (i === 0 ? 19 : 14) / radius : 0;
        this.sidePose[p] = host.impact.x + offset[0]; this.sidePose[p + 1] = host.impact.y + offset[1];
        this.sidePose[p + 2] = offset[0] * recoil; this.sidePose[p + 3] = offset[1] * recoil;
        this.sidePose[p + 4] = tramMaWaveArrival(offset[0], offset[1]);
        this.sideArt[i]?.faceToward(host.caster.x - this.sidePose[p], host.caster.y - this.sidePose[p + 1]);
        side.position.set(this.sidePose[p], this.sidePose[p + 1]);
        const index = host.world.getChildIndex(host.dummy);
        host.world.setChildIndex(side, Math.min(host.world.children.length - 2, index + (side.y >= host.impact.y ? 1 : 0)));
      }
      this.fx = new VanKiemTramMa({ textures: this.textures, art: this.art, heading: data.heading, caster: host.caster, impact: host.impact,
        under: this.under, over: this.over, hitStopMs: holdMs,
        orbitBehindActors: host.under, targets: this.targets, peripheral: data.sides, colorMatrixFilter: ColorMatrixFilter });
      this.heading = heading;
      this.effectiveHoldMs = holdMs;
    }
    this.fx.restart();
    this.under.visible = this.over.visible = true;
    for (const side of this.sides) side.visible = true;
    this.drawSideRecoil(-1);
    this.startAt = performance.now();
    this.cycle = 0;
    this.lastVisualMs = 0;
    if (context?.state === 'running' && buffer) {
      const period = (this.fx.durationMs + LOOP_GAP_MS) / 1000;
      try {
        if (buffer.length !== Math.round(period * buffer.sampleRate) ||
            Math.abs(this.fx.timeline[2] - TRAM_APPROVED_CONTACT_MS) > 0.001 ||
            Math.abs(this.fx.timeline[3] - TRAM_APPROVED_RELEASE_MS) > 0.001) {
          throw Error('Trảm Ma SFX stem and visual timeline disagree');
        }
        const current = context.currentTime;
        const studioIOS = this.host.studioAudioQa === true && useStudioIOSClock(navigator.userAgent, navigator.maxTouchPoints);
        const timing = planTramAudio(current + AUDIO_LEAD, this.fx.timeline[2],
          context.outputLatency || context.baseLatency || 0, studioIOS,
          stem && 'onsetMs' in stem ? stem.onsetMs : this.decodedOnsetMs,
          stem && 'syncAnchorMs' in stem ? stem.syncAnchorMs : undefined);
        if (bus) {
          this.qaToken = bus.play(QA_STEM_TRAM, this.host.loop.checked, timing);
          this.qaBus = bus; this.qaLooping = this.host.loop.checked;
        } else {
          const source = context.createBufferSource();
          source.buffer = buffer; source.loop = this.host.loop.checked; source.loopEnd = period;
          source.connect(context.destination);
          try { source.start(timing.scheduledAtSeconds); } catch (error) { source.disconnect(); throw error; }
          this.source = source;
        }
        this.audioClock = context;
        this.audioAt = timing.visualOriginSeconds;
        this.audioTiming = timing;
        this.lastAudioTime = current;
        this.lastAudioAdvance = performance.now();
        this.startAt = this.lastAudioAdvance + (timing.visualOriginSeconds - current) * 1000;
      } catch (error) { console.warn('Trảm Ma audio setup failed:', error); }
    }
    this.playing = true;
    this.fx.update(0);
  }

  tick(now: number): number {
    const skill = this.fx;
    if (!skill || !this.playing) return -1;
    let clock = this.audioClock;
    const audioTime = clock?.currentTime ?? 0;
    if (clock) {
      if (audioTime > this.lastAudioTime) {
        this.lastAudioTime = audioTime;
        this.lastAudioAdvance = now;
      }
      if (clock.state !== 'running' || now - this.lastAudioAdvance > 320) {
        this.startAt = now - this.lastVisualMs;
        this.stopAudio(); // stalled or interrupted audio must never stop the visual clock
        clock = undefined;
      }
    }
    let t = clock ? (audioTime - this.audioAt) * 1000 : now - this.startAt;
    if (clock && this.audioLooping && t >= 0) {
      const period = skill.durationMs + LOOP_GAP_MS;
      const cycle = Math.floor(t / period);
      if (cycle !== this.cycle) { this.cycle = cycle; skill.restart(); }
      t -= cycle * period;
    }
    if (t < 0) return -1;
    this.lastVisualMs = Math.min(t, skill.durationMs);
    if (t >= skill.durationMs || !skill.update(t)) {
      if (this.under.visible) {
        skill.restart(); // clears filters and trails once, even after skipping past the end
        this.under.visible = this.over.visible = false;
        this.host.world.position.set(0, 0);
      }
      if (!clock && this.host.loop.checked) this.startAt = now + LOOP_GAP_MS;
      else if (!clock || !this.audioLooping) { this.playing = false; this.stopAudio(); }
      return -1;
    }
    this.under.visible = this.over.visible = true;
    this.drawSideRecoil(t - skill.timeline[3]);
    const shake = this.host.shake.checked;
    this.host.world.position.set(shake ? skill.shake[0] : 0, shake ? skill.shake[1] : 0);
    return t;
  }

  private drawSideRecoil(sinceRelease: number): void {
    const pose = this.sidePose;
    for (let i = 0; i < this.sides.length; i++) {
      const p = i * 5, side = this.sides[i], age = sinceRelease - pose[p + 4];
      const a = Math.min(1, Math.max(0, age / 148)), b = Math.min(1, Math.max(0, (age - 163) / 320));
      const distance = (1 - (1 - a) * (1 - a) * (1 - a)) * (1 - .39 * b * b * (3 - 2 * b));
      side.position.set(pose[p] + pose[p + 2] * distance, pose[p + 1] + pose[p + 3] * distance);
      if (this.sideArt[i]) this.sideArt[i].draw(age);
      else this.targets[i + 1].rotation = Math.sign(pose[p + 2]) * .135 * a * (1 - b);
    }
  }

  get cameraMs() { return this.lastVisualMs; }
  get launchMs() { return this.fx?.timeline[1]; }
  get contactMs() { return this.fx?.timeline[2]; }
  get releaseMs() { return this.fx?.timeline[3]; }
  get durationMs() { return this.fx?.durationMs ?? 6000; }
  get audioTelemetry() { return this.audioTiming; }
  get active() { return this.playing; }
  get frozen() { return this.playing && this.under.visible && (this.fx?.frozen ?? false); }
  get frame() { return this.fx?.climax.frame ?? 0; }
  get directionDeg() { return this.heading; }
  get originMs() { return this.startAt; }
  private get audioLooping() { return this.qaToken ? this.qaLooping : !!this.source?.loop; }
  get soundPlaying() { return this.qaToken ? !!this.qaBus?.playing(this.qaToken) : !!this.source; }
  get audioObserver() { return this.qaBus; }

  private stopAudio() {
    this.qaBus?.stop(this.qaToken);
    this.qaToken = 0;
    if (this.source) { try { this.source.stop(); } catch {} this.source.disconnect(); this.source = undefined; }
    this.audioClock = undefined;
  }

  stop() {
    this.epoch++;
    this.playing = false;
    this.stopAudio();
    this.startAt = -1;
    this.lastVisualMs = 0;
    this.fx?.restart();
    this.under.visible = this.over.visible = false;
    for (const side of this.sides) side.visible = false;
    this.drawSideRecoil(-1);
    this.host.world.position.set(0, 0);
  }

  destroy(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    this.abort.abort();
    this.stop();
    this.fx?.destroy(); this.fx = undefined;
    this.under.destroy({ children: true }); this.over.destroy({ children: true });
    for (const art of this.sideArt) art.destroy();
    for (const side of this.sides) side.destroy({ children: true });
    return this.disposal = this.releaseAssets();
  }

  private async releaseAssets() {
    await this.boot?.catch(() => undefined);
    for (const cells of [this.textures, this.art]) {
      for (const name of Object.keys(cells)) {
        cells[name].destroy(false);
        delete cells[name];
      }
    }
    const pages = [...this.pages.keys()];
    this.pages.clear(); this.headings.clear(); this.cells.length = 0; this.audioBuffer = undefined;
    if (pages.length) await Assets.unload(pages);
  }
}
