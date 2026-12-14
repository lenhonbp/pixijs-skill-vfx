// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import { Assets, ColorMatrixFilter, Container, Graphics, Rectangle, Texture } from 'pixi.js';
import type { PointData } from 'pixi.js';
import { VanKiemTramMa, tramMaWaveArrival, VK_GROUND_Y } from '../../runtime/src/van-kiem';
import { climaxHeadingFile, decodeClimaxHeading, type ClimaxHeading } from '../../runtime/src/climax';
import { isWebKitAudioClock, triggerAudioTimestampMs } from '../../runtime/src/sfx-pool';
import type { PreviewSkill } from './preview-skill';
import { createStick, type StickRig } from './stick';
import { N, NX } from './stick-core';
import { sampleTramMaReceiver } from './tram-ma-receiver';

type Atlas = { meta: { image: string; related_multi_packs?: string[] }; frames: Record<string, Cell> };
type Cell = { frame: { x: number; y: number; w: number; h: number }; pivot?: PointData };
type Direction = { heading: ClimaxHeading; sides: [number, number][] };
type Host = { world: Container; under: Container; over: Container; caster: PointData; impact: PointData; dummy: Container; shake: HTMLInputElement; loop: HTMLInputElement };

// The app root is one level above this chunk (assets/), so deep effect paths such as /collection/<id>/ resolve fx/ correctly.
const root = new URL('../', import.meta.url);
const fx = (folder: string, file: string) => new URL('fx/' + folder + '/' + file, root).href;
const AUDIO_LEAD = 0.06, LOOP_GAP_MS = 600, AUDIO_DEADLINE_MS = 1250;
const AUDIO_FILE = 'tram-ma-vang-nhe-d437d084deda.wav';
const APPROVED_REVIEW_HOLD_MS = 4 * 1000 / 30;
const APPROVED_CONTACT_MS = 118 * 1000 / 30;
const APPROVED_RELEASE_MS = 122 * 1000 / 30;
const climax = 'climax-sword-impact', tramMa = 'van-kiem-tram-ma', firstAtlas = 'atlas-climax-sword.json';

async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('VFX asset: HTTP ' + response.status + ' ' + url);
  return response.json();
}

// The two bystanders the ground wave throws: the stage's own stick figure (stick.ts), like the caster and the main receiver, on a
// soft contact shadow in the stage's ground projection. The rig and its textures are made once; posing them allocates nothing.
function sideActor(i: number) {
  const shadow = new Graphics();
  for (const [rx, alpha] of [[30, 0.1], [21, 0.14], [12, 0.18]]) shadow.ellipse(0, 0, rx, rx * VK_GROUND_Y * 0.62).fill({ color: 0x000000, alpha });
  const root = new Container({ label: 'tram-ma-side-' + i, children: [shadow] });
  const rig = createStick(root, VK_GROUND_Y);
  rig.root.label = 'tram-ma-side-body-' + i;
  return { root, shadow, rig, pose: new Float64Array(N), face: new Float64Array(NX) };
}

export class TramMaPreview implements PreviewSkill {
  private readonly under = new Container({ label: 'tram-ma-ground' });
  private readonly over = new Container({ label: 'tram-ma-air' });
  private readonly actors = [sideActor(0), sideActor(1)];
  private readonly sides = this.actors.map(a => a.root);
  private readonly targets: Container[];
  // x/y at rest, the ground direction each bystander faces (toward the impact) as cos/sin, and the wave's arrival after the
  // release. Actors in downloads are supplied by the game; this reaction belongs to the stage placeholders only.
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
  private audioClock?: AudioContext;
  private audioAt = 0;
  private outputDelay = 0;
  private cycle = 0;
  private lastVisualMs = 0;
  private lastAudioTime = 0;
  private lastAudioAdvance = 0;

