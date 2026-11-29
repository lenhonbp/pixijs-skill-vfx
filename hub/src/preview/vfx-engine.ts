// Plays a released .vfxb from the R2 CDN through the same runtime and Pixi version as the showcase.
// This chunk (PixiJS + runtime) loads only when a VFX preview is first opened.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { GroundDissolveFilter, ISO_GROUND_SQUASH, VfxPlayer, packDirection, type ActorPose, type Playback } from '../../../runtime/src/index.ts';
import runtimePkg from '../../../runtime/package.json' with { type: 'json' };
import type { VfxPreview } from '../data/catalog.ts';
// Vite emits these as hashed files under /assets (immutable), so an edited model can never be served stale.
import targetUrl from '../assets/actor-target.svg?url';
import { BACKGROUNDS, type Background, type Engine, type Loaded, type Variant, compassOf, packFile, pad3 } from './engine.ts';
import { type StickRig, type Timeline, createStick, moveFor } from './stick.ts';

// The ground is squashed by exactly the ratio the packs are baked with (1/√3), so ground layers, decals and the compass all
// share one projection. Caster and target stand on opposite stations of a 360 px ring around the stage centre; aiming
// moves them to another pair of the ring's eight stations (every 45°, measured on the ground).
const W = 960, H = 600, SQUASH = ISO_GROUND_SQUASH, RANGE = 360, CENTRE = { x: 480, y: 372 };
const FROM = { x: 300, y: 372 }, TO = { x: 660, y: 372 };

// Actor Dummy:
//  - caster: a procedural stick figure (stick.ts), a 3D skeleton turned to the aim and projected with the packs' camera, posed from
//    the effect's elapsed time and its windup / release cues, so it moves the same way when scrubbed, paused or looped,
//  - target: a wooden training post (mộc nhân) with mirrored arm pegs, planted in the ground, rasterised once at 2.5x its
//    96 × 130 box with feet_ground at (48, 122). It is symmetric so it never mirrors; it rocks and flashes on the effect's hit cues.
const DUMMY_RASTER = 2.5, DUMMY_FEET = { x: 48 / 96, y: 122 / 130 };
const CASTER_DECAL_RX = 22, TARGET_DECAL_RX = 26, TARGET_ZONE_RX = 52;

/**
 * Draw order, back to front: backdrop < ground (the packs' ground-under layers and background impact tiers)
 * < actor decals < actor bodies < world (the packs' main layers: the "roof") < body (residual auras over the target).
 */
interface Stage {
  app: Application; player: VfxPlayer; backdrop: Graphics;
  ground: Container; decals: Container; actors: Container; world: Container; body: Container;
}
let shared: Promise<Stage> | null = null;

function stage(host: HTMLElement): Promise<Stage> {
  shared ??= (async () => {
    const app = new Application();
    await app.init({ width: W, height: H, background: BACKGROUNDS.studio.fill, antialias: true, resolution: Math.min(devicePixelRatio, 2), autoDensity: true, preference: 'webgl', autoStart: false, sharedTicker: false });
    const backdrop = new Graphics(), ground = new Container(), decals = new Container(), actors = new Container(), world = new Container(), body = new Container();
    app.stage.addChild(backdrop, ground, decals, actors, world, body);
    // No hitstop or camera shake: the inspector keeps time linear so the scrubber maps 1:1 to frames.
    const player = await VfxPlayer.create(app, {
      maxResidentDirections: 1,
      groundDissolve: GroundDissolveFilter.supported(app) ? { filter: GroundDissolveFilter } : undefined,
    });
    return { app, player, backdrop, ground, decals, actors, world, body };
  })();
  return shared.then(s => { if (s.app.canvas.parentElement !== host) host.replaceChildren(s.app.canvas); return s; });
}

interface Dummy { rig: StickRig; targetTexture: Texture; target: Sprite; targetFlash: Sprite; casterDecal: Graphics; targetDecal: Graphics }

async function rasterise(url: string): Promise<Texture> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return Texture.from(image);
}

