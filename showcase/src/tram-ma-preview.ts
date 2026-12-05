// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
import { Assets, ColorMatrixFilter, Container, Graphics, Rectangle, Texture } from 'pixi.js';
import type { PointData } from 'pixi.js';
import { VanKiemTramMa } from '../../runtime/src/van-kiem';
import { climaxHeadingFile, decodeClimaxHeading, type ClimaxHeading } from '../../runtime/src/climax';
import type { PreviewSkill } from './preview-skill';

type Atlas = { meta: { image: string; related_multi_packs?: string[] }; frames: Record<string, Cell> };
type Cell = { frame: { x: number; y: number; w: number; h: number } };
type Direction = { heading: ClimaxHeading; sides: [number, number][] };
type Host = { world: Container; under: Container; over: Container; caster: PointData; impact: PointData; dummy: Container; shake: HTMLInputElement; loop: HTMLInputElement };

const root = new URL(import.meta.env.BASE_URL, location.href);
const fx = (folder: string, file: string) => new URL('fx/' + folder + '/' + file, root).href;
const climax = 'climax-sword-impact', tramMa = 'van-kiem-tram-ma', firstAtlas = 'atlas-climax-sword.json';

async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('VFX asset: HTTP ' + response.status + ' ' + url);
  return response.json();
}

function sideDummy() {
  const g = new Graphics();
  g.ellipse(0, 2, 17, 17 / Math.sqrt(3)).fill({ color: 0x000000, alpha: 0.35 });
  g.roundRect(-6, -87, 12, 87, 4).fill(0x8e724f);
  g.roundRect(-22, -70, 44, 8, 4).fill(0xbca07b);
  g.circle(0, -97, 10).fill(0xbca07b);
  return new Container({ children: [g] });
}

export class TramMaPreview implements PreviewSkill {
  private readonly under = new Container({ label: 'tram-ma-ground' });
  private readonly over = new Container({ label: 'tram-ma-air' });
  private readonly sides = [sideDummy(), sideDummy()];
  private readonly targets: Container[];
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
  constructor(private readonly host: Host) {
    this.targets = [host.dummy, ...this.sides];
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
    out[name] = new Texture({ source: page.source, frame: new Rectangle(x, y, w, h) });
  }

  private direction(heading: number): Promise<Direction> {
    let data = this.headings.get(heading);
    if (!data) {
      data = json<Parameters<typeof decodeClimaxHeading>[0] & { sideAnchorsRelativePx: [number, number][] }>(
        fx(climax, climaxHeadingFile(heading)), this.abort.signal
      ).then(raw => ({ heading: decodeClimaxHeading(raw, this.cells), sides: raw.sideAnchorsRelativePx }));
      this.headings.set(heading, data);
      data.catch(() => this.headings.delete(heading));
    }
    return data;
  }

  async init(heading: number) {
    await (this.boot ??= this.load());
    await this.direction(heading);
  }

  async start(heading: number) {
    this.stop();
    const token = this.epoch;
    await this.init(heading);
    const data = await this.direction(heading);
    if (this.disposed || token !== this.epoch) return;
    if (!this.fx || this.heading !== heading) {
      this.fx?.destroy();
      const host = this.host;
      for (let i = 0; i < this.sides.length; i++) {
        const side = this.sides[i], offset = data.sides[i];
        side.position.set(host.impact.x + offset[0], host.impact.y + offset[1]);
        const index = host.world.getChildIndex(host.dummy);
        host.world.setChildIndex(side, Math.min(host.world.children.length - 2, index + (side.y >= host.impact.y ? 1 : 0)));
      }
      this.fx = new VanKiemTramMa({ textures: this.textures, art: this.art, heading: data.heading, caster: host.caster, impact: host.impact,
        under: this.under, over: this.over, targets: this.targets, colorMatrixFilter: ColorMatrixFilter });
      this.heading = heading;
    }
    this.fx.restart();
    this.under.visible = this.over.visible = true;
    for (const side of this.sides) side.visible = true;
    this.startAt = performance.now();
    this.playing = true;
    this.fx.update(0);
  }

  tick(now: number): number {
    const skill = this.fx;
    if (!skill || !this.playing) return -1;
    const t = now - this.startAt;
    if (t < 0) return -1;
    if (!skill.update(t)) {
      skill.restart(); // clears flash filters and the ribbon even when the preceding tick skipped the end
      this.under.visible = this.over.visible = false;
      this.host.world.position.set(0, 0);
      if (this.host.loop.checked) this.startAt = now + 600;
      else this.playing = false;
      return -1;
    }
    this.under.visible = this.over.visible = true;
    const shake = this.host.shake.checked;
    this.host.world.position.set(shake ? skill.shake[0] : 0, shake ? skill.shake[1] : 0);
    return t;
  }

  get frozen() { return this.playing && this.under.visible && (this.fx?.frozen ?? false); }
  get frame() { return this.fx?.climax.frame ?? 0; }
  get directionDeg() { return this.heading; }
  get originMs() { return this.startAt; }

  stop() {
    this.epoch++;
    this.playing = false;
    this.startAt = -1;
    this.fx?.restart();
    this.under.visible = this.over.visible = false;
    for (const side of this.sides) side.visible = false;
    this.host.world.position.set(0, 0);
  }

  destroy(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    this.abort.abort();
    this.stop();
    this.fx?.destroy(); this.fx = undefined;
    this.under.destroy({ children: true }); this.over.destroy({ children: true });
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
    this.pages.clear(); this.headings.clear(); this.cells.length = 0;
    if (pages.length) await Assets.unload(pages);
  }
}
