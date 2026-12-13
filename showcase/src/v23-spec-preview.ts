// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Generic, schema-driven V23 SkillSpec v2 Showcase Preview Runner.
// Renders any SkillSpecV2 JSON with its 5-slot 2.5D depth sandwich, camera director (FOV zoom, vertical/directional
// shake, ambient dim, hit-stop), 1/4-res dynamic light emitters, segmented meshSlices bolt, and SoA procedural debris.
import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import type { PointData } from 'pixi.js';
import type { PreviewSkill } from './preview-skill';
import {
  CameraDirectorField,
  DynamicLightBuffer,
  IsoDepthSandwichPool,
  LayerSlotRank,
  ProceduralDebrisPool,
  SocketIndex,
  V23_ISO_GROUND_SQUASH,
  V23_LIGHT_STRIDE_FLOATS,
  applyEasing,
  computeSpecTiming,
  createCameraDirectorState,
  evaluateCameraDirector,
  evaluateLightEmitters,
  type SkillSpecV2,
  type SpecTiming,
} from './v23-spec-core';

type Host = {
  world: Container;
  under: Container;
  over: Container;
  caster: PointData;
  impact: PointData;
  dummy: Container;
  shake: HTMLInputElement;
  loop: HTMLInputElement;
};

const root = new URL('../', import.meta.url);
const fxUrl = (relPath: string) => new URL('fx/' + relPath.replace(/^\/+/, ''), root).href;
const LOOP_GAP_MS = 600;