/** Builds the stick-figure caster and the post and the two stations; nothing exists until the toggle is first switched on. */
async function createDummy(s: Stage): Promise<Dummy> {
  const targetTexture = await rasterise(targetUrl);
  const body = (texture: Texture) => {
    const sprite = new Sprite(texture);
    sprite.anchor.set(DUMMY_FEET.x, DUMMY_FEET.y);
    s.actors.addChild(sprite);
    return sprite;
  };
  // Contact decals locked to feet_ground (0, 0), every ellipse in the 1/√3 isometric ground ratio (0.57735):
  // an AO disc with a lead rim and a centre tick. The target's also marks the skill's contact zone with an
  // outer ring and four ticks, so the landing point and the area around it can be read against any effect.
  const decal = (rx: number, zone: number) => {
    const ratio = ISO_GROUND_SQUASH, g = new Graphics();
    g.ellipse(0, 0, rx, rx * ratio).fill({ color: 0x05070a, alpha: 0.5 })
      .ellipse(0, 0, rx * 0.6, rx * 0.6 * ratio).fill({ color: 0x05070a, alpha: 0.35 })
      .ellipse(0, 0, rx, rx * ratio).stroke({ width: 1.2, color: 0x30363d, alpha: 1 });
    if (zone) {
      g.ellipse(0, 0, zone, zone * ratio).stroke({ width: 1, color: 0x30363d, alpha: 0.7 });
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.moveTo(x * (zone - 4), y * (zone - 4) * ratio).lineTo(x * (zone + 4), y * (zone + 4) * ratio);
      g.stroke({ width: 1.2, color: 0x4a525d, alpha: 0.9 });
    }
    g.moveTo(-5, 0).lineTo(5, 0).moveTo(0, -5 * ratio).lineTo(0, 5 * ratio).stroke({ width: 1, color: 0x6e7681, alpha: 0.85 });
    s.decals.addChild(g);
    return g;
  };
  const target = body(targetTexture), targetFlash = body(targetTexture);
  targetFlash.blendMode = 'add'; targetFlash.alpha = 0;
  return {
    rig: createStick(s.actors, SQUASH), targetTexture, target, targetFlash,
    casterDecal: decal(CASTER_DECAL_RX, 0), targetDecal: decal(TARGET_DECAL_RX, TARGET_ZONE_RX),
  };
}

function destroyDummy(d: Dummy) {
  d.rig.destroy();
  for (const node of [d.target, d.targetFlash, d.casterDecal, d.targetDecal]) node.destroy();
  d.targetTexture.destroy(true); // frees the GPU copy and the source image
}

let loadedId: string | null = null, loadedDir = 0, loadedVariant: Variant | null = null;

