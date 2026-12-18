// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Generic, schema-driven V23 SkillSpec v2 Showcase Preview Runner.
// Renders any SkillSpecV2 JSON with its 5-slot 2.5D depth sandwich, camera director (FOV zoom, vertical/directional
// shake, ambient dim, hit-stop), 1/4-res dynamic light emitters, branching lightning arcs (meshSlices drive the primary
// bolt), baked sprite-atlas decals and SoA procedural debris. Sprites come from the spec's declared vram.atlases via
// <atlasId>.atlas.json manifests (bake-v23-atlas.mjs); every per-frame update writes into preallocated sprites and
// typed arrays, with no Graphics rebuilds, closures or arrays in the frame loop.
import { Assets, Container, Graphics, MeshSimple, Rectangle, Sprite, Texture } from 'pixi.js';
import type { PointData } from 'pixi.js';
import type { PreviewSkill } from './preview-skill';
import {
  V23_LAYER_MASK_ALL,
  V23_LAYER_SLOT_BIT,
  deriveContactsManifest,
  normalizeV23LayerMask,
  type ContactsManifest,
} from '../../runtime/src/index';
import {
  ArcParams,
  BarrageTrajectoryBuffer,
  CameraDirectorField,
  CrystallineShatterBuffer,
  DynamicLightBuffer,
  ImplosionParticleBuffer,
  IsoDepthSandwichPool,
  LavaFissureSlabsBuffer,
  LayerSlotRank,
  LightningArcBuffer,
  OrbitalFormationBuffer,
  PlasmaRibbonBuffer,
  ProceduralDebrisPool,
  SocketIndex,
  V23_ARC_SEGMENT_FLOATS,
  V23_BARRAGE_SWORD_FLOATS,
  V23_FISSURE_SLAB_FLOATS,
  V23_IMPLOSION_PARTICLE_FLOATS,
  V23_ISO_GROUND_SQUASH,
  V23_LIGHT_STRIDE_FLOATS,
  V23_ORBITAL_SWORD_FLOATS,
  V23_PIN_BARB_FLOATS,
  V23_RIBBON_SEGMENT_FLOATS,
  V23_SHATTER_SPIRE_FLOATS,
  arcHash,
  computeAudioTriggerMs,
  computeSpecTiming,
  createCameraDirectorState,
  CAMERA_CLOCK_FLOATS,
  evaluateCameraDirectorFrame,
  evaluateLightEmittersFrame,
  type OrbitalArrayChoreography,
  type SkillSpecV2,
  type SpecTiming,
  type ThermobaricDashSlashChoreography,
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

type AtlasFrame = { frame: { x: number; y: number; w: number; h: number }; sourceSize: { w: number; h: number }; spriteSourceSize: { x: number; y: number; w: number; h: number } };
type AtlasManifest = { atlas: string; image: string; mipmaps?: boolean; frames: Record<string, AtlasFrame> };

const root = new URL('../', import.meta.url);
const fxUrl = (relPath: string) => new URL('fx/' + relPath.replace(/^\/+/, ''), root).href;
const LOOP_GAP_MS = 600;
const AUDIO_LEAD_S = 0.05;
const AUDIO_DEADLINE_MS = 1500;
const SKY_HEIGHT_PX = 460;
const TAU = Math.PI * 2;
const GROUND_ARC_CAPACITY = 240;
const FRONT_ARC_CAPACITY = 220;
const EMBER_CAPACITY = 48;
// Per-cast constants of the ground arcs and thunder spears.
const GROUND_ARC_ANGLE = Float64Array.from({ length: 10 }, (_, k) => (k / 10) * TAU + arcHash(k * 3.7) * 0.5);
const GROUND_ARC_COS = Float64Array.from(GROUND_ARC_ANGLE, a => Math.cos(a));
const GROUND_ARC_SIN = Float64Array.from(GROUND_ARC_ANGLE, a => Math.sin(a));
const GROUND_ARC_LEN = Float64Array.from({ length: 10 }, (_, k) => 130 + arcHash(k * 5.1) * 130);
const SPEAR_ANGLE = Float64Array.from({ length: 4 }, (_, k) => Math.PI / 4 + (k * Math.PI) / 2 + arcHash(k * 2.9) * 0.4);
const SPEAR_REACH = Float64Array.from({ length: 4 }, (_, k) => 105 + arcHash(k * 4.1) * 40);
const SPEAR_DX = Float64Array.from({ length: 4 }, (_, k) => Math.cos(SPEAR_ANGLE[k]) * SPEAR_REACH[k]);
const SPEAR_DY = Float64Array.from({ length: 4 }, (_, k) => Math.sin(SPEAR_ANGLE[k]) * SPEAR_REACH[k]);
const SPEAR_SKY_DX = Float64Array.from({ length: 4 }, (_, k) => Math.cos(SPEAR_ANGLE[k]) * SPEAR_REACH[k] * 0.35);

/** Per-frame values shared by the render passes (a typed array: passes read them without boxed arguments). */
const enum FS {
  Ms, Dt, VMs, Frozen, Squash, CasterX, CasterY, TargetX, TargetY, GroundX, GroundY, SkyX, SkyY,
  Post, PostRel, Release, ImpactEnd, ImpactFade, Step33, Step50, EndFade, DescentU, Gather, COUNT,
}
/** Singleton display nodes driven through the node table [x, y, scaleX, scaleY, rotation, alpha] by applyNodes. */
const enum S {
  DimVeil, Crater, CraterGlow, CasterWrap, CasterSeal, CasterRing, TargetWrap, TargetSeal, Ring0, Ring1,
  StormCloud, StormGlow, Aureole, Column, SkyOrb, ImpactOrb, Flare, FlashVeil, ChestOrb, COUNT,
}
const NODE_FLOATS = 6;

/**
 * Pre-boxed number tables. A fractional value written through a Pixi setter (alpha, rotation, scale, position) is stored
 * as a fresh heap number on every frame; a value read from a tagged (PACKED_ELEMENTS) array is already a heap object, so
 * the setter stores the shared box and the frame allocates nothing. Steps sit below what 8-bit output or a pixel shows.
 */
function boxedTable(count: number, value: (i: number) => number): number[] {
  const table = [{}] as unknown as number[]; // seeded with an object so the elements stay tagged boxes, never raw doubles
  table.length = 0;
  for (let i = 0; i < count; i++) table.push(value(i));
  return table;
}
// Power-of-two tables indexed with `(v * RES + 0.5) | 0) & MASK` written inline at each write (a helper call left out of line
// would box its argument): alpha saturates at 1, scale covers [0, 32), rotation wraps one turn, position covers 8192 px.
const QA_RES = 1024, QA_MASK = 2047, QA = boxedTable(QA_MASK + 1, i => Math.min(1, i / QA_RES));
const QS_RES = 256, QS_MASK = 8191, QS = boxedTable(QS_MASK + 1, i => i / QS_RES);
const QR_RES = 8192 / TAU, QR_MASK = 8191, QR = boxedTable(QR_MASK + 1, i => i / QR_RES);
const QP_MIN = -2048, QP_RES = 2, QP_MASK = 16383, QP = boxedTable(QP_MASK + 1, i => QP_MIN + i / QP_RES);
/** One IsoDepthSandwichPool anchor per slot: socket, height, LayerSlotRank. */
const DEPTH_SOCKET = Uint8Array.of(SocketIndex.socket_caster_root, SocketIndex.socket_ground_zero, SocketIndex.socket_target_impact,
  SocketIndex.socket_target_impact, SocketIndex.socket_target_impact, SocketIndex.socket_ground_zero);
const DEPTH_Z = Uint8Array.of(0, 0, 58, 58, 58, 0);
const DEPTH_RANK = Uint8Array.of(LayerSlotRank.GROUND_DECAL, LayerSlotRank.GROUND_DECAL, LayerSlotRank.REAR_VFX,
  LayerSlotRank.FRONT_VFX, LayerSlotRank.BODY_RESIDUAL, LayerSlotRank.DEBRIS_OVERLAY);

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

// Stand-in for any atlas role a spec does not ship (or when the atlas fails to load).
function createRadialLightTexture(): Texture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return Texture.from(c);
}

function createFallbackDebrisTexture(palette: SkillSpecV2['palette']): Texture {
  const [c, ctx] = makeCanvas(256, 256);
  for (let i = 0; i < 4; i++) {
    const x = i * 64 + 32, y = 32;
    ctx.fillStyle = palette.scorch || '#2b231a';
    ctx.beginPath();
    ctx.moveTo(x - 18, y - 6); ctx.lineTo(x - 4, y - 20); ctx.lineTo(x + 16, y - 10); ctx.lineTo(x + 20, y + 10); ctx.lineTo(x + 2, y + 20); ctx.lineTo(x - 16, y + 12);
    ctx.closePath();
    ctx.fill();
  }
  return Texture.from(c);
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Pre-allocated glow+core sprite pair per lightning segment; reads a LightningArcBuffer each frame. Segment sprites stay
 * visible and unused ones drop to alpha 0: toggling `visible` marks the render group's structure dirty (an instruction
 * rebuild) and emits visibleChanged, which every 33 ms re-seed of the bolts would otherwise trigger.
 */
class ArcSpritePool {
  private readonly glows: Sprite[] = [];
  private readonly cores: Sprite[] = [];
  private readonly glowW: number;
  private readonly glowH: number;
  private readonly coreW: number;
  private readonly coreH: number;
  private shown = 0;

  constructor(parent: Container, readonly capacity: number, glowTex: Texture, coreTex: Texture, glowTint: number, coreTint: number) {
    for (let i = 0; i < capacity; i++) {
      const sp = new Sprite({ texture: glowTex, anchor: 0.5, blendMode: 'add' });
      sp.tint = glowTint;
      sp.alpha = 0;
      parent.addChild(sp);
      this.glows.push(sp);
    }
    for (let i = 0; i < capacity; i++) {
      const sp = new Sprite({ texture: coreTex, anchor: 0.5, blendMode: 'add' });
      sp.tint = coreTint;
      sp.alpha = 0;
      parent.addChild(sp);
      this.cores.push(sp);
    }
    this.glowW = glowTex.orig.width;
    this.glowH = glowTex.orig.height;
    this.coreW = coreTex.orig.width;
    this.coreH = coreTex.orig.height;
  }