function parseHex(hex: string, fallback = 0x5ecbff): number {
  const clean = hex.replace(/^#/, '');
  const n = Number.parseInt(clean, 16);
  return Number.isFinite(n) ? n : fallback;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function createMagicCircleTexture(palette: SkillSpecV2['palette']): Texture {
  const [c, ctx] = makeCanvas(256, 256);
  const cx = 128, cy = 128;
  const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
  g.addColorStop(0, palette.core + 'aa');
  g.addColorStop(0.45, palette.main + '55');
  g.addColorStop(0.8, palette.dark + '33');
  g.addColorStop(1, palette.dark + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = palette.core;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  // Octagonal xianxia rune frame + inner star
  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 2;
  for (let rot = 0; rot < 2; rot++) {
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = (i * Math.PI) / 2 + (rot * Math.PI) / 4;
      const x = cx + Math.cos(a) * 84;
      const y = cy + Math.sin(a) * 84;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Radial thunder glyph ticks
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    const r0 = i % 2 === 0 ? 94 : 98;
    const r1 = 108;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Inner seal ring
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.stroke();
  return Texture.from(c);
}

function createScorchCraterTexture(palette: SkillSpecV2['palette']): Texture {
  const [c, ctx] = makeCanvas(320, 320);
  const cx = 160, cy = 160;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 148);
  g.addColorStop(0, palette.scorch + 'ee');
  g.addColorStop(0.5, palette.scorch + 'aa');
  g.addColorStop(0.8, palette.dark + '55');
  g.addColorStop(1, palette.dark + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 148, 0, Math.PI * 2);
  ctx.fill();

  // Radial glowing fractures
  for (let i = 0; i < 12; i++) {
    const baseAngle = (i * Math.PI * 2) / 12 + (i % 3) * 0.08;
    const len = 85 + (i % 4) * 16;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 1; s <= 5; s++) {
      const r = (len * s) / 5;
      const jitter = Math.sin(i * 7.3 + s * 4.1) * 0.14;
      ctx.lineTo(cx + Math.cos(baseAngle + jitter) * r, cy + Math.sin(baseAngle + jitter) * r);
    }
    ctx.strokeStyle = palette.main + 'cc';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = palette.core;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  return Texture.from(c);
}

function createHaloRingTexture(palette: SkillSpecV2['palette']): Texture {
  const [c, ctx] = makeCanvas(256, 256);
  const cx = 128, cy = 128;
  const g = ctx.createRadialGradient(cx, cy, 64, cx, cy, 122);
  g.addColorStop(0, palette.main + '00');
  g.addColorStop(0.55, palette.main + 'cc');
  g.addColorStop(0.72, palette.core + 'ff');
  g.addColorStop(0.88, palette.main + '66');
  g.addColorStop(1, palette.dark + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(c);
}

function createRadialLightTexture(): Texture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.52)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return Texture.from(c);
}

function createPillarGlowTexture(palette: SkillSpecV2['palette']): Texture {
  const [c, ctx] = makeCanvas(128, 512);
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, palette.dark + '00');
  g.addColorStop(0.22, palette.main + '88');
  g.addColorStop(0.42, palette.core + 'ee');
  g.addColorStop(0.5, palette.core + 'ff');
  g.addColorStop(0.58, palette.core + 'ee');
  g.addColorStop(0.78, palette.main + '88');
  g.addColorStop(1, palette.dark + '00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 512);
  return Texture.from(c);
}

function createFallbackDebrisTexture(palette: SkillSpecV2['palette']): Texture {
  const [c, ctx] = makeCanvas(256, 256);
  for (let i = 0; i < 4; i++) {
    const ox = i * 64 + 32, oy = 32;
    ctx.fillStyle = palette.scorch;
    ctx.strokeStyle = palette.main;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox - 16, oy - 14);
    ctx.lineTo(ox + 14, oy - 18);
    ctx.lineTo(ox + 20, oy + 6);
    ctx.lineTo(ox - 4, oy + 20);
    ctx.lineTo(ox - 20, oy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return Texture.from(c);
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export class V23SpecPreview implements PreviewSkill {
  readonly id: string;
  private readonly specRelPath: string;
  private readonly under = new Container({ label: 'v23-under' });
  private readonly over = new Container({ label: 'v23-over' });
  private readonly abort = new AbortController();

  private spec?: SkillSpecV2;
  private timing?: SpecTiming;
  private depthPool?: IsoDepthSandwichPool;
  private debrisPool?: ProceduralDebrisPool;
  private readonly cameraState = createCameraDirectorState();
  private readonly lightBuffer = new DynamicLightBuffer(32);
  private readonly socketPositions = new Float32Array(12);

  // Reusable textures owned by this preview
  private ownedTextures: Texture[] = [];
  private microAtlasTex?: Texture;
  private debrisTileTextures: Texture[] = [];
  private magicCircleWrap?: Container;
  private magicCircleSprite?: Sprite;
  private scorchSprite?: Sprite;
  private groundWaveSprite?: Sprite;
  private rearHaloWrap?: Container;
  private rearHaloSprite?: Sprite;
  private rearHaloOuterWrap?: Container;
  private rearHaloOuterSprite?: Sprite;
  private pillarGlowSprite?: Sprite;
  private impactFlashSprite?: Sprite;
  private dimVeil?: Graphics;
  private boltGraphics?: Graphics;
  private residualGraphics?: Graphics;
  private lightSprites: Sprite[] = [];
  private debrisSprites: Sprite[] = [];

  private boot?: Promise<void>;
  private epoch = 0;
  private heading = 0;
  private startAt = -1;
  private lastTickMs = 0;
  private elapsedMs = 0;
  private debrisSpawned = false;
  private disposed = false;
  private playing = false;
  private paletteCore = 0xf5fcff;
  private paletteMain = 0x5ecbff;
  private paletteDark = 0x162c5c;

  constructor(private readonly host: Host, id: string, specRelPath: string) {
    this.id = id;
    this.specRelPath = specRelPath;
    host.under.addChild(this.under);
    host.over.addChild(this.over);
  }

  private async load() {
    const res = await fetch(fxUrl(this.specRelPath), { signal: this.abort.signal });
    if (!res.ok) throw Error(`V23 spec: HTTP ${res.status} ${this.specRelPath}`);
    const spec = (await res.json()) as SkillSpecV2;
    this.abort.signal.throwIfAborted();
    this.spec = spec;
    this.timing = computeSpecTiming(spec);
    this.paletteCore = parseHex(spec.palette.core, 0xf5fcff);
    this.paletteMain = parseHex(spec.palette.main, 0x5ecbff);
    this.paletteDark = parseHex(spec.palette.dark, 0x162c5c);

    const iso = spec.depthSandwich?.isoSort;
    this.depthPool = new IsoDepthSandwichPool(iso?.poolCapacity ?? 256, iso?.tileWidth ?? 64, iso?.tileHeight ?? 32);

    const squash = spec.projection?.yCompression || V23_ISO_GROUND_SQUASH;
    if (spec.proceduralDebris?.enabled) {
      this.debrisPool = new ProceduralDebrisPool(spec.proceduralDebris, squash);
      const specDir = this.specRelPath.includes('/') ? this.specRelPath.slice(0, this.specRelPath.lastIndexOf('/')) : '';
      const atlasRel = `${specDir ? specDir + '/' : ''}${spec.proceduralDebris.microAtlasId}.webp`;
      try {
        this.microAtlasTex = await Assets.load<Texture>(fxUrl(atlasRel));
        this.abort.signal.throwIfAborted();
      } catch {
        const fallback = createFallbackDebrisTexture(spec.palette);
        this.ownedTextures.push(fallback);
        this.microAtlasTex = fallback;
      }
      const w = this.microAtlasTex.width;
      const h = this.microAtlasTex.height;
      this.debrisTileTextures = spec.proceduralDebris.uvTiles.map(uv => {
        const tex = new Texture({
          source: this.microAtlasTex!.source,
          frame: new Rectangle(uv.u0 * w, uv.v0 * h, Math.max(1, (uv.u1 - uv.u0) * w), Math.max(1, (uv.v1 - uv.v0) * h)),
          defaultAnchor: { x: 0.5, y: 0.5 },
        });
        this.ownedTextures.push(tex);
        return tex;
      });
    }

    this.buildSceneGraph(spec, squash);
  }

  private buildSceneGraph(spec: SkillSpecV2, squash: number) {
    const circleTex = createMagicCircleTexture(spec.palette);
    const scorchTex = createScorchCraterTexture(spec.palette);
    const haloTex = createHaloRingTexture(spec.palette);
    const lightTex = createRadialLightTexture();
    const pillarTex = createPillarGlowTexture(spec.palette);
    this.ownedTextures.push(circleTex, scorchTex, haloTex, lightTex, pillarTex);

    // Ambient dim veil (covers wide camera pullback)
    this.dimVeil = new Graphics().rect(-1500, -1500, 4000, 3600).fill({ color: 0x060a16, alpha: 1 });
    this.dimVeil.alpha = 0;
    this.dimVeil.visible = false;
    this.under.addChild(this.dimVeil);

    // Slot 0: GROUND_DECAL (caster magic circle + ground zero scorch + ground shockwave ring)
    // Wrap rotating ground rings in an isometric-squashed Container so rotation stays flat on the ground plane.
    this.magicCircleWrap = new Container({ label: 'v23-magic-circle-wrap' });
    this.magicCircleWrap.visible = false;
    this.magicCircleSprite = new Sprite({ texture: circleTex, anchor: 0.5, blendMode: 'add' });
    this.magicCircleWrap.addChild(this.magicCircleSprite);
    this.under.addChild(this.magicCircleWrap);

    this.scorchSprite = new Sprite({ texture: scorchTex, anchor: 0.5 });
    this.scorchSprite.scale.set(1, squash);
    this.scorchSprite.visible = false;
    this.under.addChild(this.scorchSprite);

    this.groundWaveSprite = new Sprite({ texture: haloTex, anchor: 0.5, blendMode: 'add' });
    this.groundWaveSprite.scale.set(1, squash);
    this.groundWaveSprite.visible = false;
    this.under.addChild(this.groundWaveSprite);

    // Slot 1: REAR_VFX (behind target actor)
    this.rearHaloWrap = new Container({ label: 'v23-rear-halo-wrap' });
    this.rearHaloWrap.visible = false;
    this.rearHaloSprite = new Sprite({ texture: haloTex, anchor: 0.5, blendMode: 'add' });
    this.rearHaloWrap.addChild(this.rearHaloSprite);
    this.under.addChild(this.rearHaloWrap);

    this.rearHaloOuterWrap = new Container({ label: 'v23-rear-halo-outer-wrap' });
    this.rearHaloOuterWrap.visible = false;
    this.rearHaloOuterSprite = new Sprite({ texture: haloTex, anchor: 0.5, blendMode: 'add' });
    this.rearHaloOuterWrap.addChild(this.rearHaloOuterSprite);
    this.under.addChild(this.rearHaloOuterWrap);

    // Slot 2: FRONT_VFX (descending plasma pillar + 16-slice jagged lightning bolt + climax impact flash)
    this.pillarGlowSprite = new Sprite({ texture: pillarTex, anchor: { x: 0.5, y: 1 }, blendMode: 'add' });
    this.pillarGlowSprite.visible = false;
    this.over.addChild(this.pillarGlowSprite);

    this.boltGraphics = new Graphics({ blendMode: 'add' });
    this.boltGraphics.visible = false;
    this.over.addChild(this.boltGraphics);

    this.impactFlashSprite = new Sprite({ texture: lightTex, anchor: 0.5, blendMode: 'add' });
    this.impactFlashSprite.tint = this.paletteCore;
    this.impactFlashSprite.visible = false;
    this.over.addChild(this.impactFlashSprite);

    // Slot 3: BODY_RESIDUAL (crackling arcs on target chest)
    this.residualGraphics = new Graphics({ blendMode: 'add' });
    this.residualGraphics.visible = false;
    this.over.addChild(this.residualGraphics);

    // Slot 4: DEBRIS_OVERLAY (pre-allocated SoA sprite pool)
    const debrisCount = this.debrisPool?.capacity ?? 0;
    const fallbackTex = this.debrisTileTextures[0] ?? lightTex;
    for (let i = 0; i < debrisCount; i++) {
      const sp = new Sprite({ texture: fallbackTex, anchor: 0.5 });
      sp.visible = false;
      this.over.addChild(sp);
      this.debrisSprites.push(sp);
    }

    // Dynamic Light Emitter sprites (1/4-res additive glow pass)
    const lightCap = Math.max(4, spec.lightEmitters?.length ?? 0);
    for (let i = 0; i < lightCap; i++) {
      const sp = new Sprite({ texture: lightTex, anchor: 0.5, blendMode: 'add' });
      sp.visible = false;
      this.over.addChild(sp);
      this.lightSprites.push(sp);
    }
  }

  private updateSockets() {
    const { caster, impact } = this.host;
    // socket_cast_hand
    this.socketPositions[SocketIndex.socket_cast_hand * 3] = caster.x + Math.cos((this.heading * Math.PI) / 180) * 18;
    this.socketPositions[SocketIndex.socket_cast_hand * 3 + 1] = caster.y - 54;
    this.socketPositions[SocketIndex.socket_cast_hand * 3 + 2] = 54;
    // socket_caster_root (feet_ground)
    this.socketPositions[SocketIndex.socket_caster_root * 3] = caster.x;
    this.socketPositions[SocketIndex.socket_caster_root * 3 + 1] = caster.y;
    this.socketPositions[SocketIndex.socket_caster_root * 3 + 2] = 0;
    // socket_target_impact (chest)
    this.socketPositions[SocketIndex.socket_target_impact * 3] = impact.x;
    this.socketPositions[SocketIndex.socket_target_impact * 3 + 1] = impact.y - 58;
    this.socketPositions[SocketIndex.socket_target_impact * 3 + 2] = 58;
    // socket_ground_zero (feet_ground)
    this.socketPositions[SocketIndex.socket_ground_zero * 3] = impact.x;
    this.socketPositions[SocketIndex.socket_ground_zero * 3 + 1] = impact.y;
    this.socketPositions[SocketIndex.socket_ground_zero * 3 + 2] = 0;
  }

  async init(heading: number) {
    this.heading = heading;
    await (this.boot ??= this.load());
  }

  async start(heading: number) {
    this.stop();
    const token = this.epoch;
    await this.init(heading);
    if (this.disposed || token !== this.epoch || !this.spec || !this.timing) return;
    this.heading = heading;
    this.updateSockets();
    this.depthPool?.reset();
    this.debrisPool?.reset();
    this.debrisSpawned = false;
    this.startAt = performance.now();
    this.lastTickMs = 0;
    this.elapsedMs = 0;
    this.playing = true;
    this.under.visible = true;
    this.over.visible = true;
    this.renderFrame(0, 0);
  }

  stop() {
    this.epoch++;
    this.playing = false;
    this.startAt = -1;
    this.elapsedMs = 0;
    this.cameraState[CameraDirectorField.ZoomPct] = 100;
    this.cameraState[CameraDirectorField.ShakeOffsetX] = 0;
    this.cameraState[CameraDirectorField.ShakeOffsetY] = 0;
    this.cameraState[CameraDirectorField.AmbientDimFactor] = 1;
    this.cameraState[CameraDirectorField.HitStopActive] = 0;
    this.under.visible = false;
    this.over.visible = false;
    this.debrisPool?.reset();
    this.depthPool?.reset();
  }

  tick(now: number): number {
    if (!this.playing || !this.spec || !this.timing) return -1;
    let rawElapsed = Math.max(0, now - this.startAt);
    const total = this.timing.totalDurationMs;
    if (rawElapsed >= total) {
      if (this.host.loop.checked) {
        const period = total + LOOP_GAP_MS;
        if (rawElapsed >= period) {
          this.startAt = now - (rawElapsed % period);
          rawElapsed = rawElapsed % period;
          this.lastTickMs = 0;
          this.debrisSpawned = false;
          this.debrisPool?.reset();
        } else {
          this.elapsedMs = total;
          this.renderFrame(total, 0);
          return total;
        }
      } else {
        this.playing = false;
        this.elapsedMs = total;
        this.renderFrame(total, 0);
        this.under.visible = false;
        this.over.visible = false;
        return -1;
      }
    }
    const dt = Math.max(0, rawElapsed - this.lastTickMs);
    this.lastTickMs = rawElapsed;
    this.elapsedMs = rawElapsed;
    this.renderFrame(rawElapsed, dt);
    return rawElapsed;
  }

  private spawnDebrisBurst() {
    if (!this.debrisPool || !this.spec?.proceduralDebris?.enabled) return;
    const dSpec = this.spec.proceduralDebris;
    const count = Math.min(this.debrisPool.capacity, dSpec.maxParticles);
    const minLife = dSpec.lifetimeMs.min;
    const maxLife = dSpec.lifetimeMs.max;
    for (let i = 0; i < count; i++) {
      const a = deterministicRand(i * 3.1 + 1) * Math.PI * 2;
      const r0 = 14 + deterministicRand(i * 2.3 + 0.5) * 26;
      const speed = 95 + deterministicRand(i * 5.7 + 2) * 230;
      const vx = Math.cos(a) * speed;
      const vy = Math.sin(a) * speed;
      const vz = 175 + deterministicRand(i * 7.3 + 3) * 320;
      const rot = deterministicRand(i * 11.1 + 4) * Math.PI * 2;
      const angVel = (deterministicRand(i * 13.7 + 5) - 0.5) * 14;
      const scale = 0.16 + deterministicRand(i * 17.3 + 6) * 0.22;
      const life = minLife + deterministicRand(i * 19.9 + 7) * (maxLife - minLife);
      this.debrisPool.spawn(Math.cos(a) * r0, Math.sin(a) * r0, 6 + deterministicRand(i * 23.1) * 18, vx, vy, vz, rot, angVel, scale, life, i);
    }
  }

  private renderFrame(ms: number, dtMs: number) {
    const spec = this.spec!;
    const t = this.timing!;
    const squash = spec.projection?.yCompression || V23_ISO_GROUND_SQUASH;
    this.updateSockets();

    // 1. Evaluate Camera & Screen Director (FOV zoom, hit-stop, shake, ambient dim)
    const trajRad = (this.heading * Math.PI) / 180;
    evaluateCameraDirector(spec.cameraProfile, ms, t.impactMs, trajRad, this.cameraState);
    const frozen = this.cameraState[CameraDirectorField.HitStopActive] === 1;
    const dimFactor = this.cameraState[CameraDirectorField.AmbientDimFactor];
    // Hold the visual clock at impactMs during hit-stop so shockwaves, halos, and lights freeze with the bolt.
    const vMs = frozen ? t.impactMs : ms;

    if (this.dimVeil) {
      const dimAlpha = Math.max(0, Math.min(0.75, 1 - dimFactor));
      this.dimVeil.alpha = dimAlpha;
      this.dimVeil.visible = dimAlpha > 0.002;
    }

    const casterX = this.socketPositions[SocketIndex.socket_caster_root * 3];
    const casterY = this.socketPositions[SocketIndex.socket_caster_root * 3 + 1];
    const targetX = this.socketPositions[SocketIndex.socket_target_impact * 3];
    const targetY = this.socketPositions[SocketIndex.socket_target_impact * 3 + 1];
    const groundX = this.socketPositions[SocketIndex.socket_ground_zero * 3];
    const groundY = this.socketPositions[SocketIndex.socket_ground_zero * 3 + 1];

    // Update IsoDepthSandwichPool sort keys (zero-GC)
    if (this.depthPool) {
      this.depthPool.reset();
      this.depthPool.acquire(casterX, casterY, 0, LayerSlotRank.GROUND_DECAL);
      this.depthPool.acquire(groundX, groundY, 0, LayerSlotRank.GROUND_DECAL);
      this.depthPool.acquire(targetX, targetY, 58, LayerSlotRank.REAR_VFX);
      this.depthPool.acquire(targetX, targetY, 58, LayerSlotRank.FRONT_VFX);
      this.depthPool.acquire(targetX, targetY, 58, LayerSlotRank.BODY_RESIDUAL);
      this.depthPool.acquire(groundX, groundY, 0, LayerSlotRank.DEBRIS_OVERLAY);
      this.depthPool.sort();
    }

    // 2. GROUND_DECAL: Caster magic circle
    if (this.magicCircleWrap && this.magicCircleSprite) {
      const circleStart = t.telegraphEndMs;
      const circleEnd = t.impactMs + t.impactDurationMs;
      if (vMs >= circleStart && vMs <= circleEnd) {
        const enter = applyEasing((vMs - circleStart) / Math.max(1, t.descentStartMs - circleStart), 'easeOutCubic');
        const fadeOut = vMs > t.impactMs ? Math.max(0, 1 - (vMs - t.impactMs) / Math.max(1, t.impactDurationMs)) : 1;
        const s = 0.35 + enter * 0.65;
        this.magicCircleWrap.position.set(casterX, casterY);
        this.magicCircleWrap.scale.set(s, s * squash);
        this.magicCircleSprite.rotation = (vMs - circleStart) * 0.0024;
        this.magicCircleSprite.alpha = Math.min(1, enter * 1.2) * fadeOut;
        this.magicCircleWrap.visible = this.magicCircleSprite.alpha > 0.005;
      } else {
        this.magicCircleWrap.visible = false;
      }
    }

    // 3. GROUND_DECAL: Ground-zero scorch & shockwave
    const postImpact = vMs - t.impactMs;
    if (this.scorchSprite) {
      if (postImpact >= 0 && vMs < t.totalDurationMs) {
        const grow = applyEasing(Math.min(1, postImpact / 120), 'easeOutBack');
        const remain = 1 - postImpact / Math.max(1, t.totalDurationMs - t.impactMs);
        const fade = remain < 0.3 ? remain / 0.3 : 1;
        const s = 0.5 + grow * 0.68;
        this.scorchSprite.position.set(groundX, groundY);
        this.scorchSprite.scale.set(s, s * squash);
        this.scorchSprite.alpha = 0.92 * fade;
        this.scorchSprite.visible = this.scorchSprite.alpha > 0.005;
      } else {
        this.scorchSprite.visible = false;
      }
    }
    if (this.groundWaveSprite) {
      if (postImpact >= 0 && postImpact <= 420) {
        const u = postImpact / 420;
        const s = 0.35 + applyEasing(u, 'easeOutCubic') * 1.95;
        this.groundWaveSprite.position.set(groundX, groundY);
        this.groundWaveSprite.scale.set(s, s * squash);
        this.groundWaveSprite.alpha = (1 - u) * (1 - u);
        this.groundWaveSprite.visible = this.groundWaveSprite.alpha > 0.005;
      } else {
        this.groundWaveSprite.visible = false;
      }
    }

    // 4. REAR_VFX: Thunder halos behind target (squashed wrapper keeps rings flat in isometric plane)
    if (this.rearHaloWrap && this.rearHaloSprite && this.rearHaloOuterWrap && this.rearHaloOuterSprite) {
      const haloStart = t.descentStartMs;
      const haloEnd = t.impactMs + t.hitStopMs + 420;
      if (vMs >= haloStart && vMs <= haloEnd) {
        const buildup = Math.min(1, (vMs - haloStart) / Math.max(1, t.impactMs - haloStart));
        const decay = postImpact > t.hitStopMs ? Math.max(0, 1 - (postImpact - t.hitStopMs) / 420) : 1;
        const s1 = 0.45 + buildup * 0.55 + (postImpact >= 0 ? Math.min(0.45, (postImpact / 280) * 0.45) : 0);
        this.rearHaloWrap.position.set(targetX, targetY);
        this.rearHaloWrap.scale.set(s1, s1 * squash * 1.15);
        this.rearHaloSprite.rotation = vMs * 0.004;
        this.rearHaloSprite.alpha = (0.35 + buildup * 0.55) * decay;
        this.rearHaloWrap.visible = this.rearHaloSprite.alpha > 0.005;

        const s2 = s1 * 1.38;
        this.rearHaloOuterWrap.position.set(targetX, targetY);
        this.rearHaloOuterWrap.scale.set(s2, s2 * squash * 0.95);
        this.rearHaloOuterSprite.rotation = -vMs * 0.003;
        this.rearHaloOuterSprite.alpha = this.rearHaloSprite.alpha * 0.6;
        this.rearHaloOuterWrap.visible = this.rearHaloOuterSprite.alpha > 0.005;
      } else {
        this.rearHaloWrap.visible = false;
        this.rearHaloOuterWrap.visible = false;
      }
    }

    // 5. FRONT_VFX: Descending plasma pillar + N-slice jagged lightning bolt
    const slices = spec.meshSlices?.[0]?.slices ?? 16;
    const pillarEnd = t.impactMs + t.hitStopMs + t.impactDurationMs;
    if (this.pillarGlowSprite && this.boltGraphics && this.impactFlashSprite) {
      if (vMs >= t.descentStartMs && vMs <= pillarEnd) {
        const skyY = groundY - 460;
        const isDescent = vMs < t.impactMs;
        const descentU = isDescent ? applyEasing((vMs - t.descentStartMs) / Math.max(1, t.descentDurationMs), 'easeInCubic') : 1;
        const impactFade = postImpact > t.hitStopMs ? Math.max(0, 1 - (postImpact - t.hitStopMs) / Math.max(1, t.impactDurationMs)) : 1;
        const tipY = skyY + (groundY - skyY) * descentU;

        // Soft plasma column
        const colW = isDescent ? 0.35 + descentU * 0.55 : 1.15 * (0.4 + 0.6 * impactFade);
        this.pillarGlowSprite.position.set(groundX, tipY);
        this.pillarGlowSprite.scale.set(colW, Math.max(0.05, (tipY - skyY) / 512));
        this.pillarGlowSprite.alpha = (isDescent ? 0.35 + descentU * 0.55 : 0.95) * impactFade;
        this.pillarGlowSprite.visible = this.pillarGlowSprite.alpha > 0.005;

        // N-slice segmented lightning bolt (holds pose during hit-stop!)
        const g = this.boltGraphics;
        g.clear();
        const jitterStep = Math.floor(vMs / 33);
        const outerW = isDescent ? 7 : 18 * (0.35 + 0.65 * impactFade);
        const coreW = isDescent ? 2.5 : 7.5 * (0.35 + 0.65 * impactFade);
        const amp = isDescent ? 18 : 26;

        // Primary segmented bolt
        g.moveTo(groundX, skyY);
        for (let s = 1; s <= slices; s++) {
          const frac = s / slices;
          const y = skyY + (tipY - skyY) * frac;
          const edgeFade = s === slices ? 0 : Math.sin(frac * Math.PI);
          const dx = (deterministicRand(jitterStep * 31 + s * 7.1) - 0.5) * 2 * amp * edgeFade;
          g.lineTo(groundX + dx, y);
        }
        g.stroke({ width: outerW, color: this.paletteMain, alpha: 0.72 * impactFade, cap: 'round', join: 'round' });

        g.moveTo(groundX, skyY);
        for (let s = 1; s <= slices; s++) {
          const frac = s / slices;
          const y = skyY + (tipY - skyY) * frac;
          const edgeFade = s === slices ? 0 : Math.sin(frac * Math.PI);
          const dx = (deterministicRand(jitterStep * 31 + s * 7.1) - 0.5) * 2 * amp * edgeFade;
          g.lineTo(groundX + dx, y);
        }
        g.stroke({ width: coreW, color: this.paletteCore, alpha: 0.98 * impactFade, cap: 'round', join: 'round' });

        // Branching secondary lightning arcs during climax impact
        if (!isDescent && impactFade > 0.1) {
          for (let b = 0; b < 3; b++) {
            const startFrac = 0.25 + b * 0.22;
            const sy = skyY + (groundY - skyY) * startFrac;
            const dir = b % 2 === 0 ? 1 : -1;
            let bx = groundX;
            let by = sy;
            g.moveTo(bx, by);
            for (let k = 1; k <= 5; k++) {
              bx += dir * (14 + deterministicRand(jitterStep * 17 + b * 19 + k * 5) * 26);
              by += 22 + deterministicRand(jitterStep * 13 + b * 29 + k * 3) * 18;
              g.lineTo(bx, Math.min(groundY, by));
            }
            g.stroke({ width: 3.5 * impactFade, color: this.paletteMain, alpha: 0.75 * impactFade });
          }
        }
        g.visible = impactFade > 0.01;

        // Impact flash bloom
        if (!isDescent && postImpact <= 260) {
          const flashU = postImpact / 260;
          const flashS = 1.6 + (1 - flashU) * 2.2;
          this.impactFlashSprite.position.set(targetX, targetY);
          this.impactFlashSprite.scale.set(flashS);
          this.impactFlashSprite.alpha = (1 - flashU) * (1 - flashU) * 0.95;
          this.impactFlashSprite.visible = this.impactFlashSprite.alpha > 0.005;
        } else {
          this.impactFlashSprite.visible = false;
        }
      } else {
        this.pillarGlowSprite.visible = false;
        this.boltGraphics.visible = false;
        this.impactFlashSprite.visible = false;
      }
    }

    // 6. BODY_RESIDUAL: Crackling arcs clinging to target chest
    if (this.residualGraphics) {
      const resElapsed = vMs - t.residualStartMs;
      if (resElapsed >= 0 && resElapsed < t.residualDurationMs) {
        const resFade = 1 - resElapsed / Math.max(1, t.residualDurationMs);
        const g = this.residualGraphics;
        g.clear();
        const step = Math.floor(resElapsed / 42);
        const arcCount = 5;
        for (let a = 0; a < arcCount; a++) {
          const a0 = deterministicRand(step * 23 + a * 11.3) * Math.PI * 2;
          const r0 = 14 + deterministicRand(step * 17 + a * 5.7) * 22;
          let px = targetX + Math.cos(a0) * r0;
          let py = targetY + Math.sin(a0) * r0 * 1.25;
          g.moveTo(px, py);
          for (let seg = 1; seg <= 4; seg++) {
            const ang = a0 + seg * 0.65 + (deterministicRand(step * 19 + a * 7 + seg) - 0.5) * 0.9;
            const rad = 16 + deterministicRand(step * 29 + a * 13 + seg) * 24;
            px = targetX + Math.cos(ang) * rad;
            py = targetY + Math.sin(ang) * rad * 1.3;
            g.lineTo(px, py);
          }
          g.stroke({ width: 3.2, color: this.paletteMain, alpha: 0.72 * resFade });
          g.stroke({ width: 1.3, color: this.paletteCore, alpha: 0.95 * resFade });
        }
        g.visible = resFade > 0.01;
      } else {
        this.residualGraphics.visible = false;
      }
    }

    // 7. DEBRIS_OVERLAY: Procedural SoA physics pool (frozen during hit-stop!)
    if (this.debrisPool) {
      if (!this.debrisSpawned && ms >= t.impactMs) {
        this.debrisSpawned = true;
        this.spawnDebrisBurst();
      }
      if (!frozen && dtMs > 0) {
        this.debrisPool.step(dtMs);
      }
      const active = this.debrisPool.activeCount;
      const tiles = this.debrisTileTextures;
      for (let i = 0; i < this.debrisSprites.length; i++) {
        const sp = this.debrisSprites[i];
        if (i < active && this.debrisPool.alpha[i] > 0.005) {
          const tileIdx = this.debrisPool.uvTileIndex[i];
          if (tiles.length > 0 && sp.texture !== tiles[tileIdx]) sp.texture = tiles[tileIdx];
          sp.position.set(groundX + this.debrisPool.screenX[i], groundY + this.debrisPool.screenY[i]);
          sp.rotation = this.debrisPool.rot[i];
          sp.scale.set(this.debrisPool.scale[i]);
          sp.alpha = this.debrisPool.alpha[i];
          sp.visible = true;
        } else {
          sp.alpha = 0;
          sp.visible = false;
        }
      }
    }

    // 8. Dynamic Light Emitters (1/4-res ambient light buffer pass)
    const activeLights = evaluateLightEmitters(spec.lightEmitters, this.socketPositions, vMs, this.lightBuffer);
    const data = this.lightBuffer.data;
    for (let i = 0; i < this.lightSprites.length; i++) {
      const sp = this.lightSprites[i];
      if (i < activeLights) {
        const base = i * V23_LIGHT_STRIDE_FLOATS;
        const lx = data[base];
        const ly = data[base + 1];
        const radius = data[base + 3];
        const r = Math.min(255, Math.round(data[base + 4] * 255));
        const g = Math.min(255, Math.round(data[base + 5] * 255));
        const b = Math.min(255, Math.round(data[base + 6] * 255));
        const intensity = data[base + 7];
        sp.position.set(lx, ly);
        sp.scale.set((radius * 2) / 128, ((radius * 2) / 128) * (ly === groundY || ly === casterY ? squash : 1));
        sp.tint = (r << 16) | (g << 8) | b;
        sp.alpha = Math.min(0.68, intensity * 0.2);
        sp.visible = sp.alpha > 0.005;
      } else {
        sp.visible = false;
      }
    }
  }

  get active() { return this.playing; }
  get frozen() { return this.playing && this.cameraState[CameraDirectorField.HitStopActive] === 1; }
  get directionDeg() { return this.heading; }
  get frame() { return Math.floor((this.elapsedMs * 60) / 1000); }
  get soundPlaying() { return false; }
  get cameraZoom() { return this.cameraState[CameraDirectorField.ZoomPct] / 100; }
  get cameraShakeX() { return this.host.shake.checked ? this.cameraState[CameraDirectorField.ShakeOffsetX] : 0; }
  get cameraShakeY() { return this.host.shake.checked ? this.cameraState[CameraDirectorField.ShakeOffsetY] : 0; }
  get impactMs() { return this.timing?.impactMs; }
  get releaseMs() { return this.timing ? this.timing.impactMs + this.timing.hitStopMs : undefined; }
  get descentStartMs() { return this.timing?.descentStartMs ?? 450; }

  async destroy() {
    this.disposed = true;
    this.stop();
    this.abort.abort();
    this.under.removeFromParent();
    this.over.removeFromParent();
    this.under.destroy({ children: true });
    this.over.destroy({ children: true });
    for (const tex of this.ownedTextures) tex.destroy(true);
    this.ownedTextures = [];
    this.debrisTileTextures = [];
  }
}