export async function createVfxEngine(host: HTMLElement, preview: VfxPreview): Promise<Engine> {
  const s = await stage(host);
  const { app, player } = s;
  const layers = { background: s.ground, overlay: s.body };
  let handle: Playback | null = null, fps = 30, durationMs = 1, frames = 1;
  let playing = true, speed = 1, raf = 0, last = 0, frame = -1, dirty = true, bg: Background = 'studio';
  let dummy: Dummy | null = null, dummyOn = false, dummyLoad: Promise<Dummy> | null = null;
  // Baked ground directions of this effect (0 = the base pack); an effect without any is cast "omni" and only mirrors.
  const baked = [0, ...Object.keys(preview.dirs).map(Number)];
  let aimDeg = 0;
  // The effect's own timing, read from its cues when it loads: when the caster winds up and releases, and when blows land.
  let hits = new Float32Array(0);
  let timeline: Timeline = { move: moveFor(preview.category, preview.id), windup: 0, release: 250 };
  // Reused every frame for the packs' actor tracks (dashes, knock-backs, lifts). Seeded with fractional values so
  // V8 lays the fields out as doubles up front and the runtime's per-frame writes never change their shape.
  const casterPose: ActorPose = { x: 0.5, y: 0.5, lift: 0.5, visible: true, facing: 1 };
  const targetPose: ActorPose = { x: 0.5, y: 0.5, lift: 0.5, visible: true, facing: 1 };

  const play = () => player.play(preview.id, { from: FROM, to: TO, groundSquash: SQUASH, parent: s.world, layers, loop: true });

  /** Puts caster and target on the two stations of the aim. */
  function aimStations(deg: number) {
    const a = deg * Math.PI / 180, vx = Math.cos(a) * RANGE, vy = Math.sin(a) * RANGE * SQUASH;
    FROM.x = Math.round(CENTRE.x - vx / 2); FROM.y = Math.round(CENTRE.y - vy / 2);
    TO.x = Math.round(CENTRE.x + vx / 2); TO.y = Math.round(CENTRE.y + vy / 2);
  }

  function drawBackdrop() {
    const g = s.backdrop, c = BACKGROUNDS[bg];
    g.clear().rect(0, 0, W, H).fill(c.fill);
    if (bg === 'grid') {
      // Isometric ground grid on the effect's own ground plane (squash 1/√3), centred on the ring.
      const cx = CENTRE.x, cy = CENTRE.y, step = 60;
      for (let k = -24; k <= 24; k++) {
        const ox = k * step;
        g.moveTo(cx + ox - 1200, cy - 1200 * SQUASH).lineTo(cx + ox + 1200, cy + 1200 * SQUASH);
        g.moveTo(cx + ox - 1200, cy + 1200 * SQUASH).lineTo(cx + ox + 1200, cy - 1200 * SQUASH);
      }
      g.stroke({ width: 1, color: c.line, alpha: 0.9 });
    } else if (bg === 'scorch') {
      // Burnt earth: a few soft, darker rings under the target to judge how ground decals blend.
      for (let r = 5; r >= 1; r--) g.ellipse(TO.x, TO.y, 40 * r, 40 * r * SQUASH).fill({ color: 0x120d08, alpha: 0.12 });
      for (let r = 3; r >= 1; r--) g.ellipse(FROM.x, FROM.y, 26 * r, 26 * r * SQUASH).fill({ color: 0x120d08, alpha: 0.1 });
    }
    // Ground compass: the ring both stations stand on, its eight stations and the aim line between caster and target.
    g.ellipse(CENTRE.x, CENTRE.y, RANGE / 2, RANGE / 2 * SQUASH).stroke({ width: 1, color: c.mark, alpha: 0.7 });
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      g.ellipse(CENTRE.x + Math.cos(a) * RANGE / 2, CENTRE.y + Math.sin(a) * RANGE / 2 * SQUASH, 9, 9 * SQUASH).stroke({ width: 1, color: c.mark, alpha: 0.85 });
    }
    const span = Math.hypot(TO.x - FROM.x, (TO.y - FROM.y) / SQUASH);
    for (let at = 22; at < span - 22; at += 14) {
      const t0 = at / span, t1 = Math.min(span - 22, at + 7) / span;
      g.moveTo(FROM.x + (TO.x - FROM.x) * t0, FROM.y + (TO.y - FROM.y) * t0).lineTo(FROM.x + (TO.x - FROM.x) * t1, FROM.y + (TO.y - FROM.y) * t1);
    }
    g.stroke({ width: 1, color: c.mark, alpha: 0.8 });
    // Caster and target marks on the ground (the dummy's own decal replaces them while it is shown).
    if (!dummyOn) {
      g.ellipse(FROM.x, FROM.y, 26, 26 * SQUASH).stroke({ width: 1.5, color: c.mark, alpha: 1 });
      g.ellipse(TO.x, TO.y, 26, 26 * SQUASH).stroke({ width: 1.5, color: c.mark, alpha: 1 });
    }
    dirty = true;
  }

  // Track offsets are relative to each station. The caster faces the target (a set facing bit turns it around) and is posed
  // from the effect's time; the training post is symmetric so it never mirrors, and rocks and flashes on the hit cues.
  const AIM_COS = () => Math.cos(aimDeg * Math.PI / 180);
  const rock3 = (sprite: Sprite, x: number, y: number, rotation: number, energy: number) => {
    sprite.position.set(x, y); sprite.rotation = rotation;
    sprite.scale.set((1 + 0.05 * energy) / DUMMY_RASTER, (1 - 0.06 * energy) / DUMMY_RASTER);
  };
  function placeDummy() {
    if (!dummy || !dummyOn) return;
    const t = handle ? handle.elapsedMs : 0;
    const cp = handle ? handle.pose('caster', casterPose) : null, tp = handle ? handle.pose('target', targetPose) : null;
    // caster
    const cLift = cp && cp.lift > 0 ? cp.lift : 0, cShown = !cp || cp.visible;
    dummy.rig.root.visible = dummy.casterDecal.visible = cShown;
    dummy.rig.setFacing(aimDeg + (cp && cp.facing < 0 ? 180 : 0));
    dummy.rig.update(FROM.x + (cp ? cp.x : 0), FROM.y + (cp ? cp.y : 0), cLift, t);
    dummy.casterDecal.position.set(FROM.x + (cp ? cp.x : 0), FROM.y + (cp ? cp.y : 0)); // the decal stays on the ground and shrinks as the body lifts
    dummy.casterDecal.scale.set(1 / (1 + cLift / 48));
    // target: every hit cue kicks it and the kick dies away; the sum is a function of time alone, so a scrub shows the same rocking
    let energy = 0, rock = 0;
    for (let i = 0; i < hits.length; i++) {
      const dt = t - hits[i];
      if (dt < 0) break;
      if (dt > 900) continue;
      energy += Math.exp(-dt / 170); rock += Math.sin(dt / 52) * Math.exp(-dt / 190);
    }
    energy = Math.min(energy, 1.2); rock = Math.max(-1.5, Math.min(1.5, rock));
    const lift = tp && tp.lift > 0 ? tp.lift : 0, x = TO.x + (tp ? tp.x : 0), y = TO.y + (tp ? tp.y : 0);
    const shown = !tp || tp.visible, along = AIM_COS();
    dummy.target.visible = dummy.targetFlash.visible = dummy.targetDecal.visible = shown;
    // rocks away from the caster along the screen's horizontal; a straight up or down hit only squashes it
    rock3(dummy.target, x + along * 5 * rock, y - lift, along * 0.1 * rock, energy);
    rock3(dummy.targetFlash, x + along * 5 * rock, y - lift, along * 0.1 * rock, energy);
    dummy.targetFlash.alpha = Math.min(0.8, energy * 0.6);
    dummy.targetDecal.position.set(x, y);
    dummy.targetDecal.scale.set(1 / (1 + lift / 48));
  }

  // One closure for the life of the engine: the loop itself allocates nothing per frame.
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = last ? Math.min(now - last, 100) : 0;
    last = now;
    if (playing && handle) { player.update(dt * speed); dirty = true; }
    if (!dirty) return;
    dirty = false;
    placeDummy();
    app.render();
    if (!handle) return;
    const i = Math.min(frames - 1, ((handle.elapsedMs * fps) / 1000) | 0);
    if (i !== frame) { frame = i; engine.onFrame(i); }
  };

  const engine: Engine = {
    onFrame: () => {},
    setAim(deg) {
      // An effect without baked directions only mirrors, so its stations stay on the base aim.
      aimDeg = baked.length > 1 ? deg : 0;
      aimStations(aimDeg);
      drawBackdrop();
    },
    async load(variant: Variant): Promise<Loaded> {
      handle?.stop(); handle = null;
      // The bake nearest this aim, and whether the cast plays it mirrored (left-facing casts do).
      const { direction, mirror } = packDirection(FROM, TO, SQUASH, baked);
      const file = packFile(preview, variant, direction);
      if (loadedId !== preview.id || loadedDir !== direction || loadedVariant !== variant) {
        // Never two bakes resident: the old one leaves the GPU before the new one is fetched, so peak VRAM stays one pack's.
        if (loadedId) player.unload(loadedId);
        loadedId = null;
        await player.load(file.url);
        loadedId = preview.id; loadedDir = direction; loadedVariant = variant;
      }
      const m = player.getManifest(preview.id)!;
      const resident = player.stats();
      // The effect's own timing drives the dummy: the cast starts at the windup cue and lands at the release (or buff / debuff) cue.
      let windup = 0, release = -1;
      const landed: number[] = [];
      for (const cue of m.cues) {
        if (cue.type === 'sound' && cue.id === 'windup') windup = cue.t;
        else if (cue.type === 'sound' && (cue.id === 'release' || cue.id === 'buff' || cue.id === 'debuff') && release < 0) release = cue.t;
        else if (cue.type === 'hit') landed.push(cue.t);
      }
      hits = Float32Array.from(landed.sort((a, z) => a - z));
      timeline = { move: moveFor(preview.category, preview.id), windup, release: release >= 0 ? release : windup + 250 };
      dummy?.rig.setTimeline(timeline);
      fps = m.fps; durationMs = m.durationMs; frames = m.frameCount;
      // Bounds of everything drawn in each frame, in pack pixels (layer frames are stored at their own scale).
      const minX = new Float32Array(frames).fill(Infinity), minY = new Float32Array(frames).fill(Infinity);
      const maxX = new Float32Array(frames).fill(-Infinity), maxY = new Float32Array(frames).fill(-Infinity);
      for (const layer of m.layers) {
        const k = 1 / (layer.scale ?? m.scale);
        layer.frames.forEach((f, i) => {
          if (!f) return;
          minX[i] = Math.min(minX[i], f[5]); minY[i] = Math.min(minY[i], f[6]);
          maxX[i] = Math.max(maxX[i], f[5] + f[3] * k); maxY[i] = Math.max(maxY[i], f[6] + f[4] * k);
        });
      }
      const total = (durationMs / 1000).toFixed(2);
      const loaded: Loaded = {
        frames,
        frameLabels: Array.from({ length: frames }, (_, i) => `${pad3(i + 1)} / ${frames} @ ${fps} FPS`),
        timeLabels: Array.from({ length: frames }, (_, i) => `${(i / fps).toFixed(2)} / ${total} s`),
        dimLabels: Array.from({ length: frames }, (_, i) => (maxX[i] > minX[i] ? `${Math.round(maxX[i] - minX[i])}×${Math.round(maxY[i] - minY[i])} px` : 'empty')),
        runtime: `pixijs-vfx ${runtimePkg.version} · PixiJS 8 · ${String((app.renderer as { name?: string }).name ?? 'gl').toUpperCase()}`,
        source: `${file.name} · ${(file.bytes / 1e6).toFixed(2)} MB`,
        vramBytes: resident.textureBytes, // decoded size of the one resident bake, measured by the runtime
        sheets: direction === 0 ? `${resident.sheets} WebP sheets ≤ ${preview.packs[variant].maxSheet}px` : `${resident.sheets} WebP sheets`,
        cast: baked.length > 1 ? `${compassOf(aimDeg)} · ${direction}° bake${mirror ? ', mirrored' : ''}` : `${compassOf(aimDeg)} · omni pack${mirror ? ', mirrored' : ''}`,
      };
      handle = play(); player.update(0); frame = -1; dirty = true;
      return loaded;
    },
    setPlaying(on) { playing = on; last = 0; },
    setSpeed(x) { speed = x; },
    seek(i) {
      const t = (Math.max(0, Math.min(frames - 1, i)) * 1000) / fps;
      if (handle && t >= handle.elapsedMs) player.update(t - handle.elapsedMs); // looping plays never end on their own
      else { handle?.stop(); handle = play(); player.update(t); }
      dirty = true;
    },
    setBackground(next) { bg = next; drawBackdrop(); },
    async setDummy(on) {
      dummyOn = on;
      if (on && !dummy) {
        const load = (dummyLoad ??= createDummy(s));
        const made = await load;
        if (load !== dummyLoad) return; // released while loading; release() destroys it
        dummy = made;
        dummy.rig.setTimeline(timeline);
      }
      if (dummy) s.decals.visible = s.actors.visible = dummyOn;
      drawBackdrop();
    },
    // Live GL textures. Pixi (>= 8.15) nulls a freed entry instead of deleting it, so count only live ones.
    gpuTextures: () => {
      const list = (app.renderer as unknown as { texture?: { managedTextures?: readonly unknown[] } }).texture?.managedTextures;
      if (!list) return -1;
      let n = 0;
      for (let i = 0; i < list.length; i++) if (list[i]) n++;
      return n;
    },
    start() { if (!raf) { last = 0; dirty = true; raf = requestAnimationFrame(tick); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    release() {
      handle?.stop(); handle = null;
      player.unload(preview.id); // also cancels a load still in flight, so a closed inspector never leaves a bake resident
      loadedId = null; loadedDir = 0; loadedVariant = null;
      // The dummy belongs to this inspector session: free its texture with the pack.
      const pending = dummyLoad;
      dummyLoad = null; dummyOn = false;
      if (dummy) { destroyDummy(dummy); dummy = null; } else void pending?.then(destroyDummy, () => {});
      player.update(0); app.render();
    },
  };
  drawBackdrop();
  return engine;
}