  draw(buf: LightningArcBuffer, glowScale: number) {
    const d = buf.data;
    const n = Math.min(buf.count, this.capacity);
    for (let i = 0; i < n; i++) {
      const b = i * V23_ARC_SEGMENT_FLOATS;
      const x0 = d[b], y0 = d[b + 1], x1 = d[b + 2], y1 = d[b + 3], w = d[b + 4], a = d[b + 5];
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy) + w * 0.6;
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, rot = Math.atan2(dy, dx);
      const px = QP[(((mx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], py = QP[(((my - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], r = QR[((rot * QR_RES + 0.5) | 0) & QR_MASK], al = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
      const g = this.glows[i];
      g.position.set(px, py);
      g.rotation = r;
      g.scale.set(QS[((len / this.glowW * QS_RES + 0.5) | 0) & QS_MASK], QS[(((w * glowScale) / this.glowH * QS_RES + 0.5) | 0) & QS_MASK]);
      g.alpha = al;
      const c = this.cores[i];
      c.position.set(px, py);
      c.rotation = r;
      c.scale.set(QS[((len / this.coreW * QS_RES + 0.5) | 0) & QS_MASK], QS[(((Math.max(1.6, w) * 1.5) / this.coreH * QS_RES + 0.5) | 0) & QS_MASK]);
      c.alpha = al;
    }
    for (let i = n; i < this.shown; i++) {
      this.glows[i].alpha = 0;
      this.cores[i].alpha = 0;
    }
    this.shown = n;
  }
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
  private emberPool?: ProceduralDebrisPool;
  private readonly cameraState = createCameraDirectorState();
  private readonly lightBuffer = new DynamicLightBuffer(32);
  private readonly socketPositions = new Float32Array(12);
  private readonly groundArcs = new LightningArcBuffer(GROUND_ARC_CAPACITY);
  private readonly frontArcs = new LightningArcBuffer(FRONT_ARC_CAPACITY);
  private readonly arcParams = new ArcParams();
  private readonly strikeArcParams = new ArcParams();
  private readonly spearArcParams = new ArcParams();
  private lightTints = new Int32Array(0);
  private readonly fs = new Float64Array(FS.COUNT);
  private fx = new Float32Array(S.COUNT * NODE_FLOATS);
  private nodes: Container[] = [];
  private readonly camClock = new Float64Array(CAMERA_CLOCK_FLOATS);
  private readonly lightClock = new Float64Array(1);
  private columnTexH = 1;
  /** Camera outputs the host reads every frame, set by frameSetup: a pre-boxed zoom and whole-pixel shake (no getter math). */
  private zoomBox = 1;
  private readonly shakePx = new Int32Array(2);
  private meshSlices = 16;

  private ownedTextures: Texture[] = [];
  private frameTextures: Texture[] = [];
  private loadedUrls: string[] = [];
  private readonly atlasFrames = new Map<string, Texture>();
  private fallbackTex?: Texture;
  private debrisTileTextures: Texture[] = [];

  private dimVeil?: Graphics;
  private flashVeil?: Graphics;
  // GROUND_DECAL
  private craterSprite?: Sprite;
  private craterGlowSprite?: Sprite;
  private casterSealWrap?: Container;
  private casterSealSprite?: Sprite;
  private casterRingSprite?: Sprite;
  private targetSealWrap?: Container;
  private targetSealSprite?: Sprite;
  private shockRings: Sprite[] = [];
  private groundArcPool?: ArcSpritePool;
  // REAR_VFX
  private stormCloudSprite?: Sprite;
  private stormGlowSprite?: Sprite;
  private aureoleSprite?: Sprite;
  // FRONT_VFX + BODY_RESIDUAL
  private columnSprite?: Sprite;
  private skyOrbSprite?: Sprite;
  private frontArcPool?: ArcSpritePool;
  private impactOrbSprite?: Sprite;
  private chestOrbSprite?: Sprite;
  private flareSprite?: Sprite;
  // DEBRIS_OVERLAY
  private debrisSprites: Sprite[] = [];
  private emberSprites: Sprite[] = [];
  private lightSprites: Sprite[] = [];
  // Schema-driven orbital-barrage-shatter buffers & sprite pools (allocated only when spec.choreography.kind === 'orbital-barrage-shatter')
  private orbitalChoreo?: OrbitalArrayChoreography;
  private orbitalBuf?: OrbitalFormationBuffer;
  private barrageBuf?: BarrageTrajectoryBuffer;
  private shatterBuf?: CrystallineShatterBuffer;
  private ribbonSprites: Sprite[] = [];
  private ribbonShown = 0;
  private orbitalRearSprites: Sprite[] = [];
  private orbitalFrontSprites: Sprite[] = [];
  private orbitalShown = 0;
  private barrageSlashSprites: Sprite[] = [];
  private barrageSlashShown = 0;
  private barrageSwordSprites: Sprite[] = [];
  private barrageSwordShown = 0;
  private spireSprites: Sprite[] = [];
  private spireShown = 0;
  private ribbonTexW = 1;
  private ribbonTexH = 1;
  private slashTexW = 1;
  private slashTexH = 1;
  // Schema-driven thermobaric-dash-slash buffers & display pools (allocated only when spec.choreography.kind === 'thermobaric-dash-slash')
  private thermobaricChoreo?: ThermobaricDashSlashChoreography;
  private implosionBuf?: ImplosionParticleBuffer;
  private plasmaRibbonBuf?: PlasmaRibbonBuffer;
  private fissureSlabsBuf?: LavaFissureSlabsBuffer;
  private scorchWrap?: Container;
  private scorchSprite?: Sprite;
  private fissureWrap?: Container;
  private fissureSprite?: Sprite;
  private fissureGlowSprite?: Sprite;
  private bladeTelegraphSprite?: Sprite;
  private bladeDashSprite?: Sprite;
  private plasmaMesh?: MeshSimple;
  private implosionEmberSprites: Sprite[] = [];
  private implosionCharcoalSprites: Sprite[] = [];
  private implosionShown = 0;
  private pinBarbSprites: Sprite[] = [];
  private pinBarbShown = 0;
  private dashStreakSprites: Sprite[] = [];
  private dashStreakShown = 0;
  private fissureRearSlabSprites: Sprite[] = [];
  private fissureFrontSlabSprites: Sprite[] = [];
  private fissureSlabShown = 0;
  private scorchTexW = 1;
  private dashStreakTexW = 1;
  private dashStreakTexH = 1;

  private boot?: Promise<void>;
  private epoch = 0;
  private heading = 0;
  private startAt = -1;
  private lastTickMs = 0;
  private elapsedMs = 0;
  private debrisSpawned = false;
  private disposed = false;
  private playing = false;
  private speedScale = 1;
  private currentLayerMask: number = V23_LAYER_MASK_ALL;
  private cachedContacts?: ContactsManifest;
  private paletteCore = 0xf5fcff;
  private paletteMain = 0x5ecbff;
  private cueBuffer?: Promise<AudioBuffer | undefined>;
  private audioCtx?: AudioContext;
  private audioData?: AudioBuffer;
  private source?: AudioBufferSourceNode;
  private tailSource?: AudioBufferSourceNode;
  private audioTriggerMs = 0;
  private outputDelayS = 0;

  constructor(private readonly host: Host, id: string, specRelPath: string) {
    this.id = id;
    this.specRelPath = specRelPath;
    host.under.addChild(this.under);
    host.over.addChild(this.over);
    const sp = this.strikeArcParams;
    sp.branchLenMin = 0.3; sp.branchLenRange = 0.45; sp.branchAngleMin = 0.3; sp.branchAngleRange = 0.65;
    sp.branchWidthScale = 0.55; sp.branchAlphaScale = 0.78; sp.taper = 0.35; sp.freeEnd = false; sp.branchSquash = 1;
    const tp = this.spearArcParams;
    tp.slices = 12; tp.amp = 24; tp.branchChance = 0.4; tp.branchDepth = 1;
    tp.branchLenMin = 0.3; tp.branchLenRange = 0.45; tp.branchAngleMin = 0.3; tp.branchAngleRange = 0.65;
    tp.branchWidthScale = 0.55; tp.branchAlphaScale = 0.78; tp.taper = 0.4; tp.freeEnd = false; tp.branchSquash = 1;
  }

  private specFile(name: string) {
    const specDir = this.specRelPath.includes('/') ? this.specRelPath.slice(0, this.specRelPath.lastIndexOf('/')) : '';
    return `${specDir ? specDir + '/' : ''}${name}`;
  }

  private async loadTexture(relPath: string): Promise<Texture> {
    const url = fxUrl(relPath);
    const tex = await Assets.load<Texture>(url);
    this.loadedUrls.push(url);
    this.abort.signal.throwIfAborted();
    return tex;
  }

  private async loadAtlas(atlasId: string) {
    const res = await fetch(fxUrl(this.specFile(`${atlasId}.atlas.json`)), { signal: this.abort.signal });
    if (!res.ok) throw Error(`V23 atlas: HTTP ${res.status} ${atlasId}`);
    const manifest = (await res.json()) as AtlasManifest;
    const base = await this.loadTexture(this.specFile(manifest.image));
    if (manifest.mipmaps) {
      base.source.autoGenerateMipmaps = true;
      base.source.updateMipmaps();
    }
    for (const name of Object.keys(manifest.frames)) {
      const f = manifest.frames[name];
      const tex = new Texture({
        source: base.source,
        frame: new Rectangle(f.frame.x, f.frame.y, f.frame.w, f.frame.h),
        orig: new Rectangle(0, 0, f.sourceSize.w, f.sourceSize.h),
        trim: new Rectangle(f.spriteSourceSize.x, f.spriteSourceSize.y, f.spriteSourceSize.w, f.spriteSourceSize.h),
      });
      this.frameTextures.push(tex);
      this.atlasFrames.set(name, tex);
    }
  }

  private atlasFrame(name: string): Texture {
    return this.atlasFrames.get(name) ?? this.fallbackTex!;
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

    const iso = spec.depthSandwich?.isoSort;
    this.depthPool = new IsoDepthSandwichPool(iso?.poolCapacity ?? 256, iso?.tileWidth ?? 64, iso?.tileHeight ?? 32);
    this.fallbackTex = createRadialLightTexture();
    this.ownedTextures.push(this.fallbackTex);

    const squash = spec.projection?.yCompression || V23_ISO_GROUND_SQUASH;
    const microId = spec.proceduralDebris?.enabled ? spec.proceduralDebris.microAtlasId : undefined;
    for (const atlas of spec.vram?.atlases ?? []) {
      if (atlas.id === microId) continue;
      try { await this.loadAtlas(atlas.id); } catch (error) {
        this.abort.signal.throwIfAborted();
        console.warn(`V23 atlas ${atlas.id} unavailable, using radial stand-ins:`, error);
      }
    }
    if (spec.proceduralDebris?.enabled) {
      this.debrisPool = new ProceduralDebrisPool(spec.proceduralDebris, squash);
      let microTex: Texture;
      try {
        microTex = await this.loadTexture(this.specFile(`${spec.proceduralDebris.microAtlasId}.webp`));
      } catch {
        this.abort.signal.throwIfAborted();
        microTex = createFallbackDebrisTexture(spec.palette);
        this.ownedTextures.push(microTex);
      }
      const w = microTex.width;
      const h = microTex.height;
      this.debrisTileTextures = spec.proceduralDebris.uvTiles.map(uv => {
        const tex = new Texture({
          source: microTex.source,
          frame: new Rectangle(uv.u0 * w, uv.v0 * h, Math.max(1, (uv.u1 - uv.u0) * w), Math.max(1, (uv.v1 - uv.v0) * h)),
          defaultAnchor: { x: 0.5, y: 0.5 },
        });
        this.frameTextures.push(tex);
        return tex;
      });
    }
    this.emberPool = new ProceduralDebrisPool({
      enabled: true, microAtlasId: 'spark', maxParticles: EMBER_CAPACITY, kind: 'ember', layerSlot: 'DEBRIS_OVERLAY',
      gravityPxS2: 520, drag: 1.4, restitution: 0.25, lifetimeMs: { min: 280, max: 900 }, uvTiles: [{ u0: 0, v0: 0, u1: 1, v1: 1 }],
    }, squash);

    this.buildSceneGraph(spec);
    // Spawn the deterministic impact burst once, off the hot path; each cast replays it with typed-array copies.
    this.spawnDebrisBurst();
    this.debrisPool?.captureBurst();
    this.emberPool.captureBurst();
    this.debrisPool?.reset();
    this.emberPool.reset();
  }

  private sprite(parent: Container, name: string, additive: boolean, anchorY = 0.5): Sprite {
    const sp = new Sprite({ texture: this.atlasFrame(name), anchor: { x: 0.5, y: anchorY }, blendMode: additive ? 'add' : 'normal' });
    sp.visible = false;
    parent.addChild(sp);
    return sp;
  }

  private buildSceneGraph(spec: SkillSpecV2) {
    const orbital = spec.choreography?.kind === 'orbital-barrage-shatter' ? spec.choreography : undefined;
    const thermobaric = spec.choreography?.kind === 'thermobaric-dash-slash' ? spec.choreography : undefined;
    this.orbitalChoreo = orbital;
    this.thermobaricChoreo = thermobaric;

    // Ambient dim veil (covers wide camera pullback)
    this.dimVeil = new Graphics().rect(-1500, -1500, 4000, 3600).fill({ color: 0x060a16, alpha: 1 });
    this.dimVeil.alpha = 0;
    this.dimVeil.visible = false;
    this.under.addChild(this.dimVeil);

    // Slot 0: GROUND_DECAL — ground impact decal + emissive fracture glow, seals (unused in thermobaric), shock rings.
    this.craterSprite = this.sprite(this.under, orbital ? 'ground-freeze' : thermobaric ? 'lava-fissure' : 'crater', false);
    this.craterGlowSprite = this.sprite(this.under, orbital ? 'ground-freeze-glow' : thermobaric ? 'lava-fissure-glow' : 'crater-glow', true);

    this.casterSealWrap = new Container({ label: 'v23-caster-seal-wrap' });
    this.casterSealWrap.visible = false;
    this.casterSealSprite = this.sprite(this.casterSealWrap, thermobaric ? 'scorch-trail' : 'ground-seal', true);
    this.casterRingSprite = this.sprite(this.casterSealWrap, thermobaric ? 'pin-barb' : 'shock-ring', true);
    this.casterSealSprite.visible = this.casterRingSprite.visible = true;
    this.under.addChild(this.casterSealWrap);

    this.targetSealWrap = new Container({ label: 'v23-target-seal-wrap' });
    this.targetSealWrap.visible = false;
    this.targetSealSprite = this.sprite(this.targetSealWrap, thermobaric ? 'pin-barb' : 'ground-seal', true);
    this.targetSealSprite.visible = true;
    this.under.addChild(this.targetSealWrap);

    for (let i = 0; i < 2; i++) this.shockRings.push(this.sprite(this.under, thermobaric ? 'pin-barb' : 'shock-ring', true));

    if (thermobaric) {
      const tel = thermobaric.telegraph;
      const ds = thermobaric.dashSlash;
      const fis = thermobaric.fissure;
      this.implosionBuf = new ImplosionParticleBuffer(tel.implosionCount, tel.pinBarbCount);
      this.plasmaRibbonBuf = new PlasmaRibbonBuffer(ds.ribbonSegments, ds.streakCount);
      this.fissureSlabsBuf = new LavaFissureSlabsBuffer(fis.slabCount);

      // GROUND_DECAL: isometric-squashed directional scorch trail & directional lava fissure (NO circular seals)
      this.scorchWrap = new Container({ label: 'v23-scorch-wrap' });
      this.scorchWrap.alpha = 0;
      const scorchTex = this.atlasFrame('scorch-trail');
      this.scorchTexW = Math.max(1, scorchTex.orig.width);
      this.scorchSprite = new Sprite({ texture: scorchTex, anchor: { x: 0.04, y: 0.5 } });
      this.scorchWrap.addChild(this.scorchSprite);
      this.under.addChild(this.scorchWrap);

      this.fissureWrap = new Container({ label: 'v23-fissure-wrap' });
      this.fissureWrap.alpha = 0;
      this.fissureSprite = new Sprite({ texture: this.atlasFrame('lava-fissure'), anchor: 0.5 });
      this.fissureGlowSprite = new Sprite({ texture: this.atlasFrame('lava-fissure-glow'), anchor: 0.5, blendMode: 'add' });
      this.fissureWrap.addChild(this.fissureSprite, this.fissureGlowSprite);
      this.under.addChild(this.fissureWrap);

      // REAR_VFX: back-layer ejected volcanic rock slabs (behind target actor)
      const slabTex = this.atlasFrame('rock-slab');
      for (let i = 0; i < fis.slabCount; i++) {
        const rear = new Sprite({ texture: slabTex, anchor: { x: 0.5, y: 0.94 } });
        rear.alpha = 0;
        this.under.addChild(rear);
        this.fissureRearSlabSprites.push(rear);
      }

      // Unused single-strike placeholders so the shared node table stays fixed-layout
      this.stormCloudSprite = this.sprite(this.under, 'scorch-trail', false);
      this.stormGlowSprite = this.sprite(this.under, 'scorch-trail', true);
      this.aureoleSprite = this.sprite(this.under, 'scorch-trail', true);
      this.columnSprite = this.sprite(this.over, 'flare', true, 1);
      this.skyOrbSprite = this.sprite(this.over, 'thermobaric-burst', true);

      // FRONT_VFX: Phase 1 superheated blade + implosion charcoal/embers + directional pinning barbs
      const bladeTex = this.atlasFrame('superheated-blade');
      this.bladeTelegraphSprite = new Sprite({ texture: bladeTex, anchor: { x: 0.14, y: 0.5 }, blendMode: 'add' });
      this.bladeTelegraphSprite.alpha = 0;
      this.over.addChild(this.bladeTelegraphSprite);

      const emberTex = this.atlasFrame('spark');
      const charcoalTex = this.atlasFrame('charcoal-flake');
      for (let i = 0; i < tel.implosionCount; i++) {
        const em = new Sprite({ texture: emberTex, anchor: 0.5, blendMode: 'add' });
        em.alpha = 0;
        this.over.addChild(em);
        this.implosionEmberSprites.push(em);
        const ch = new Sprite({ texture: charcoalTex, anchor: 0.5 });
        ch.alpha = 0;
        this.over.addChild(ch);
        this.implosionCharcoalSprites.push(ch);
      }

      const barbTex = this.atlasFrame('pin-barb');
      for (let i = 0; i < tel.pinBarbCount; i++) {
        const bp = new Sprite({ texture: barbTex, anchor: 0.5, blendMode: 'add' });
        bp.alpha = 0;
        this.over.addChild(bp);
        this.pinBarbSprites.push(bp);
      }

      // Phase 2 Dash/Slash: continuous plasma mesh ribbon trail (white-yellow core, red-orange edges) + wake streaks + dashing blade
      // MeshSimple applies ribbonTex.textureMatrix to remap local [0..1] UVs into the atlas frame automatically.
      const ribbonTex = this.atlasFrame('plasma-ribbon');
      this.plasmaRibbonBuf.initUvs(0, 0, 1, 1);
      this.plasmaMesh = new MeshSimple({
        texture: ribbonTex,
        vertices: this.plasmaRibbonBuf.vertices,
        uvs: this.plasmaRibbonBuf.uvs,
        indices: this.plasmaRibbonBuf.indices,
      });
      this.plasmaMesh.blendMode = 'add';
      this.plasmaMesh.alpha = 0;
      this.over.addChild(this.plasmaMesh);

      const streakTex = this.atlasFrame('dash-streak');
      this.dashStreakTexW = Math.max(1, streakTex.orig.width);
      this.dashStreakTexH = Math.max(1, streakTex.orig.height);
      for (let i = 0; i < ds.streakCount; i++) {
        const st = new Sprite({ texture: streakTex, anchor: 0.5, blendMode: 'add' });
        st.alpha = 0;
        this.over.addChild(st);
        this.dashStreakSprites.push(st);
      }

      this.bladeDashSprite = new Sprite({ texture: bladeTex, anchor: { x: ds.verticalOverhead ? 0.88 : 0.5, y: 0.5 }, blendMode: 'add' });
      this.bladeDashSprite.alpha = 0;
      this.over.addChild(this.bladeDashSprite);

      // Phase 3 Climax: front-layer ejected volcanic rock slabs + high-luma thermobaric burst, flare, flash, burn residual
      for (let i = 0; i < fis.slabCount; i++) {
        const front = new Sprite({ texture: slabTex, anchor: { x: 0.5, y: 0.94 } });
        front.alpha = 0;
        this.over.addChild(front);
        this.fissureFrontSlabSprites.push(front);
      }

      this.impactOrbSprite = this.sprite(this.over, 'thermobaric-burst', true);
      this.flareSprite = this.sprite(this.over, 'flare', true);
      this.flareSprite.tint = this.paletteCore;
      this.flashVeil = new Graphics().rect(-1500, -1500, 4000, 3600).fill({ color: this.paletteCore, alpha: 1 });
      this.flashVeil.blendMode = 'add';
      this.flashVeil.alpha = 0;
      this.flashVeil.visible = false;
      this.over.addChild(this.flashVeil);
      this.chestOrbSprite = this.sprite(this.over, 'thermobaric-burst', true);
    } else if (orbital) {
      const f = orbital.formation;
      const b = orbital.barrage;
      const sh = orbital.shatter;
      const ribbonCap = f.swordCount * f.ribbonSegments;
      this.orbitalBuf = new OrbitalFormationBuffer(f.swordCount, ribbonCap);
      this.barrageBuf = new BarrageTrajectoryBuffer(b.projectileCount);
      this.shatterBuf = new CrystallineShatterBuffer(sh.spireCount);

      const ribbonTex = this.atlasFrame('ribbon-trail');
      this.ribbonTexW = Math.max(1, ribbonTex.orig.width);
      this.ribbonTexH = Math.max(1, ribbonTex.orig.height);
      for (let i = 0; i < ribbonCap; i++) {
        const sp = new Sprite({ texture: ribbonTex, anchor: 0.5, blendMode: 'add' });
        sp.alpha = 0;
        this.under.addChild(sp);
        this.ribbonSprites.push(sp);
      }

      const swordTex = this.atlasFrame('frost-sword');
      for (let i = 0; i < f.swordCount; i++) {
        const rear = new Sprite({ texture: swordTex, anchor: 0.5 });
        rear.alpha = 0;
        this.under.addChild(rear);
        this.orbitalRearSprites.push(rear);
      }

      // Unused single-strike singletons remain hidden placeholders so the shared node table stays fixed-layout.
      this.stormCloudSprite = this.sprite(this.under, 'ground-seal', false);
      this.stormGlowSprite = this.sprite(this.under, 'ground-seal', true);
      this.aureoleSprite = this.sprite(this.under, 'ground-seal', true);
      this.columnSprite = this.sprite(this.over, 'flare', true, 1);
      this.skyOrbSprite = this.sprite(this.over, 'crystal-burst', true);

      // Slot 2: FRONT_VFX — near-rim orbital swords, criss-cross barrage slashes & blades, crystalline spires, impact burst.
      for (let i = 0; i < f.swordCount; i++) {
        const front = new Sprite({ texture: swordTex, anchor: 0.5 });
        front.alpha = 0;
        this.over.addChild(front);
        this.orbitalFrontSprites.push(front);
      }
      const slashTex = this.atlasFrame('slash-streak');
      this.slashTexW = Math.max(1, slashTex.orig.width);
      this.slashTexH = Math.max(1, slashTex.orig.height);
      for (let i = 0; i < b.projectileCount; i++) {
        const sl = new Sprite({ texture: slashTex, anchor: 0.5, blendMode: 'add' });
        sl.alpha = 0;
        this.over.addChild(sl);
        this.barrageSlashSprites.push(sl);
      }
      for (let i = 0; i < b.projectileCount; i++) {
        const sw = new Sprite({ texture: swordTex, anchor: 0.5 });
        sw.alpha = 0;
        this.over.addChild(sw);
        this.barrageSwordSprites.push(sw);
      }
      const spireTex = this.atlasFrame('ice-spire');
      for (let i = 0; i < sh.spireCount; i++) {
        const sp = new Sprite({ texture: spireTex, anchor: { x: 0.5, y: 0.94 } });
        sp.alpha = 0;
        this.over.addChild(sp);
        this.spireSprites.push(sp);
      }

      this.impactOrbSprite = this.sprite(this.over, 'crystal-burst', true);
      this.flareSprite = this.sprite(this.over, 'flare', true);
      this.flareSprite.tint = this.paletteCore;
      this.flashVeil = new Graphics().rect(-1500, -1500, 4000, 3600).fill({ color: this.paletteCore, alpha: 1 });
      this.flashVeil.blendMode = 'add';
      this.flashVeil.alpha = 0;
      this.flashVeil.visible = false;
      this.over.addChild(this.flashVeil);
      this.chestOrbSprite = this.sprite(this.over, 'crystal-burst', true);
    } else {
      this.groundArcPool = new ArcSpritePool(this.under, GROUND_ARC_CAPACITY, this.atlasFrame('bolt-glow'), this.atlasFrame('bolt-core'), this.paletteMain, this.paletteCore);

      // Slot 1: REAR_VFX — storm vortex overhead and the thunder-drum aureole behind the target.
      this.stormCloudSprite = this.sprite(this.under, 'storm-cloud', false);
      this.stormGlowSprite = this.sprite(this.under, 'storm-glow', true);
      this.aureoleSprite = this.sprite(this.under, 'aureole', true);

      // Slot 2: FRONT_VFX — plasma column, cloud-base orb, branching bolts and thunder spears, impact orb, flare, flash.
      this.columnSprite = this.sprite(this.over, 'plasma-column', true, 1);
      this.skyOrbSprite = this.sprite(this.over, 'plasma-orb', true);
      this.frontArcPool = new ArcSpritePool(this.over, FRONT_ARC_CAPACITY, this.atlasFrame('bolt-glow'), this.atlasFrame('bolt-core'), this.paletteMain, this.paletteCore);
      this.impactOrbSprite = this.sprite(this.over, 'plasma-orb', true);
      this.flareSprite = this.sprite(this.over, 'flare', true);
      this.flareSprite.tint = this.paletteCore;
      this.flashVeil = new Graphics().rect(-1500, -1500, 4000, 3600).fill({ color: this.paletteMain, alpha: 1 });
      this.flashVeil.blendMode = 'add';
      this.flashVeil.alpha = 0;
      this.flashVeil.visible = false;
      this.over.addChild(this.flashVeil);

      // Slot 3: BODY_RESIDUAL — chest plasma glow (residual arcs share the front arc pool).
      this.chestOrbSprite = this.sprite(this.over, 'plasma-orb', true);
    }

    // Slot 4: DEBRIS_OVERLAY — pre-allocated SoA rock sprites + plasma embers (slots fade via alpha, always visible).
    const debrisCount = this.debrisPool?.capacity ?? 0;
    const fallbackTex = this.debrisTileTextures[0] ?? this.fallbackTex!;
    for (let i = 0; i < debrisCount; i++) {
      const sp = new Sprite({ texture: fallbackTex, anchor: 0.5 });
      sp.alpha = 0;
      this.over.addChild(sp);
      this.debrisSprites.push(sp);
    }
    for (let i = 0; i < EMBER_CAPACITY; i++) {
      const sp = this.sprite(this.over, 'spark', true);
      sp.tint = i % 3 ? this.paletteMain : this.paletteCore;
      sp.alpha = 0;
      sp.visible = true; // particle slots fade via alpha (no per-particle structure rebuilds)
      this.emberSprites.push(sp);
    }

    this.nodes = [this.dimVeil, this.craterSprite, this.craterGlowSprite, this.casterSealWrap, this.casterSealSprite, this.casterRingSprite,
      this.targetSealWrap, this.targetSealSprite, this.shockRings[0], this.shockRings[1], this.stormCloudSprite, this.stormGlowSprite,
      this.aureoleSprite, this.columnSprite, this.skyOrbSprite, this.impactOrbSprite, this.flareSprite, this.flashVeil, this.chestOrbSprite];
    this.columnTexH = Math.max(1, this.columnSprite.texture.orig.height);
    this.meshSlices = spec.meshSlices?.[0]?.slices ?? 16;

    // Dynamic Light Emitter sprites (1/4-res additive glow pass)
    const lightCap = Math.max(4, spec.lightEmitters?.length ?? 0);
    this.lightTints = new Int32Array(lightCap).fill(-1);
    for (let i = 0; i < lightCap; i++) {
      const sp = new Sprite({ texture: this.fallbackTex!, anchor: 0.5, blendMode: 'add' });
      sp.visible = false;
      this.over.addChild(sp);
      this.lightSprites.push(sp);
    }
    // Light sprites follow the singleton nodes in the node table (slot S.COUNT + light index).
    this.nodes.push(...this.lightSprites);
    this.fx = new Float32Array(this.nodes.length * NODE_FLOATS);

    // Pre-warm camera director evaluator during load so V8 tiers it up before frame 1 (zero runtime GC)
    if (spec.cameraProfile) {
      const C = this.camClock;
      const dur = Math.max(1, this.timing!.totalDurationMs);
      C[1] = this.timing!.impactMs;
      C[2] = Math.PI / 4;
      for (let i = 0; i < 1600; i++) {
        C[0] = (i * 16.6667) % dur;
        evaluateCameraDirectorFrame(spec.cameraProfile, C, this.cameraState);
      }
      this.cameraState.fill(0);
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

  private loadCue(context: AudioContext, cueId: string) {
    return this.cueBuffer ??= fetch(fxUrl(this.specFile(cueId)), { signal: this.abort.signal }).then(res => {
      if (!res.ok) throw Error(`V23 SFX: HTTP ${res.status} ${cueId}`);
      return res.arrayBuffer();
    }).then(bytes => context.decodeAudioData(bytes)).catch(error => {
      this.cueBuffer = undefined;
      if (!this.abort.signal.aborted) console.warn('V23 SFX unavailable:', error);
      return undefined;
    });
  }

  /** Schedules the impact cue for a cast whose visual clock currently reads cycleMs (negative before it starts). */
  private scheduleCue(cycleMs: number, letRing = false) {
    if (!letRing) {
      this.stopAudio();
    } else if (this.source) {
      this.stopNode(this.tailSource);
      this.tailSource = this.source;
      this.source = undefined;
    }
    const ctx = this.audioCtx, buffer = this.audioData;
    if (!ctx || !buffer || ctx.state !== 'running') return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const at = ctx.currentTime + (this.audioTriggerMs - cycleMs) / (1000 * this.speedScale) - this.outputDelayS;
    if (this.tailSource) {
      const tail = this.tailSource;
      if (at > ctx.currentTime) {
        try { tail.stop(at); } catch {}
        tail.onended = () => {
          tail.disconnect();
          if (this.tailSource === tail) this.tailSource = undefined;
        };
      } else {
        this.stopNode(tail);
        this.tailSource = undefined;
      }
    }
    try {
      if (at >= ctx.currentTime) source.start(at);
      else if (ctx.currentTime - at < buffer.duration) source.start(ctx.currentTime, ctx.currentTime - at);
      else { source.disconnect(); return; }
    } catch (error) { source.disconnect(); console.warn('V23 SFX start failed:', error); return; }
    this.source = source;
  }

  private stopNode(node?: AudioBufferSourceNode) {
    if (!node) return;
    node.onended = null;
    try { node.stop(); } catch {}
    node.disconnect();
  }

  private stopAudio() {
    this.stopNode(this.tailSource);
    this.tailSource = undefined;
    this.stopNode(this.source);
    this.source = undefined;
  }

  async init(heading: number) {
    this.heading = heading;
    await (this.boot ??= this.load());
  }

  async start(heading: number, context?: AudioContext) {
    this.stop();
    const token = this.epoch;
    await this.init(heading);
    if (this.disposed || token !== this.epoch || !this.spec || !this.timing) return;
    const cueId = this.spec.lifecycle?.impact?.audio?.cueId;
    const trigger = computeAudioTriggerMs(this.spec, this.timing.impactMs);
    this.audioCtx = undefined;
    this.audioData = undefined;
    if (context && cueId && trigger !== undefined) {
      let timer: number | undefined;
      try {
        this.audioData = await Promise.race([this.loadCue(context, cueId), new Promise<undefined>(resolve => { timer = window.setTimeout(resolve, AUDIO_DEADLINE_MS); })]);
      } finally { window.clearTimeout(timer); }
      if (this.disposed || token !== this.epoch) return;
      if (this.audioData && context.state === 'running') {
        this.audioCtx = context;
        this.audioTriggerMs = trigger;
        this.outputDelayS = context.outputLatency || context.baseLatency || 0;
      }
    }
    this.heading = heading;
    this.updateSockets();
    this.depthPool?.reset();
    this.debrisPool?.reset();
    this.emberPool?.reset();
    this.debrisSpawned = false;
    this.startAt = performance.now();
    if (this.audioCtx) {
      // Delay the visual clock by the scheduling lead + output latency so the cue is heard on the impact frame.
      const leadMs = (AUDIO_LEAD_S + this.outputDelayS) * 1000;
      this.startAt += leadMs;
      this.scheduleCue(-leadMs);
    }
    this.lastTickMs = 0;
    this.elapsedMs = 0;
    this.playing = true;
    this.under.visible = true;
    this.over.visible = true;
    this.fs[FS.Ms] = 0;
    this.fs[FS.Dt] = 0;
    this.renderFrame();
    this.applyLayerMask();
  }

  stop() {
    this.epoch++;
    this.stopAudio();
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
    this.emberPool?.reset();
    this.depthPool?.reset();
  }

  tick(now: number): number {
    if (!this.playing || !this.spec || !this.timing) return -1;
    let rawElapsed = (now - this.startAt) * this.speedScale;
    if (rawElapsed < 0) return 0; // audio scheduling lead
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
          this.emberPool?.reset();
          if (this.audioCtx) this.scheduleCue(rawElapsed, true);
        } else {
          const dt = Math.max(0, rawElapsed - this.lastTickMs);
          this.lastTickMs = rawElapsed;
          this.elapsedMs = total;
          this.fs[FS.Ms] = total;
          this.fs[FS.Dt] = dt;
          this.renderFrame();
          return total | 0;
        }
      } else {
        this.playing = false;
        this.elapsedMs = total;
        this.fs[FS.Ms] = total;
        this.fs[FS.Dt] = 0;
        this.renderFrame();
        this.under.visible = false;
        this.over.visible = false;
        return -1;
      }
    }
    const dt = Math.max(0, rawElapsed - this.lastTickMs);
    this.lastTickMs = rawElapsed;
    this.elapsedMs = rawElapsed;
    this.fs[FS.Ms] = rawElapsed;
    this.fs[FS.Dt] = dt;
    this.renderFrame();
    this.applyLayerMask();
    return rawElapsed | 0; // whole ms: a fractional return value would be boxed every frame
  }

  pause(): void {
    this.stopAudio();
    this.playing = false;
  }

  resume(): void {
    if (!this.spec || !this.timing) return;
    if (this.elapsedMs >= this.timing.totalDurationMs) {
      this.elapsedMs = 0;
      this.debrisSpawned = false;
      this.debrisPool?.reset();
      this.emberPool?.reset();
    }
    this.startAt = performance.now() - this.elapsedMs / this.speedScale;
    this.lastTickMs = this.elapsedMs;
    this.playing = true;
    this.under.visible = true;
    this.over.visible = true;
    if (this.audioCtx) {
      this.scheduleCue(this.elapsedMs);
    }
  }

  setSpeed(speed: number): void {
    const next = speed > 0 && Number.isFinite(speed) ? speed : 1;
    if (next === this.speedScale) return;
    if (this.playing && this.startAt >= 0) {
      const now = performance.now();
      this.startAt = now - this.elapsedMs / next;
    }
    this.speedScale = next;
    if (this.playing && this.source) {
      this.scheduleCue(this.elapsedMs);
    }
  }

  setLayerMask(mask: number): void {
    const prev = this.currentLayerMask;
    const next = normalizeV23LayerMask(mask);
    this.currentLayerMask = next;
    const restored = next & ~prev;
    if (restored !== 0) {
      if ((restored & V23_LAYER_SLOT_BIT.GROUND_DECAL) !== 0) {
        if (this.scorchWrap) this.scorchWrap.visible = true;
        if (this.fissureWrap) this.fissureWrap.visible = true;
      }
      if ((restored & V23_LAYER_SLOT_BIT.REAR_VFX) !== 0) {
        for (let i = 0; i < this.orbitalRearSprites.length; i++) this.orbitalRearSprites[i].visible = true;
        for (let i = 0; i < this.fissureRearSlabSprites.length; i++) this.fissureRearSlabSprites[i].visible = true;
      }
      if ((restored & V23_LAYER_SLOT_BIT.FRONT_VFX) !== 0) {
        if (this.bladeTelegraphSprite) this.bladeTelegraphSprite.visible = true;
        if (this.bladeDashSprite) this.bladeDashSprite.visible = true;
        if (this.plasmaMesh) this.plasmaMesh.visible = true;
        for (let i = 0; i < this.orbitalFrontSprites.length; i++) this.orbitalFrontSprites[i].visible = true;
        for (let i = 0; i < this.barrageSlashSprites.length; i++) this.barrageSlashSprites[i].visible = true;
        for (let i = 0; i < this.barrageSwordSprites.length; i++) this.barrageSwordSprites[i].visible = true;
        for (let i = 0; i < this.ribbonSprites.length; i++) this.ribbonSprites[i].visible = true;
        for (let i = 0; i < this.dashStreakSprites.length; i++) this.dashStreakSprites[i].visible = true;
        for (let i = 0; i < this.pinBarbSprites.length; i++) this.pinBarbSprites[i].visible = true;
      }
      if ((restored & V23_LAYER_SLOT_BIT.DEBRIS_OVERLAY) !== 0) {
        for (let i = 0; i < this.debrisSprites.length; i++) this.debrisSprites[i].visible = true;
        for (let i = 0; i < this.emberSprites.length; i++) this.emberSprites[i].visible = true;
        for (let i = 0; i < this.spireSprites.length; i++) this.spireSprites[i].visible = true;
        for (let i = 0; i < this.fissureFrontSlabSprites.length; i++) this.fissureFrontSlabSprites[i].visible = true;
        for (let i = 0; i < this.implosionEmberSprites.length; i++) this.implosionEmberSprites[i].visible = true;
        for (let i = 0; i < this.implosionCharcoalSprites.length; i++) this.implosionCharcoalSprites[i].visible = true;
      }
    }
    if (this.spec && this.timing) {
      this.fs[FS.Dt] = 0;
      this.renderFrame();
    }
    this.applyLayerMask();
  }

  private applyLayerMask(): void {
    const m = this.currentLayerMask;
    if (m === V23_LAYER_MASK_ALL) return;
    if ((m & V23_LAYER_SLOT_BIT.GROUND_DECAL) === 0) {
      if (this.craterSprite) this.craterSprite.visible = false;
      if (this.craterGlowSprite) this.craterGlowSprite.visible = false;
      if (this.casterSealWrap) this.casterSealWrap.visible = false;
      if (this.targetSealWrap) this.targetSealWrap.visible = false;
      if (this.scorchWrap) this.scorchWrap.visible = false;
      if (this.fissureWrap) this.fissureWrap.visible = false;
      for (let i = 0; i < this.shockRings.length; i++) this.shockRings[i].visible = false;
    }
    if ((m & V23_LAYER_SLOT_BIT.REAR_VFX) === 0) {
      if (this.stormCloudSprite) this.stormCloudSprite.visible = false;
      if (this.stormGlowSprite) this.stormGlowSprite.visible = false;
      if (this.aureoleSprite) this.aureoleSprite.visible = false;
      for (let i = 0; i < this.orbitalRearSprites.length; i++) this.orbitalRearSprites[i].visible = false;
      for (let i = 0; i < this.fissureRearSlabSprites.length; i++) this.fissureRearSlabSprites[i].visible = false;
    }
    if ((m & V23_LAYER_SLOT_BIT.FRONT_VFX) === 0) {
      if (this.columnSprite) this.columnSprite.visible = false;
      if (this.skyOrbSprite) this.skyOrbSprite.visible = false;
      if (this.impactOrbSprite) this.impactOrbSprite.visible = false;
      if (this.flareSprite) this.flareSprite.visible = false;
      if (this.bladeTelegraphSprite) this.bladeTelegraphSprite.visible = false;
      if (this.bladeDashSprite) this.bladeDashSprite.visible = false;
      if (this.plasmaMesh) this.plasmaMesh.visible = false;
      for (let i = 0; i < this.orbitalFrontSprites.length; i++) this.orbitalFrontSprites[i].visible = false;
      for (let i = 0; i < this.barrageSlashSprites.length; i++) this.barrageSlashSprites[i].visible = false;
      for (let i = 0; i < this.barrageSwordSprites.length; i++) this.barrageSwordSprites[i].visible = false;
      for (let i = 0; i < this.ribbonSprites.length; i++) this.ribbonSprites[i].visible = false;
      for (let i = 0; i < this.dashStreakSprites.length; i++) this.dashStreakSprites[i].visible = false;
      for (let i = 0; i < this.pinBarbSprites.length; i++) this.pinBarbSprites[i].visible = false;
    }
    if ((m & V23_LAYER_SLOT_BIT.BODY_RESIDUAL) === 0) {
      if (this.chestOrbSprite) this.chestOrbSprite.visible = false;
    }
    if ((m & V23_LAYER_SLOT_BIT.DEBRIS_OVERLAY) === 0) {
      for (let i = 0; i < this.debrisSprites.length; i++) this.debrisSprites[i].visible = false;
      for (let i = 0; i < this.emberSprites.length; i++) this.emberSprites[i].visible = false;
      for (let i = 0; i < this.spireSprites.length; i++) this.spireSprites[i].visible = false;
      for (let i = 0; i < this.fissureFrontSlabSprites.length; i++) this.fissureFrontSlabSprites[i].visible = false;
      for (let i = 0; i < this.implosionEmberSprites.length; i++) this.implosionEmberSprites[i].visible = false;
      for (let i = 0; i < this.implosionCharcoalSprites.length; i++) this.implosionCharcoalSprites[i].visible = false;
    }
  }

  /** Deterministically scrubs and renders the V23 preview at normalized time `t` in [0, 1]. */
  renderAt(normalizedT: number): number {
    if (!this.spec || !this.timing) return 0;
    const clamped = normalizedT < 0 ? 0 : normalizedT > 1 ? 1 : normalizedT;
    const ms = clamped * this.timing.totalDurationMs;
    this.stopAudio();
    this.playing = false;
    this.under.visible = true;
    this.over.visible = true;
    this.debrisSpawned = false;
    this.debrisPool?.reset();
    this.emberPool?.reset();
    if (ms >= this.timing.impactMs) {
      this.debrisSpawned = true;
      this.debrisPool?.restoreBurst();
      this.emberPool?.restoreBurst();
      const activeMs = ms - (this.timing.impactMs + this.timing.hitStopMs);
      if (activeMs > 0) {
        const stepMs = 1000 / 60;
        let rem = activeMs;
        while (rem > 0) {
          const dt = rem > stepMs ? stepMs : rem;
          if (this.debrisPool) {
            this.debrisPool.clock[0] = dt;
            this.debrisPool.stepClock();
          }
          if (this.emberPool) {
            this.emberPool.clock[0] = dt;
            this.emberPool.stepClock();
          }
          rem -= dt;
        }
      }
    }
    this.elapsedMs = ms;
    this.lastTickMs = ms;
    this.fs[FS.Ms] = ms;
    this.fs[FS.Dt] = 0;
    this.renderFrame();
    this.applyLayerMask();
    return ms | 0;
  }

  getContactsManifest(): ContactsManifest {
    if (this.cachedContacts) return this.cachedContacts;
    const duration = this.timing?.totalDurationMs ?? 1500;
    const hits: number[] = [];
    if (this.timing) {
      if (this.timing.descentStartMs > 0) hits.push(this.timing.descentStartMs);
      if (this.timing.impactMs > 0) hits.push(this.timing.impactMs);
    }
    this.cachedContacts = deriveContactsManifest({
      effectId: this.id,
      durationMs: duration,
      fps: 60,
      hitTimesMs: hits,
      hitStopMs: this.timing?.hitStopMs,
    });
    return this.cachedContacts;
  }

  private spawnDebrisBurst() {
    if (this.debrisPool && this.spec?.proceduralDebris?.enabled) {
      const dSpec = this.spec.proceduralDebris;
      const count = Math.min(this.debrisPool.capacity, dSpec.maxParticles);
      const minLife = dSpec.lifetimeMs.min;
      const maxLife = dSpec.lifetimeMs.max;
      for (let i = 0; i < count; i++) {
        const a = deterministicRand(i * 3.1 + 1) * TAU;
        const r0 = 14 + deterministicRand(i * 2.3 + 0.5) * 26;
        const speed = 110 + deterministicRand(i * 5.7 + 2) * 260;
        const vz = 200 + deterministicRand(i * 7.3 + 3) * 380;
        const rot = deterministicRand(i * 11.1 + 4) * TAU;
        const angVel = (deterministicRand(i * 13.7 + 5) - 0.5) * 14;
        const scale = 0.22 + deterministicRand(i * 17.3 + 6) * 0.3;
        const life = minLife + deterministicRand(i * 19.9 + 7) * (maxLife - minLife);
        this.debrisPool.spawn(Math.cos(a) * r0, Math.sin(a) * r0, 6 + deterministicRand(i * 23.1) * 18, Math.cos(a) * speed, Math.sin(a) * speed, vz, rot, angVel, scale, life, i);
      }
    }
    if (this.emberPool) {
      for (let i = 0; i < EMBER_CAPACITY; i++) {
        const a = deterministicRand(i * 4.7 + 9) * TAU;
        const speed = 140 + deterministicRand(i * 6.1 + 3) * 320;
        const chest = i % 4 === 0;
        this.emberPool.spawn(Math.cos(a) * 10, Math.sin(a) * 10, chest ? 58 : 4, Math.cos(a) * speed, Math.sin(a) * speed, 240 + deterministicRand(i * 8.3 + 1) * 420,
          0, 0, 0.16 + deterministicRand(i * 9.7 + 2) * 0.3, 280 + deterministicRand(i * 3.9 + 5) * 620, 0);
      }
    }
  }

  /**
   * Per-frame entry: inputs come from {@link fs} (written by tick), so no call in the frame passes a boxed double. The render
   * passes write easing (clamp, cubic, back) and arcHash math out inline: a helper call left out of line boxes its argument
   * and its result.
   */
  private renderFrame() {
    this.frameSetup();
    if (this.thermobaricChoreo) {
      this.renderThermobaricTelegraph();
      this.renderThermobaricDashSlash();
      this.renderThermobaricFissure();
    } else if (this.orbitalChoreo) {
      this.renderOrbitalGround();
      this.renderOrbitalFormation();
      this.renderBarrage();
      this.renderCrystallineShatter();
    } else {
      this.renderSingleStrike();
    }
    this.renderDebris();
    this.renderEmbers();
    this.renderLights();
    this.applyNodes();
  }

  private renderSingleStrike() {
    this.renderGround();
    this.renderGroundArcs();
    this.groundArcPool?.draw(this.groundArcs, 3.2);
    this.renderStorm();
    this.renderAureole();
    this.renderStrike();
    this.renderStrikeArcs();
    this.renderResidual();
    this.frontArcPool?.draw(this.frontArcs, 4);
  }

  private hide(i: number) {
    this.fx[i * NODE_FLOATS + 5] = 0;
  }

  private frameSetup() {
    const spec = this.spec!;
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const ms = F[FS.Ms];
    this.updateSockets();

    // Camera & Screen Director (FOV zoom, hit-stop, shake, ambient dim)
    const C = this.camClock;
    C[0] = ms;
    C[1] = t.impactMs;
    C[2] = (this.heading * Math.PI) / 180;
    evaluateCameraDirectorFrame(spec.cameraProfile, C, this.cameraState);
    const cam = this.cameraState;
    this.zoomBox = QS[((cam[CameraDirectorField.ZoomPct] * (QS_RES / 100) + 0.5) | 0) & QS_MASK];
    this.shakePx[0] = Math.floor(cam[CameraDirectorField.ShakeOffsetX] + 0.5);
    this.shakePx[1] = Math.floor(cam[CameraDirectorField.ShakeOffsetY] + 0.5);
    const frozen = cam[CameraDirectorField.HitStopActive] === 1;
    // Hold the visual clock at impactMs during hit-stop so bolts, shockwaves, halos and lights freeze together.
    const vMs = frozen ? t.impactMs : ms;
    F[FS.Frozen] = frozen ? 1 : 0;
    F[FS.VMs] = vMs;
    F[FS.Squash] = spec.projection?.yCompression || V23_ISO_GROUND_SQUASH;
    let o = S.DimVeil * NODE_FLOATS;
    T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = 0;
    T[o + 5] = Math.max(0, Math.min(0.75, 1 - this.cameraState[CameraDirectorField.AmbientDimFactor]));

    const sp = this.socketPositions;
    F[FS.CasterX] = sp[SocketIndex.socket_caster_root * 3];
    F[FS.CasterY] = sp[SocketIndex.socket_caster_root * 3 + 1];
    F[FS.TargetX] = sp[SocketIndex.socket_target_impact * 3];
    F[FS.TargetY] = sp[SocketIndex.socket_target_impact * 3 + 1];
    const groundX = sp[SocketIndex.socket_ground_zero * 3];
    const groundY = sp[SocketIndex.socket_ground_zero * 3 + 1];
    F[FS.GroundX] = groundX;
    F[FS.GroundY] = groundY;

    // IsoDepthSandwichPool sort keys, one per slot anchor (zero-GC)
    const pool = this.depthPool;
    if (pool) {
      pool.reset();
      for (let i = 0; i < DEPTH_SOCKET.length; i++) {
        const k = DEPTH_SOCKET[i] * 3;
        pool.acquireAt(sp, k, DEPTH_Z[i], DEPTH_RANK[i]);
      }
      pool.sort();
    }

    const post = vMs - t.impactMs; // held at 0 through hit-stop
    const release = t.impactMs + t.hitStopMs;
    const postRel = vMs < release ? 0 : vMs - release;
    F[FS.Post] = post;
    F[FS.PostRel] = postRel;
    F[FS.Release] = release;
    F[FS.ImpactEnd] = release + t.impactDurationMs;
    const fadeLeft = 1 - postRel / Math.max(1, t.impactDurationMs);
    F[FS.ImpactFade] = post < 0 ? 1 : fadeLeft < 0 ? 0 : fadeLeft > 1 ? 1 : fadeLeft;
    F[FS.SkyX] = groundX;
    F[FS.SkyY] = groundY - SKY_HEIGHT_PX;
    F[FS.Step33] = Math.floor(vMs / 33);
    F[FS.Step50] = Math.floor(vMs / 50);
    const endLeft = (t.totalDurationMs - vMs) / 400;
    F[FS.EndFade] = endLeft < 0 ? 0 : endLeft > 1 ? 1 : endLeft;
    let du = (vMs - t.descentStartMs) / Math.max(1, t.descentDurationMs);
    du = du < 0 ? 0 : du > 1 ? 1 : du;
    F[FS.DescentU] = vMs >= t.impactMs ? 1 : du * du * du;
    let gk = 1 - vMs / Math.max(1, t.descentStartMs);
    gk = gk < 0 ? 0 : gk > 1 ? 1 : gk;
    F[FS.Gather] = 1 - gk * gk * gk;
    this.groundArcs.reset();
    this.frontArcs.reset();
    o = 0;
  }

  // --- Schema-driven orbital-barrage-shatter passes (zero-GC) ------------------------------------------------------

  private renderOrbitalGround() {
    const t = this.timing!;
    const sh = this.orbitalChoreo!.shatter;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel], squash = F[FS.Squash];
    const gx = F[FS.GroundX], gy = F[FS.GroundY], impactEnd = F[FS.ImpactEnd], impactFade = F[FS.ImpactFade];
    let o: number;

    // Hide unused single-strike singletons
    this.hide(S.StormCloud); this.hide(S.StormGlow); this.hide(S.Aureole); this.hide(S.Column); this.hide(S.SkyOrb);

    // Phase 3: Crystalline ground freeze & glowing fracture veins
    if (post >= 0 && vMs < t.totalDurationMs) {
      let gb = post / 110 + postRel / 110;
      gb = (gb < 0 ? 0 : gb > 1 ? 1 : gb) - 1;
      const grow = 1 + 2.70158 * gb * gb * gb + 1.70158 * gb * gb;
      const remain = 1 - post / Math.max(1, t.totalDurationMs - t.impactMs);
      const fade = remain < 0.28 ? remain / 0.28 : 1;
      const s = (0.48 + grow * 0.44) * sh.fractureScale;
      o = S.Crater * NODE_FLOATS;
      T[o] = gx; T[o + 1] = gy + 4; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0; T[o + 5] = 0.96 * fade;
      const glint = 0.58 + 0.42 * Math.exp(-postRel / 240);
      o = S.CraterGlow * NODE_FLOATS;
      T[o] = gx; T[o + 1] = gy + 4; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0;
      T[o + 5] = glint * fade * (0.9 + 0.1 * Math.sin(vMs * 0.025));
    } else {
      this.hide(S.Crater);
      this.hide(S.CraterGlow);
    }

    // Caster frost array seal active during Phase 1 & Phase 2
    if (vMs >= 0 && vMs <= impactEnd) {
      let ek = 1 - vMs / 240;
      ek = ek < 0 ? 0 : ek > 1 ? 1 : ek;
      const enter = 1 - ek * ek * ek;
      const s = 0.22 + enter * 0.34;
      const a = enter * (post > 0 ? impactFade : 0.9);
      o = S.CasterWrap * NODE_FLOATS;
      T[o] = F[FS.CasterX]; T[o + 1] = F[FS.CasterY]; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0; T[o + 5] = a > 0.005 ? 1 : 0;
      o = S.CasterSeal * NODE_FLOATS;
      T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = vMs * 0.0022; T[o + 5] = a;
      const ring = 0.68 + 0.05 * Math.sin(vMs * 0.018);
      o = S.CasterRing * NODE_FLOATS;
      T[o] = 0; T[o + 1] = 0; T[o + 2] = ring; T[o + 3] = ring; T[o + 4] = -vMs * 0.0036; T[o + 5] = a * 0.78;
    } else {
      this.hide(S.CasterWrap);
    }

    // Target isometric elliptical frost array seal spins through Phase 1 + Phase 2 and bursts at Phase 3
    if (vMs >= 0 && vMs <= impactEnd + 240) {
      let ek = 1 - vMs / 260;
      ek = ek < 0 ? 0 : ek > 1 ? 1 : ek;
      const enter = 1 - ek * ek * ek;
      let s = 0.42 + enter * 0.46;
      let a = 0.3 + enter * 0.68;
      if (post >= 0) {
        let bk = 1 - postRel / 160;
        bk = bk < 0 ? 0 : bk > 1 ? 1 : bk;
        s *= 1 + 0.36 * (1 - bk * bk * bk);
        let u = postRel / (t.impactDurationMs + 240);
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        a = (1 - u) * (1 - u);
      }
      o = S.TargetWrap * NODE_FLOATS;
      T[o] = gx; T[o + 1] = gy; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0; T[o + 5] = a > 0.005 ? 1 : 0;
      o = S.TargetSeal * NODE_FLOATS;
      T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = -vMs * 0.0028; T[o + 5] = a;
    } else {
      this.hide(S.TargetWrap);
    }

    // Twin faceted frost shockwave rings expanding on Phase 3 shatter
    for (let k = 0; k < 2; k++) {
      const delay = k * 95;
      const u = (postRel - delay) / (440 + k * 140);
      o = (S.Ring0 + k) * NODE_FLOATS;
      if (post >= 0 && u >= 0 && u <= 1) {
        const rk = 1 - u;
        const s = 0.42 + (1 - rk * rk * rk) * (3.1 - k * 0.75);
        T[o] = gx; T[o + 1] = gy; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = (k ? -1 : 1) * u * 0.5;
        T[o + 5] = Math.pow(1 - u, 1.4) * (k ? 0.85 : 1);
      } else {
        T[o + 5] = 0;
      }
    }
  }

  // Phase 1: Isometric elliptical sword formation + ground-sweeping orbital ribbon trails
  private renderOrbitalFormation() {
    const f = this.orbitalChoreo!.formation;
    const buf = this.orbitalBuf!;
    const F = this.fs;
    const t = this.timing!;
    const P = buf.params;
    P[0] = F[FS.GroundX];
    P[1] = F[FS.GroundY];
    P[2] = F[FS.Squash];
    P[3] = F[FS.VMs];
    P[4] = t.descentStartMs + 90; // brief overlap into Phase 2 handoff
    P[5] = f.radiusX;
    P[6] = f.radiusY;
    P[7] = f.altitudePx;
    P[8] = f.orbitSpeedRadS;
    P[9] = 0.92;
    buf.evaluate(f.swordCount, f.ribbonSegments);

    const rd = buf.ribbonData;
    const rSprites = this.ribbonSprites;
    const rCount = Math.min(buf.ribbonCount, rSprites.length);
    const rw = this.ribbonTexW, rh = this.ribbonTexH;
    for (let i = 0; i < rCount; i++) {
      const sp = rSprites[i];
      const b = i * V23_RIBBON_SEGMENT_FLOATS;
      const x0 = rd[b], y0 = rd[b + 1], x1 = rd[b + 2], y1 = rd[b + 3], w = rd[b + 4], a = rd[b + 5];
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy) + 6;
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, rot = Math.atan2(dy, dx);
      sp.position.set(QP[(((mx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((my - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((rot * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((len / rw * QS_RES + 0.5) | 0) & QS_MASK], QS[((w / rh * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = rCount; i < this.ribbonShown; i++) rSprites[i].alpha = 0;
    this.ribbonShown = rCount;

    const sd = buf.swordData;
    const rear = this.orbitalRearSprites;
    const front = this.orbitalFrontSprites;
    const sCount = Math.min(buf.swordCount, rear.length);
    for (let i = 0; i < sCount; i++) {
      const rs = rear[i], fs = front[i];
      const b = i * V23_ORBITAL_SWORD_FLOATS;
      const wy = sd[b + 1], sx = sd[b + 3], sy = sd[b + 4], rot = sd[b + 5], sc = sd[b + 6], a = sd[b + 7];
      const px = QP[(((sx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const py = QP[(((sy - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const rr = QR[((rot * QR_RES + 0.5) | 0) & QR_MASK];
      const ss = QS[((sc * QS_RES + 0.5) | 0) & QS_MASK];
      const al = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
      if (wy < 0) {
        rs.position.set(px, py); rs.rotation = rr; rs.scale.set(ss); rs.alpha = al;
        fs.alpha = 0;
      } else {
        fs.position.set(px, py); fs.rotation = rr; fs.scale.set(ss); fs.alpha = al;
        rs.alpha = 0;
      }
    }
    for (let i = sCount; i < this.orbitalShown; i++) {
      rear[i].alpha = 0;
      front[i].alpha = 0;
    }
    this.orbitalShown = sCount;
  }

  // Phase 2: High-speed criss-cross projectile barrage lattice
  private renderBarrage() {
    const b = this.orbitalChoreo!.barrage;
    const buf = this.barrageBuf!;
    const F = this.fs;
    const t = this.timing!;
    const P = buf.params;
    P[0] = F[FS.TargetX];
    P[1] = F[FS.TargetY];
    P[2] = F[FS.Squash];
    P[3] = F[FS.VMs] - t.descentStartMs;
    P[4] = t.descentDurationMs;
    P[5] = b.spanPx;
    P[6] = b.staggerMs;
    P[7] = b.flightMs;
    buf.evaluate(b.projectileCount);

    const rd = buf.slashData;
    const slSprites = this.barrageSlashSprites;
    const slCount = Math.min(buf.slashCount, slSprites.length);
    const sw = this.slashTexW, sh = this.slashTexH;
    for (let i = 0; i < slCount; i++) {
      const sp = slSprites[i];
      const o = i * V23_RIBBON_SEGMENT_FLOATS;
      const x0 = rd[o], y0 = rd[o + 1], x1 = rd[o + 2], y1 = rd[o + 3], w = rd[o + 4], a = rd[o + 5];
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy) + 12;
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, rot = Math.atan2(dy, dx);
      sp.position.set(QP[(((mx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((my - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((rot * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((len / sw * QS_RES + 0.5) | 0) & QS_MASK], QS[((w / sh * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = slCount; i < this.barrageSlashShown; i++) slSprites[i].alpha = 0;
    this.barrageSlashShown = slCount;

    const sd = buf.swordData;
    const swSprites = this.barrageSwordSprites;
    const swCount = Math.min(buf.swordCount, swSprites.length);
    for (let i = 0; i < swCount; i++) {
      const sp = swSprites[i];
      const o = i * V23_BARRAGE_SWORD_FLOATS;
      sp.position.set(QP[(((sd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((sd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((sd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((sd[o + 3] * QS_RES + 0.5) | 0) & QS_MASK], QS[((sd[o + 4] * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((sd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = swCount; i < this.barrageSwordShown; i++) swSprites[i].alpha = 0;
    this.barrageSwordShown = swCount;
  }

  // Phase 3: Crystalline impact shatter — erupting hexagonal ice spires, high-luma crystal burst, flare, flash, residual frost aura
  private renderCrystallineShatter() {
    const sh = this.orbitalChoreo!.shatter;
    const buf = this.shatterBuf!;
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel];
    const gx = F[FS.GroundX], gy = F[FS.GroundY], tx = F[FS.TargetX], ty = F[FS.TargetY];

    const P = buf.params;
    P[0] = gx;
    P[1] = gy;
    P[2] = F[FS.Squash];
    P[3] = post;
    P[4] = postRel;
    P[5] = t.impactDurationMs + 280;
    P[6] = sh.spireRadiusPx;
    buf.evaluate(sh.spireCount);

    const sd = buf.spireData;
    const sprites = this.spireSprites;
    const spCount = Math.min(buf.spireCount, sprites.length);
    for (let i = 0; i < spCount; i++) {
      const sp = sprites[i];
      const o = i * V23_SHATTER_SPIRE_FLOATS;
      sp.position.set(QP[(((sd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((sd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((sd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((sd[o + 3] * QS_RES + 0.5) | 0) & QS_MASK], QS[((sd[o + 4] * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((sd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = spCount; i < this.spireShown; i++) sprites[i].alpha = 0;
    this.spireShown = spCount;

    if (post < 0) {
      this.hide(S.ImpactOrb); this.hide(S.Flare); this.hide(S.FlashVeil); this.hide(S.ChestOrb);
      return;
    }

    // High-contrast crystalline climax burst (peak luma > 100, highlight area > 18%) while keeping spires readable
    const ur = postRel / 290;
    const u = ur > 1 ? 1 : ur;
    const io = 1.85 * (1 - 0.35 * u);
    let o = S.ImpactOrb * NODE_FLOATS;
    T[o] = gx; T[o + 1] = gy - 26; T[o + 2] = io; T[o + 3] = io; T[o + 4] = postRel * 0.0012; T[o + 5] = (1 - u) * (1 - u) * 0.88;

    const fr = postRel / 240;
    const fu = fr > 1 ? 1 : fr;
    o = S.Flare * NODE_FLOATS;
    T[o] = gx; T[o + 1] = gy - 32; T[o + 2] = 2.75 * (1 - 0.25 * fu); T[o + 3] = 1.25; T[o + 4] = 0; T[o + 5] = Math.pow(1 - fu, 1.4) * 0.92;

    o = S.FlashVeil * NODE_FLOATS;
    T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = 0;
    const vr = postRel / 150;
    T[o + 5] = vr > 1 ? 0 : 0.14 * (1 - vr);

    // BODY_RESIDUAL: crystalline frost prism aura clinging to target chest
    const resElapsed = vMs - t.residualStartMs;
    const flashRaw = postRel / 280;
    const flashU = flashRaw > 1 ? 1 : flashRaw;
    let chestA = (1 - flashU) * (1 - flashU) * 0.96;
    if (resElapsed >= 0 && resElapsed < t.residualDurationMs) {
      const resFade = 1 - resElapsed / Math.max(1, t.residualDurationMs);
      chestA = Math.max(chestA, 0.58 * resFade * (0.85 + 0.15 * Math.sin(vMs * 0.02)));
    }
    const cs = postRel < 280 ? 1.35 + (1 - flashU) * 1.1 : 0.72;
    o = S.ChestOrb * NODE_FLOATS;
    T[o] = tx; T[o + 1] = ty; T[o + 2] = cs; T[o + 3] = cs; T[o + 4] = -vMs * 0.0014; T[o + 5] = chestA;
  }

  // --- Schema-driven thermobaric-dash-slash passes (zero-GC, NO circular foot seals) -------------------------------

  // Phase 1 Telegraph: overhead blade raise with high-energy thermal ignition, compressed air/heat distortion,
  // embers & charcoal imploding into the raised blade, and directional target pinning barbs (NO floor-crawl telegraph).
  private renderThermobaricTelegraph() {
    const tel = this.thermobaricChoreo!.telegraph;
    const buf = this.implosionBuf!;
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], squash = F[FS.Squash];
    const cx = F[FS.CasterX], cy = F[FS.CasterY];
    const gx = F[FS.GroundX], gy = F[FS.GroundY];
    const tx = F[FS.TargetX], ty = F[FS.TargetY];
    const handX = this.socketPositions[SocketIndex.socket_cast_hand * 3];
    const handY = this.socketPositions[SocketIndex.socket_cast_hand * 3 + 1];
    const overheadRaise = tel.overheadRaisePx ?? 0;

    // Explicitly hide all circular foot decals and unused single-strike singletons
    this.hide(S.Crater); this.hide(S.CraterGlow);
    this.hide(S.CasterWrap); this.hide(S.TargetWrap);
    this.hide(S.Ring0); this.hide(S.Ring1);
    this.hide(S.StormCloud); this.hide(S.StormGlow);
    this.hide(S.Aureole); this.hide(S.Column);

    // Disable passive ground scorch crawl when overhead slash is active (scorchLengthScale <= 0)
    const scorchWrap = this.scorchWrap!;
    const scorchSp = this.scorchSprite!;
    const scorchEnd = t.impactMs + t.hitStopMs + 220;
    if (tel.scorchLengthScale > 0 && vMs >= 0 && vMs <= scorchEnd) {
      const worldDx = gx - cx;
      const worldDy = (gy - cy) / squash;
      const worldLen = Math.sqrt(worldDx * worldDx + worldDy * worldDy) || 1;
      const worldHeading = Math.atan2(worldDy, worldDx);
      const growRaw = vMs / Math.max(1, t.descentStartMs * 0.85);
      const growC = growRaw > 1 ? 1 : growRaw;
      const gk = 1 - growC;
      const growEase = 1 - gk * gk * gk;
      const fadeOut = post >= 0 ? Math.max(0, 1 - F[FS.PostRel] / 220) : 1;
      const sLen = ((worldLen * tel.scorchLengthScale) / this.scorchTexW) * (0.25 + 0.78 * growEase);
      const sWid = 0.42 + 0.36 * growEase;
      scorchWrap.position.set(QP[(((cx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((cy - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      scorchWrap.scale.set(QS[((1 * QS_RES + 0.5) | 0) & QS_MASK], QS[((squash * QS_RES + 0.5) | 0) & QS_MASK]);
      scorchWrap.alpha = QA[((fadeOut * 0.94 * QA_RES + 0.5) | 0) & QA_MASK];
      scorchSp.rotation = QR[((worldHeading * QR_RES + 0.5) | 0) & QR_MASK];
      scorchSp.scale.set(QS[((sLen * QS_RES + 0.5) | 0) & QS_MASK], QS[((sWid * QS_RES + 0.5) | 0) & QS_MASK]);
    } else {
      scorchWrap.alpha = 0;
    }

    // Superheated blade raising overhead with high-energy thermal ignition & compressed air/heat distortion
    const uRaw = vMs / Math.max(1, t.descentStartMs);
    const u = uRaw < 0 ? 0 : uRaw > 1 ? 1 : uRaw;
    const uk = 1 - u;
    const raiseEase = 1 - uk * uk * uk;
    const raisedY = handY - overheadRaise < 48 ? (handY < 48 ? handY : 48) : handY - overheadRaise;
    const bladeAnchorX = handX + (gx - handX) * (overheadRaise > 0 ? 0.16 * raiseEase : 0);
    const bladeAnchorY = handY + (raisedY - handY) * raiseEase;

    const bladeSp = this.bladeTelegraphSprite!;
    if (vMs >= 0 && vMs <= t.descentStartMs + 20) {
      const vib = Math.sin(vMs * 0.001 * TAU * tel.bladeVibrationHz) * (1.2 + 3.4 * u);
      let bladeAng: number;
      if (overheadRaise > 0) {
        // Cock blade up overhead facing the strike direction so it reads as an imminent downward chop
        const facingRight = gx >= handX;
        const startAng = facingRight ? -0.35 : -Math.PI + 0.35;
        const cockedAng = facingRight ? -Math.PI * 0.64 : -Math.PI * 0.36;
        bladeAng = startAng + (cockedAng - startAng) * raiseEase;
      } else {
        bladeAng = Math.atan2(ty - handY, tx - handX);
      }
      const nx = -Math.sin(bladeAng), ny = Math.cos(bladeAng);
      const bx = bladeAnchorX + nx * vib;
      const by = bladeAnchorY + ny * vib;
      const sx = 0.54 + 0.72 * u * u;
      const sy = 0.56 + 0.52 * u;
      const ba = (u < 0.12 ? u / 0.12 : 1) * (uRaw > 1 ? 1 - (vMs - t.descentStartMs) / 20 : 1);
      bladeSp.position.set(QP[(((bx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((by - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      bladeSp.rotation = QR[((bladeAng * QR_RES + 0.5) | 0) & QR_MASK];
      bladeSp.scale.set(QS[((sx * QS_RES + 0.5) | 0) & QS_MASK], QS[((sy * QS_RES + 0.5) | 0) & QS_MASK]);
      bladeSp.alpha = QA[((Math.max(0, ba) * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      bladeSp.alpha = 0;
    }

    // Compressed air & thermal heat distortion halo pulsing tightly around the raised overhead blade
    if (overheadRaise > 0 && vMs >= 0 && vMs < t.descentStartMs) {
      const shimmer = Math.sin(vMs * 0.052);
      const baseScale = (0.30 + 0.24 * u * u) * ((tel.heatDistortionRadiusPx ?? 68) / 68);
      const o = S.SkyOrb * NODE_FLOATS;
      T[o] = bladeAnchorX;
      T[o + 1] = bladeAnchorY;
      T[o + 2] = baseScale * (1 + 0.16 * shimmer);
      T[o + 3] = baseScale * (1 - 0.16 * shimmer);
      T[o + 4] = vMs * 0.0055;
      T[o + 5] = (u < 0.15 ? u / 0.15 : 1) * (0.28 + 0.44 * u * u);
    } else {
      this.hide(S.SkyOrb);
    }

    // Implosion particles (embers + charcoal pulled into the raised superheated blade) & directional pinning barbs
    const P = buf.params;
    P[0] = bladeAnchorX; P[1] = bladeAnchorY; P[2] = tx; P[3] = ty;
    P[4] = squash; P[5] = vMs; P[6] = t.descentStartMs; P[7] = tel.implosionRadiusPx;
    buf.evaluate(tel.implosionCount, tel.pinBarbCount);

    const pd = buf.particleData;
    const emSprites = this.implosionEmberSprites;
    const chSprites = this.implosionCharcoalSprites;
    const pCount = Math.min(buf.particleCount, emSprites.length);
    for (let i = 0; i < pCount; i++) {
      const o = i * V23_IMPLOSION_PARTICLE_FLOATS;
      const px = QP[(((pd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const py = QP[(((pd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const rr = QR[((pd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      const sx = QS[((pd[o + 3] * QS_RES + 0.5) | 0) & QS_MASK];
      const sy = QS[((pd[o + 4] * QS_RES + 0.5) | 0) & QS_MASK];
      const al = QA[((pd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
      if (pd[o + 6] === 0) {
        const es = emSprites[i];
        es.position.set(px, py); es.rotation = rr; es.scale.set(sx, sy); es.alpha = al;
        chSprites[i].alpha = 0;
      } else {
        const cs = chSprites[i];
        cs.position.set(px, py); cs.rotation = rr; cs.scale.set(sx, sy); cs.alpha = al;
        emSprites[i].alpha = 0;
      }
    }
    for (let i = pCount; i < this.implosionShown; i++) {
      emSprites[i].alpha = 0;
      chSprites[i].alpha = 0;
    }
    this.implosionShown = pCount;

    const bd = buf.barbData;
    const barbs = this.pinBarbSprites;
    const bCount = Math.min(buf.barbCount, barbs.length);
    for (let i = 0; i < bCount; i++) {
      const sp = barbs[i];
      const o = i * V23_PIN_BARB_FLOATS;
      sp.position.set(QP[(((bd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((bd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((bd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((bd[o + 3] * QS_RES + 0.5) | 0) & QS_MASK], QS[((bd[o + 4] * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((bd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = bCount; i < this.pinBarbShown; i++) barbs[i].alpha = 0;
    this.pinBarbShown = bCount;
  }

  // Phase 2 Vertical Downward Swing / Dash-Slash: fierce overhead air-cleaving downward arc with vertical crescent plasma mesh ribbon
  private renderThermobaricDashSlash() {
    const tel = this.thermobaricChoreo!.telegraph;
    const ds = this.thermobaricChoreo!.dashSlash;
    const buf = this.plasmaRibbonBuf!;
    const t = this.timing!;
    const F = this.fs;
    const handX = this.socketPositions[SocketIndex.socket_cast_hand * 3];
    const handY = this.socketPositions[SocketIndex.socket_cast_hand * 3 + 1];
    const vertical = Boolean(ds.verticalOverhead);
    const raisePx = tel.overheadRaisePx ?? 148;
    const gx = F[FS.GroundX], gy = F[FS.GroundY];

    const P = buf.params;
    if (vertical) {
      P[0] = handX + (gx - handX) * 0.16;
      P[1] = handY - raisePx < 48 ? (handY < 48 ? handY : 48) : handY - raisePx;
      P[2] = gx;
      P[3] = gy;
    } else {
      P[0] = handX;
      P[1] = handY;
      P[2] = F[FS.TargetX];
      P[3] = F[FS.TargetY];
    }
    P[4] = F[FS.Squash];
    P[5] = F[FS.VMs] - t.descentStartMs;
    P[6] = t.descentDurationMs;
    P[7] = ds.ribbonWidthPx;
    P[8] = ds.arcCurvePx;
    P[9] = ds.overshootPx;
    P[10] = vertical ? 1 : 0;
    buf.evaluate(ds.streakCount);

    const mesh = this.plasmaMesh!;
    if (buf.ribbonAlpha > 0.005) {
      mesh.geometry.getBuffer('aPosition').update();
      mesh.alpha = QA[((buf.ribbonAlpha * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      mesh.alpha = 0;
    }

    const bs = buf.bladeState;
    const bSp = this.bladeDashSprite!;
    if (bs[5] > 0.005) {
      bSp.position.set(QP[(((bs[0] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((bs[1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      bSp.rotation = QR[((bs[2] * QR_RES + 0.5) | 0) & QR_MASK];
      bSp.scale.set(QS[((bs[3] * QS_RES + 0.5) | 0) & QS_MASK], QS[((bs[4] * QS_RES + 0.5) | 0) & QS_MASK]);
      bSp.alpha = QA[((bs[5] * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      bSp.alpha = 0;
    }

    const sd = buf.streakData;
    const sprites = this.dashStreakSprites;
    const sc = Math.min(buf.streakCount, sprites.length);
    const sw = this.dashStreakTexW, sh = this.dashStreakTexH;
    for (let i = 0; i < sc; i++) {
      const sp = sprites[i];
      const o = i * V23_RIBBON_SEGMENT_FLOATS;
      const x0 = sd[o], y0 = sd[o + 1], x1 = sd[o + 2], y1 = sd[o + 3], w = sd[o + 4], a = sd[o + 5];
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy) + 10;
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, rot = Math.atan2(dy, dx);
      sp.position.set(QP[(((mx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((my - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((rot * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((len / sw * QS_RES + 0.5) | 0) & QS_MASK], QS[((w / sh * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = sc; i < this.dashStreakShown; i++) sprites[i].alpha = 0;
    this.dashStreakShown = sc;
  }

  // Phase 3 Climax Impact: directional lava fissure with crisp carbonized edges, depth-layered volcanic slabs,
  // high-contrast thermobaric detonation (peak luma > 100, highlight area > 18%), and residual burn aura.
  private renderThermobaricFissure() {
    const fis = this.thermobaricChoreo!.fissure;
    const buf = this.fissureSlabsBuf!;
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel], squash = F[FS.Squash];
    const cx = F[FS.CasterX], cy = F[FS.CasterY];
    const gx = F[FS.GroundX], gy = F[FS.GroundY], tx = F[FS.TargetX], ty = F[FS.TargetY];
    const worldHeading = Math.atan2((gy - cy) / squash, gx - cx);

    // Directional lava fissure aligned to the dash-slash heading on the isometric ground plane
    const fWrap = this.fissureWrap!;
    const fSp = this.fissureSprite!;
    const fGlow = this.fissureGlowSprite!;
    if (post >= 0 && vMs < t.totalDurationMs) {
      let gb = post / 100 + postRel / 100;
      gb = (gb < 0 ? 0 : gb > 1 ? 1 : gb) - 1;
      const grow = 1 + 2.70158 * gb * gb * gb + 1.70158 * gb * gb;
      const remain = 1 - post / Math.max(1, t.totalDurationMs - t.impactMs);
      const fade = remain < 0.28 ? remain / 0.28 : 1;
      const s = (0.48 + grow * 0.44) * fis.fissureScale;
      fWrap.position.set(QP[(((gx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((gy + 4 - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      fWrap.scale.set(QS[((s * QS_RES + 0.5) | 0) & QS_MASK], QS[((s * squash * QS_RES + 0.5) | 0) & QS_MASK]);
      fWrap.alpha = QA[((fade * QA_RES + 0.5) | 0) & QA_MASK];
      const rotBox = QR[((worldHeading * QR_RES + 0.5) | 0) & QR_MASK];
      fSp.rotation = rotBox;
      fSp.alpha = QA[((0.98 * QA_RES + 0.5) | 0) & QA_MASK];
      const magmaPulse = (0.42 + 0.30 * Math.exp(-postRel / 240)) * (0.9 + 0.1 * Math.sin(vMs * 0.028));
      fGlow.rotation = rotBox;
      fGlow.alpha = QA[((magmaPulse * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      fWrap.alpha = 0;
    }

    // Depth-layered ejected volcanic rock slabs (rear slabs in `under`, front slabs in `over`)
    const P = buf.params;
    P[0] = gx; P[1] = gy; P[2] = worldHeading; P[3] = squash;
    P[4] = post; P[5] = postRel; P[6] = t.impactDurationMs + 340;
    P[7] = fis.fissureLengthPx; P[8] = fis.eruptionHeightPx;
    buf.evaluate(fis.slabCount);

    const sd = buf.slabData;
    const rear = this.fissureRearSlabSprites;
    const front = this.fissureFrontSlabSprites;
    const sc = Math.min(buf.slabCount, rear.length);
    for (let i = 0; i < sc; i++) {
      const o = i * V23_FISSURE_SLAB_FLOATS;
      const px = QP[(((sd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const py = QP[(((sd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const rr = QR[((sd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      const sx = QS[((sd[o + 3] * QS_RES + 0.5) | 0) & QS_MASK];
      const sy = QS[((sd[o + 4] * QS_RES + 0.5) | 0) & QS_MASK];
      const al = QA[((sd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
      if (sd[o + 6] === 0) {
        const rs = rear[i];
        rs.position.set(px, py); rs.rotation = rr; rs.scale.set(sx, sy); rs.alpha = al;
        front[i].alpha = 0;
      } else {
        const fs = front[i];
        fs.position.set(px, py); fs.rotation = rr; fs.scale.set(sx, sy); fs.alpha = al;
        rear[i].alpha = 0;
      }
    }
    for (let i = sc; i < this.fissureSlabShown; i++) {
      rear[i].alpha = 0;
      front[i].alpha = 0;
    }
    this.fissureSlabShown = sc;

    if (post < 0) {
      this.hide(S.ImpactOrb); this.hide(S.Flare); this.hide(S.FlashVeil); this.hide(S.ChestOrb);
      return;
    }

    // Focal high-contrast thermobaric detonation (~20-25% hit-stop highlight area, peak luma > 100, dark stage depth preserved)
    const ur = postRel / 240;
    const u = ur > 1 ? 1 : ur;
    const io = 1.08 * (1 - 0.30 * u);
    let o = S.ImpactOrb * NODE_FLOATS;
    T[o] = gx; T[o + 1] = gy - 30; T[o + 2] = io; T[o + 3] = io; T[o + 4] = postRel * 0.0011; T[o + 5] = (1 - u) * (1 - u) * 0.88;

    const fr = postRel / 155;
    const fu = fr > 1 ? 1 : fr;
    const screenHeading = Math.atan2(gy - cy, gx - cx);
    o = S.Flare * NODE_FLOATS;
    T[o] = gx; T[o + 1] = gy - 34; T[o + 2] = 1.80 * (1 - 0.25 * fu); T[o + 3] = 0.72; T[o + 4] = screenHeading; T[o + 5] = Math.pow(1 - fu, 1.45) * 0.76;

    // Restrained micro-pop flash veil so dark stage contrast and depth stay readable during hit-stop
    o = S.FlashVeil * NODE_FLOATS;
    T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = 0;
    const vr = postRel / 60;
    T[o + 5] = vr > 1 ? 0 : 0.04 * (1 - vr);

    // BODY_RESIDUAL: localized incandescent ember burn clinging to target chest
    const resElapsed = vMs - t.residualStartMs;
    const flashRaw = postRel / 210;
    const flashU = flashRaw > 1 ? 1 : flashRaw;
    let chestA = (1 - flashU) * (1 - flashU) * 0.72;
    if (resElapsed >= 0 && resElapsed < t.residualDurationMs) {
      const resFade = 1 - resElapsed / Math.max(1, t.residualDurationMs);
      chestA = Math.max(chestA, 0.48 * resFade * (0.85 + 0.15 * Math.sin(vMs * 0.024)));
    }
    const cs = postRel < 210 ? 0.68 + (1 - flashU) * 0.36 : 0.56;
    o = S.ChestOrb * NODE_FLOATS;
    T[o] = tx; T[o + 1] = ty; T[o + 2] = cs; T[o + 3] = cs; T[o + 4] = vMs * 0.0012; T[o + 5] = chestA;
  }

  // GROUND_DECAL: heavy crater + fracture glow, caster thunder seal, heaven's judgment seal, twin shock rings
  private renderGround() {
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel], squash = F[FS.Squash];
    const gx = F[FS.GroundX], gy = F[FS.GroundY], impactEnd = F[FS.ImpactEnd], impactFade = F[FS.ImpactFade];
    let o: number;

    if (post >= 0 && vMs < t.totalDurationMs) {
      let gb = post / 140 + postRel / 140;
      gb = (gb < 0 ? 0 : gb > 1 ? 1 : gb) - 1;
      const grow = 1 + 2.70158 * gb * gb * gb + 1.70158 * gb * gb;
      const remain = 1 - post / Math.max(1, t.totalDurationMs - t.impactMs);
      const fade = remain < 0.3 ? remain / 0.3 : 1;
      const s = 0.4 + grow * 0.42;
      o = S.Crater * NODE_FLOATS;
      T[o] = gx; T[o + 1] = gy + 4; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0; T[o + 5] = 0.96 * fade;
      const embers = 0.45 + 0.55 * Math.exp(-postRel / 260);
      o = S.CraterGlow * NODE_FLOATS;
      T[o] = gx; T[o + 1] = gy + 4; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0;
      let h = Math.sin((F[FS.Step33] * 1.7) * 12.9898 + 78.233) * 43758.5453;
      T[o + 5] = embers * fade * (0.82 + 0.18 * (h - Math.floor(h)));
    } else {
      this.hide(S.Crater);
      this.hide(S.CraterGlow);
    }

    // Caster seal (leiwen band + trigram ring) with a counter-rotating inner ring
    const circleStart = t.telegraphEndMs;
    if (vMs >= circleStart && vMs <= impactEnd) {
      let ek = 1 - (vMs - circleStart) / Math.max(1, t.descentStartMs - circleStart);
      ek = ek < 0 ? 0 : ek > 1 ? 1 : ek;
      const enter = 1 - ek * ek * ek;
      const s = 0.18 + enter * 0.34;
      const a = Math.min(1, enter * 1.2) * (post > 0 ? impactFade : 1);
      o = S.CasterWrap * NODE_FLOATS;
      T[o] = F[FS.CasterX]; T[o + 1] = F[FS.CasterY]; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0; T[o + 5] = a > 0.005 ? 1 : 0;
      o = S.CasterSeal * NODE_FLOATS;
      T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = (vMs - circleStart) * 0.0021; T[o + 5] = a;
      const ring = 0.62 + 0.06 * Math.sin(vMs * 0.02);
      o = S.CasterRing * NODE_FLOATS;
      T[o] = 0; T[o + 1] = 0; T[o + 2] = ring; T[o + 3] = ring; T[o + 4] = -(vMs - circleStart) * 0.004; T[o + 5] = a * 0.75;
    } else {
      this.hide(S.CasterWrap);
    }

    // Judgment seal locks onto ground zero during the descent, bursts at impact
    const sealStart = Math.max(0, t.descentStartMs - 120);
    if (vMs >= sealStart && vMs <= impactEnd + 260) {
      let spin = (vMs - sealStart) / Math.max(1, t.impactMs - sealStart);
      spin = spin < 0 ? 0 : spin > 1 ? 1 : spin;
      const sk = 1 - spin;
      const enter = 1 - sk * sk * sk;
      let s = 0.3 + enter * 0.5;
      let a = 0.2 + enter * 0.7;
      if (post >= 0) {
        let bk = 1 - postRel / 180;
        bk = bk < 0 ? 0 : bk > 1 ? 1 : bk;
        s *= 1 + 0.4 * (1 - bk * bk * bk);
        let u = postRel / (t.impactDurationMs + 260);
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        a = (1 - u) * (1 - u);
      }
      o = S.TargetWrap * NODE_FLOATS;
      T[o] = gx; T[o + 1] = gy; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0; T[o + 5] = a > 0.005 ? 1 : 0;
      o = S.TargetSeal * NODE_FLOATS;
      T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = -(vMs - sealStart) * (0.0012 + spin * 0.0026); T[o + 5] = a;
    } else {
      this.hide(S.TargetWrap);
    }

    // Twin shock rings (the second trails by 110 ms)
    for (let k = 0; k < 2; k++) {
      const delay = k * 110;
      const u = (postRel - delay) / (480 + k * 140);
      o = (S.Ring0 + k) * NODE_FLOATS;
      if (post >= 0 && u >= 0 && u <= 1) {
        const rk = 1 - u;
        const s = 0.3 + (1 - rk * rk * rk) * (3.1 - k * 0.8);
        T[o] = gx; T[o + 1] = gy; T[o + 2] = s; T[o + 3] = s * squash; T[o + 4] = 0;
        T[o + 5] = Math.pow(1 - u, 1.6) * (k ? 0.75 : 1);
      } else {
        T[o + 5] = 0;
      }
    }
  }

  // GROUND_DECAL: ground-crawling arcs racing outward across the iso ground plane
  private renderGroundArcs() {
    const F = this.fs;
    const post = F[FS.Post], postRel = F[FS.PostRel];
    if (post < 0 || postRel >= 380) return;
    const gx = F[FS.GroundX], gy = F[FS.GroundY], squash = F[FS.Squash], step33 = F[FS.Step33];
    const reachRaw = (postRel + 60) / 180;
    const reach = reachRaw > 1 ? 1 : reachRaw;
    const fade = 1 - postRel / 380;
    const p = this.arcParams;
    const e = p.ends;
    p.slices = 7; p.amp = 18; p.width = 1.2 + 3.4 * fade; p.alpha = fade; p.branchChance = 0.35; p.branchDepth = 1;
    p.branchLenMin = 0.35; p.branchLenRange = 0.4; p.branchAngleMin = 0.4; p.branchAngleRange = 0.6;
    p.branchWidthScale = 0.6; p.branchAlphaScale = 0.8; p.taper = 0.7; p.freeEnd = true; p.branchSquash = squash;
    for (let k = 0; k < 10; k++) {
      const len = GROUND_ARC_LEN[k] * reach;
      p.seed = k * 17 + step33 * 3.1;
      e[0] = gx; e[1] = gy; e[2] = gx + GROUND_ARC_COS[k] * len; e[3] = gy + GROUND_ARC_SIN[k] * len * squash;
      this.groundArcs.boltFromParams(p);
    }
  }

  // REAR_VFX: storm vortex gathers over ground zero; its underside flickers with inner lightning (sky web)
  private renderStorm() {
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel], gather = F[FS.Gather];
    const skyX = F[FS.SkyX], skyY = F[FS.SkyY], step50 = F[FS.Step50], endFade = F[FS.EndFade];
    if (vMs < t.totalDurationMs) {
      const s = (0.95 + 0.4 * gather + 0.03 * Math.sin(vMs * 0.004)) * 1.2;
      const cx = skyX + Math.sin(vMs * 0.0012) * 6;
      let o = S.StormCloud * NODE_FLOATS;
      T[o] = cx; T[o + 1] = skyY - 6; T[o + 2] = s; T[o + 3] = s; T[o + 4] = 0; T[o + 5] = 0.94 * gather * endFade;
      let flicker: number;
      if (vMs < t.descentStartMs) {
        let h1 = Math.sin((step50 * 1.9) * 12.9898 + 78.233) * 43758.5453;
        let h2 = Math.sin((step50 * 2.3) * 12.9898 + 78.233) * 43758.5453;
        h1 -= Math.floor(h1);
        h2 -= Math.floor(h2);
        flicker = h1 > 0.55 ? 0.45 + 0.5 * h2 : 0.1;
      }
      else if (post < 0) flicker = 0.5 + 0.5 * F[FS.DescentU];
      else flicker = 0.25 + 0.75 * Math.exp(-postRel / 200);
      o = S.StormGlow * NODE_FLOATS;
      T[o] = cx; T[o + 1] = skyY - 6; T[o + 2] = s; T[o + 3] = s; T[o + 4] = 0; T[o + 5] = flicker * gather * endFade;
    } else {
      this.hide(S.StormCloud);
      this.hide(S.StormGlow);
    }
    // Sky web: short intra-cloud arcs (front arc pool; the vortex sits above every actor)
    if (vMs < t.telegraphEndMs || vMs > F[FS.ImpactEnd]) return;
    const p = this.arcParams;
    const e = p.ends;
    p.slices = 6; p.amp = 14; p.width = 2.2; p.alpha = 0.85 * gather * F[FS.ImpactFade]; p.branchChance = 0.4; p.branchDepth = 1;
    p.branchLenMin = 0.3; p.branchLenRange = 0.45; p.branchAngleMin = 0.3; p.branchAngleRange = 0.65;
    p.branchWidthScale = 0.55; p.branchAlphaScale = 0.75; p.taper = 0.5; p.freeEnd = false; p.branchSquash = 1;
    for (let k = 0; k < 4; k++) {
      let h = Math.sin((step50 * 1.3 + k * 7.1) * 12.9898 + 78.233) * 43758.5453;
      if (h - Math.floor(h) < 0.4) continue;
      h = Math.sin((step50 * 2.1 + k * 3.3) * 12.9898 + 78.233) * 43758.5453;
      const a = (h - Math.floor(h)) * TAU;
      h = Math.sin((step50 * 3.7 + k * 1.9) * 12.9898 + 78.233) * 43758.5453;
      const r = 0.25 + (h - Math.floor(h)) * 0.6;
      const sx = skyX + Math.cos(a) * r * 260;
      const sy = skyY + Math.sin(a) * r * 70;
      p.seed = step50 * 5.3 + k * 11;
      e[0] = sx; e[1] = sy;
      h = Math.sin((step50 + k * 13.1) * 12.9898 + 78.233) * 43758.5453;
      e[2] = sx + (h - Math.floor(h) - 0.5) * 300;
      h = Math.sin((step50 + k * 17.3) * 12.9898 + 78.233) * 43758.5453;
      e[3] = sy + (h - Math.floor(h) - 0.5) * 70;
      this.frontArcs.boltFromParams(p);
    }
  }

  // REAR_VFX: thunder-drum aureole rises behind the target, flares at impact
  private renderAureole() {
    const t = this.timing!;
    const F = this.fs;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel];
    const start = t.descentStartMs;
    if (vMs < start || vMs > F[FS.Release] + 560) {
      this.hide(S.Aureole);
      return;
    }
    let ab = (vMs - start) / Math.max(1, t.impactMs - start);
    ab = (ab < 0 ? 0 : ab > 1 ? 1 : ab) - 1;
    const enter = 1 + 2.70158 * ab * ab * ab + 1.70158 * ab * ab;
    let s = 0.2 + 0.32 * enter;
    let a = 0.85 * (enter < 0 ? 0 : enter > 1 ? 1 : enter);
    if (post >= 0) {
      let ak = 1 - postRel / 200;
      ak = ak < 0 ? 0 : ak > 1 ? 1 : ak;
      s *= 1 + 0.28 * (1 - ak * ak * ak);
      const left = 1 - postRel / 560;
      a = left < 0 ? 0 : left > 1 ? 1 : left;
    }
    const T = this.fx;
    const o = S.Aureole * NODE_FLOATS;
    T[o] = F[FS.TargetX]; T[o + 1] = F[FS.TargetY]; T[o + 2] = s; T[o + 3] = s; T[o + 4] = vMs * 0.0009; T[o + 5] = a;
  }

  // FRONT_VFX: plasma column, sky/impact orbs, flare, flash (branchless node-table pass so every path warms up evenly)
  private renderStrike() {
    const t = this.timing!;
    const F = this.fs;
    const T = this.fx;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel], impactFade = F[FS.ImpactFade];
    const active = vMs >= t.descentStartMs && vMs <= F[FS.ImpactEnd];
    const isDescent = post < 0;
    const postActive = active && !isDescent;
    const gx = F[FS.GroundX], gy = F[FS.GroundY], skyX = F[FS.SkyX], skyY = F[FS.SkyY];
    const step33 = F[FS.Step33], descentU = F[FS.DescentU];
    const tipY = skyY + (gy - skyY) * descentU;
    const colW = isDescent ? 0.3 + descentU * 0.45 : 1.05 * (0.35 + 0.65 * impactFade);
    const colH = (tipY - skyY) / this.columnTexH;
    let o = S.Column * NODE_FLOATS;
    T[o] = gx; T[o + 1] = tipY; T[o + 2] = colW; T[o + 3] = colH < 0.05 ? 0.05 : colH; T[o + 4] = 0;
    T[o + 5] = active ? (isDescent ? 0.3 + descentU * 0.5 : 1) * impactFade : 0;
    const ho = Math.sin((step33 * 1.1) * 12.9898 + 78.233) * 43758.5453;
    const orb = 0.7 + 0.6 * descentU + 0.12 * (ho - Math.floor(ho));
    o = S.SkyOrb * NODE_FLOATS;
    T[o] = skyX; T[o + 1] = skyY + 8; T[o + 2] = orb; T[o + 3] = orb; T[o + 4] = 0;
    T[o + 5] = active ? 0.85 * impactFade : 0;
    const ur = postRel / 300;
    const u = ur > 1 ? 1 : ur;
    const io = 2.5 * (1 - 0.45 * u);
    o = S.ImpactOrb * NODE_FLOATS;
    T[o] = gx; T[o + 1] = gy - 12; T[o + 2] = io; T[o + 3] = io; T[o + 4] = 0;
    T[o + 5] = postActive ? (1 - u) * (1 - u) : 0;
    const fr = postRel / 240;
    const fu = fr > 1 ? 1 : fr;
    const fi = 1 - fu;
    o = S.Flare * NODE_FLOATS;
    T[o] = gx; T[o + 1] = gy - 18; T[o + 2] = 3.2 * (1 - 0.3 * fu); T[o + 3] = 1.3; T[o + 4] = 0;
    T[o + 5] = postActive ? fi * Math.sqrt(fi) : 0;
    o = S.FlashVeil * NODE_FLOATS;
    T[o] = 0; T[o + 1] = 0; T[o + 2] = 1; T[o + 3] = 1; T[o + 4] = 0;
    const vr = postRel / 150;
    T[o + 5] = postActive && vr <= 1 ? 0.16 * (1 - vr) : 0;
  }

  // FRONT_VFX: stepped leader -> branching main strike + four cascading thunder spears
  private renderStrikeArcs() {
    const t = this.timing!;
    const F = this.fs;
    const vMs = F[FS.VMs];
    if (vMs < t.descentStartMs || vMs > F[FS.ImpactEnd]) return;
    const post = F[FS.Post], postRel = F[FS.PostRel], impactFade = F[FS.ImpactFade];
    const gx = F[FS.GroundX], gy = F[FS.GroundY], skyX = F[FS.SkyX], skyY = F[FS.SkyY];
    const squash = F[FS.Squash], step33 = F[FS.Step33], descentU = F[FS.DescentU];
    const isDescent = post < 0;
    const p = this.strikeArcParams;
    const e = p.ends;
    const slices = this.meshSlices;
    const ds = (slices * descentU + 0.5) | 0;
    p.slices = isDescent ? (ds < 3 ? 3 : ds) : slices;
    p.amp = isDescent ? 20 : 34;
    p.width = isDescent ? 3.4 : 15 * (0.35 + 0.65 * impactFade);
    p.alpha = impactFade;
    p.seed = step33 + 1;
    p.branchChance = isDescent ? 0.45 : 0.55;
    p.branchDepth = isDescent ? 1 : 2;
    e[0] = skyX; e[1] = skyY; e[2] = gx; e[3] = skyY + (gy - skyY) * descentU;
    this.frontArcs.boltFromParams(p);
    if (isDescent) return;
    const sp = this.spearArcParams;
    const se = sp.ends;
    for (let k = 0; k < 4; k++) {
      const delay = k * 36;
      const u = (postRel - delay) / 150;
      if (u > 1 || (k > 0 && postRel < delay)) continue;
      const live = u > 0 ? 1 - u : 1;
      sp.width = 7 * live;
      sp.alpha = live;
      sp.seed = step33 * 1.3 + k * 11;
      se[0] = skyX + SPEAR_SKY_DX[k]; se[1] = skyY + 20; se[2] = gx + SPEAR_DX[k]; se[3] = gy + SPEAR_DY[k] * squash;
      this.frontArcs.boltFromParams(sp);
    }
  }

  // BODY_RESIDUAL: crackling arcs clinging to the target, grounding arcs to the crater, chest plasma glow
  private renderResidual() {
    const t = this.timing!;
    const F = this.fs;
    const vMs = F[FS.VMs], post = F[FS.Post], postRel = F[FS.PostRel];
    const tx = F[FS.TargetX], ty = F[FS.TargetY];
    const resElapsed = vMs - t.residualStartMs;
    const flashRaw = postRel / 260;
    const flashU = post >= 0 ? (flashRaw > 1 ? 1 : flashRaw) : 1;
    let chestA = post >= 0 ? (1 - flashU) * (1 - flashU) * 0.9 : 0;
    if (resElapsed >= 0 && resElapsed < t.residualDurationMs) {
      const resFade = 1 - resElapsed / Math.max(1, t.residualDurationMs);
      const step = Math.floor(resElapsed / 42);
      const p = this.arcParams;
      const e = p.ends;
      p.slices = 5; p.amp = 9; p.width = 2.6; p.alpha = 0.95 * resFade; p.branchChance = 0.35; p.branchDepth = 1;
      p.branchLenMin = 0.35; p.branchLenRange = 0.4; p.branchAngleMin = 0.4; p.branchAngleRange = 0.7;
      p.branchWidthScale = 0.6; p.branchAlphaScale = 0.8; p.taper = 0.6; p.freeEnd = true; p.branchSquash = 1;
      for (let a = 0; a < 5; a++) {
        let h = Math.sin((step * 23 + a * 11.3) * 12.9898 + 78.233) * 43758.5453;
        const ang = (h - Math.floor(h)) * TAU;
        h = Math.sin((step * 17 + a * 5.7) * 12.9898 + 78.233) * 43758.5453;
        const r0 = 8 + (h - Math.floor(h)) * 10;
        h = Math.sin((step * 29 + a * 13) * 12.9898 + 78.233) * 43758.5453;
        const len = 28 + (h - Math.floor(h)) * 30;
        const sx = tx + Math.cos(ang) * r0;
        const sy = ty + Math.sin(ang) * r0 * 1.2;
        p.seed = step * 7 + a * 3.3;
        e[0] = sx; e[1] = sy; e[2] = sx + Math.cos(ang) * len; e[3] = sy + Math.sin(ang) * len * 1.25;
        this.frontArcs.boltFromParams(p);
      }
      let h = Math.sin((step * 3.1) * 12.9898 + 78.233) * 43758.5453;
      if (h - Math.floor(h) > 0.45) {
        p.slices = 6; p.amp = 10; p.width = 2.2; p.freeEnd = false; p.seed = step * 5.7;
        e[0] = tx; e[1] = ty;
        h = Math.sin((step * 9.1) * 12.9898 + 78.233) * 43758.5453;
        e[2] = F[FS.GroundX] + (h - Math.floor(h) - 0.5) * 60;
        h = Math.sin((step * 4.3) * 12.9898 + 78.233) * 43758.5453;
        e[3] = F[FS.GroundY] + (h - Math.floor(h) - 0.5) * 18;
        this.frontArcs.boltFromParams(p);
      }
      h = Math.sin((step * 1.3) * 12.9898 + 78.233) * 43758.5453;
      chestA = Math.max(chestA, 0.55 * resFade * (0.8 + 0.2 * (h - Math.floor(h))));
    }
    const s = post >= 0 && postRel < 260 ? 1.1 + (1 - flashU) * 1.2 : 0.6;
    const T = this.fx;
    const o = S.ChestOrb * NODE_FLOATS;
    T[o] = tx; T[o + 1] = ty; T[o + 2] = s; T[o + 3] = s; T[o + 4] = 0; T[o + 5] = chestA;
  }

  // DEBRIS_OVERLAY: SoA rock chunks (frozen during hit-stop); the burst is a template replayed by typed-array copies
  private renderDebris() {
    const F = this.fs;
    if (!this.debrisSpawned && F[FS.Ms] >= this.timing!.impactMs) {
      this.debrisSpawned = true;
      this.debrisPool?.restoreBurst();
      this.emberPool?.restoreBurst();
    }
    const pool = this.debrisPool;
    if (!pool) return;
    if (F[FS.Frozen] === 0 && F[FS.Dt] > 0) {
      pool.clock[0] = F[FS.Dt];
      pool.stepClock();
    }
    const gx = F[FS.GroundX], gy = F[FS.GroundY];
    const active = pool.activeCount;
    const tiles = this.debrisTileTextures;
    const sprites = this.debrisSprites;
    for (let i = 0; i < sprites.length; i++) {
      const sp = sprites[i];
      const a = pool.alpha[i];
      if (i < active && a > 0.005) {
        const tile = tiles[pool.uvTileIndex[i]];
        if (tile && sp.texture !== tile) sp.texture = tile;
        sp.position.set(QP[(((gx + pool.screenX[i] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((gy + pool.screenY[i] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
        sp.rotation = QR[((pool.rot[i] * QR_RES + 0.5) | 0) & QR_MASK];
        sp.scale.set(QS[((pool.scale[i] * QS_RES + 0.5) | 0) & QS_MASK]);
        sp.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
      } else {
        sp.alpha = 0; // Smi write; Pixi's setter early-outs when already 0 (reading the alpha getter would box)
      }
    }
  }

  // DEBRIS_OVERLAY: plasma embers
  private renderEmbers() {
    const pool = this.emberPool;
    if (!pool) return;
    const F = this.fs;
    if (F[FS.Frozen] === 0 && F[FS.Dt] > 0) {
      pool.clock[0] = F[FS.Dt];
      pool.stepClock();
    }
    const gx = F[FS.GroundX], gy = F[FS.GroundY];
    const active = pool.activeCount;
    const sprites = this.emberSprites;
    for (let i = 0; i < sprites.length; i++) {
      const sp = sprites[i];
      const a = pool.alpha[i];
      if (i < active && a > 0.005) {
        sp.position.set(QP[(((gx + pool.screenX[i] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((gy + pool.screenY[i] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
        sp.scale.set(QS[((pool.scale[i] * QS_RES + 0.5) | 0) & QS_MASK]);
        sp.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
      } else {
        sp.alpha = 0; // Smi write; Pixi's setter early-outs when already 0 (reading the alpha getter would box)
      }
    }
  }

  // Dynamic Light Emitters (1/4-res ambient light buffer pass)
  private renderLights() {
    const F = this.fs;
    const T = this.fx;
    this.lightClock[0] = F[FS.VMs];
    const activeLights = evaluateLightEmittersFrame(this.spec!.lightEmitters, this.socketPositions, this.lightClock, this.lightBuffer);
    const data = this.lightBuffer.data;
    const groundY = F[FS.GroundY], casterY = F[FS.CasterY], squash = F[FS.Squash];
    for (let i = 0; i < this.lightSprites.length; i++) {
      const o = (S.COUNT + i) * NODE_FLOATS;
      if (i >= activeLights) {
        T[o + 5] = 0;
        continue;
      }
      const base = i * V23_LIGHT_STRIDE_FLOATS;
      const ly = data[base + 1];
      const d = (data[base + 3] * 2) / 128;
      const tint = (Math.min(255, (data[base + 4] * 255 + 0.5) | 0) << 16)
        | (Math.min(255, (data[base + 5] * 255 + 0.5) | 0) << 8)
        | Math.min(255, (data[base + 6] * 255 + 0.5) | 0);
      if (this.lightTints[i] !== tint) {
        this.lightTints[i] = tint;
        this.lightSprites[i].tint = tint;
      }
      T[o] = data[base];
      T[o + 1] = ly;
      T[o + 2] = d;
      T[o + 3] = d; // ground-plane lights are squashed below (a branch write, not a merged value)
      if (ly === groundY || ly === casterY) T[o + 3] = d * squash;
      T[o + 4] = 0;
      T[o + 5] = Math.min(0.68, data[base + 7] * 0.2);
    }
  }

  /** Applies the node table in one loop, the hot loop the optimizing compiler picks up, so no Pixi setter argument is boxed. */
  private applyNodes() {
    const T = this.fx;
    const nodes = this.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const o = i * NODE_FLOATS;
      const a = T[o + 5];
      const vis = a > 0.005;
      if (n.visible !== vis) n.visible = vis;
      if (!vis) continue;
      n.position.set(QP[(((T[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((T[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      n.scale.set(QS[((T[o + 2] * QS_RES + 0.5) | 0) & QS_MASK], QS[((T[o + 3] * QS_RES + 0.5) | 0) & QS_MASK]);
      n.rotation = QR[((T[o + 4] * QR_RES + 0.5) | 0) & QR_MASK];
      n.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
    }
  }

  get active() { return this.playing; }
  get frozen() { return this.playing && this.cameraState[CameraDirectorField.HitStopActive] === 1; }
  get directionDeg() { return this.heading; }
  get frame() { return Math.floor((this.elapsedMs * 60) / 1000); }
  get soundPlaying() { return !!this.source; }
  get cameraZoom() { return this.zoomBox; }
  get cameraShakeX() { return this.host.shake.checked ? this.shakePx[0] : 0; }
  get cameraShakeY() { return this.host.shake.checked ? this.shakePx[1] : 0; }
  get impactMs() { return this.timing?.impactMs; }
  get releaseMs() { return this.timing ? this.timing.impactMs + this.timing.hitStopMs : undefined; }
  get descentStartMs() { return this.timing?.descentStartMs ?? 450; }
  get durationMs() { return this.timing?.totalDurationMs ?? 1500; }
  get elapsedTimeMs() { return this.elapsedMs; }
  get layerMask() { return this.currentLayerMask; }

  async destroy() {
    this.disposed = true;
    this.stop();
    this.abort.abort();
    this.under.removeFromParent();
    this.over.removeFromParent();
    this.under.destroy({ children: true });
    this.over.destroy({ children: true });
    for (const tex of this.frameTextures) tex.destroy(false);
    for (const tex of this.ownedTextures) tex.destroy(true);
    this.frameTextures = [];
    this.ownedTextures = [];
    this.debrisTileTextures = [];
    this.atlasFrames.clear();
    const urls = this.loadedUrls;
    this.loadedUrls = [];
    await Promise.all(urls.map(url => Assets.unload(url).catch(() => {})));
  }
}