  private loadAudio(context: AudioContext) {
    return this.audioBuffer ??= fetch(fx(tramMa, AUDIO_FILE), { signal: this.abort.signal }).then(response => {
      if (!response.ok) throw Error('Trảm Ma SFX: HTTP ' + response.status);
      return response.arrayBuffer();
    }).then(bytes => context.decodeAudioData(bytes)).catch(error => {
      this.audioBuffer = undefined;
      throw error;
    });
  }
  constructor(private readonly host: Host) {
    this.targets = [host.dummy, this.actors[0].rig.root, this.actors[1].rig.root];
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

  async start(heading: number, context?: AudioContext) {
    this.stop();
    const token = this.epoch;
    const sound = context ? this.loadAudio(context).catch(error => {
      if (!this.abort.signal.aborted) console.warn('Trảm Ma audio unavailable:', error);
      return undefined;
    }) : undefined;
    await this.init(heading);
    let buffer: AudioBuffer | undefined;
    if (sound && context) {
      let timer: number | undefined;
      try {
        buffer = await Promise.race([sound, new Promise<undefined>(resolve => {
          timer = window.setTimeout(resolve, AUDIO_DEADLINE_MS);
        })]);
      } finally { window.clearTimeout(timer); }
    }
    const data = await this.direction(heading);
    if (this.disposed || token !== this.epoch) return;
    if (!this.fx || this.heading !== heading) {
      this.fx?.destroy();
      const host = this.host;
      for (let i = 0; i < this.sides.length; i++) {
        const side = this.sides[i], offset = data.sides[i];
        // Facing the impact, so the stagger's step back carries the bystander away from it, with the wave.
        const p = i * 5, facing = Math.atan2(-offset[1] / VK_GROUND_Y, -offset[0]);
        this.sidePose[p] = host.impact.x + offset[0]; this.sidePose[p + 1] = host.impact.y + offset[1];
        this.sidePose[p + 2] = Math.cos(facing); this.sidePose[p + 3] = Math.sin(facing);
        this.sidePose[p + 4] = tramMaWaveArrival(offset[0], offset[1]);
        this.actors[i].rig.setFacing(facing * 180 / Math.PI);
        side.position.set(this.sidePose[p], this.sidePose[p + 1]);
        const index = host.world.getChildIndex(host.dummy);
        host.world.setChildIndex(side, Math.min(host.world.children.length - 2, index + (side.y >= host.impact.y ? 1 : 0)));
      }
      this.fx = new VanKiemTramMa({ textures: this.textures, art: this.art, heading: data.heading, caster: host.caster, impact: host.impact,
        under: this.under, over: this.over, hitStopMs: APPROVED_REVIEW_HOLD_MS,
        orbitBehindActors: host.under, targets: this.targets, peripheral: data.sides, colorMatrixFilter: ColorMatrixFilter });
      this.heading = heading;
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
            Math.abs(this.fx.timeline[2] - APPROVED_CONTACT_MS) > 0.001 ||
            Math.abs(this.fx.timeline[3] - APPROVED_RELEASE_MS) > 0.001) {
          throw Error('Trảm Ma SFX stem and visual timeline disagree');
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = this.host.loop.checked;
        source.loopEnd = period;
        const submitOffsetS = (isWebKitAudioClock() ? triggerAudioTimestampMs(APPROVED_CONTACT_MS, APPROVED_CONTACT_MS) : 0) / 1000;
        const start = context.currentTime + AUDIO_LEAD + submitOffsetS;
        source.connect(context.destination);
        try { source.start(start); } catch (error) { source.disconnect(); throw error; }
        this.audioClock = context;
        this.audioAt = start - submitOffsetS;
        this.lastAudioTime = context.currentTime;
        this.lastAudioAdvance = performance.now();
        this.outputDelay = context.outputLatency || context.baseLatency || 0;
        this.source = source;
        this.startAt += (AUDIO_LEAD + this.outputDelay) * 1000;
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
    let t = clock ? (audioTime - this.audioAt - this.outputDelay) * 1000 : now - this.startAt;
    if (clock && this.source?.loop && t >= 0) {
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
      else if (!clock || !this.source?.loop) { this.playing = false; this.stopAudio(); }
      return -1;
    }
    this.under.visible = this.over.visible = true;
    this.drawSideRecoil(t);
    const shake = this.host.shake.checked;
    this.host.world.position.set(shake ? skill.shake[0] : 0, shake ? skill.shake[1] : 0);
    return t;
  }

  /** Poses the bystanders at `t` ms into the cast (negative: at rest, before a cast). Each one braces in a guard until the ground
   * wave reaches it, then takes the main receiver's stagger (tram-ma-receiver.ts): the step back, the pain, the settle. The feet
   * stay where the pose puts them (a planted foot never slides), and the shadow follows the pelvis. Hair, like the receiver's,
   * holds still through the hit-stop. */
  private drawSideRecoil(t: number): void {
    const pose = this.sidePose, contact = this.fx?.timeline[2] ?? 0, release = this.fx?.timeline[3] ?? 0;
    const hair = t < contact ? Math.max(0, t) : contact + Math.max(0, t - release);
    for (let i = 0; i < this.actors.length; i++) {
      const p = i * 5, actor = this.actors[i], age = t < 0 ? -1 : t - release - pose[p + 4];
      this.sides[i].position.set(pose[p], pose[p + 1]);
      const shift = sampleTramMaReceiver(actor.pose, actor.face, age, 0, 0);
      actor.rig.drawPose(0, 0, actor.pose, actor.face, hair);
      actor.shadow.position.set(shift * pose[p + 2], 2 + shift * pose[p + 3] * VK_GROUND_Y);
    }
  }

  get cameraMs() { return this.lastVisualMs; }
  get launchMs() { return this.fx?.timeline[1]; }
  get contactMs() { return this.fx?.timeline[2]; }
  get releaseMs() { return this.fx?.timeline[3]; }
  get active() { return this.playing; }
  get frozen() { return this.playing && this.under.visible && (this.fx?.frozen ?? false); }
  get frame() { return this.fx?.climax.frame ?? 0; }
  get directionDeg() { return this.heading; }
  get originMs() { return this.startAt; }
  get soundPlaying() { return !!this.source; }

  private stopAudio() {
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
    for (const actor of this.actors) { actor.rig.destroy(); actor.root.destroy({ children: true }); }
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
