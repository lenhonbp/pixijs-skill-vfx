// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Skill recipe (`lenhon-skill/1`): the metadata a skill is spawned from, its validator and its compiler.
// A recipe is plain JSON (or the manifest of an LVFX `.vfxb` container, see vfxb.ts). `compileRecipe` turns it into flat
// typed arrays once, at load; `SkillRuntime` (runtime.ts) plays any compiled recipe with no per-skill code.
// Architecture and the five xianxia recipes: docs/studio/skill-factory.md. Rule ids (HR-*) are the factory rulebook,
// pixijs-vfx-factory docs/HYBRID_VFX_RULEBOOK.md. This file has no Pixi import: it is tested in plain Node.

import { VRAM_BUDGET_BYTES } from '../core/budget.js';

export const SKILL_FORMAT = 'lenhon-skill';
export const SKILL_VERSION = 1;
/** Five beats in order (HR-6.14). `hold` is the hit-stop. */
export const BEATS = ['telegraph', 'release', 'hold', 'impact', 'dissipate'] as const;
export type Beat = typeof BEATS[number];
export const BEAT_TELEGRAPH = 0, BEAT_RELEASE = 1, BEAT_HOLD = 2, BEAT_IMPACT = 3, BEAT_DISSIPATE = 4;
/** Hit-stop bands in ms (HR-3.11). 250 ms is a hard ceiling. */
export const HIT_STOP_BANDS = { light: [40, 60], heavy: [80, 110], ultimate: [120, 250] } as const;
export type Tier = keyof typeof HIT_STOP_BANDS;
/** Camera shake limits (HR-3.8). */
export const SHAKE_MAX_PX = 12, SHAKE_MIN_DECAY_MS = 120, SHAKE_MAX_DECAY_MS = 350;
/** Studio VRAM limit: decoded RGBA8 bytes of one pack / resident direction, strictly below (gates.md Gate 2a, HR-4.6). */
export const VRAM_LIMIT_BYTES = VRAM_BUDGET_BYTES;
/**
 * Per-pack VRAM ceilings by class, decoded RGBA8 bytes, at most (Founder & CTO 2026-12-11,
 * docs/studio/asset-handoff-spec.md section 1). `climax` is Vạn Kiếm Trảm Ma v3 and the studio's đại chiêu packs; every
 * other skill pack is `standard`. The class is decided in the preflight spec, not by the hit-stop `tier`.
 */
export const VRAM_CEILING_BYTES = { standard: 22_000_000, climax: 26_000_000 } as const;
export type VramClass = keyof typeof VRAM_CEILING_BYTES;
export const VRAM_CLASSES = Object.keys(VRAM_CEILING_BYTES) as VramClass[];
/** Vạn Kiếm Trảm Ma v3 is not a recipe (van-kiem.ts); its pack is held to the climax ceiling. */
export const VAN_KIEM_VRAM_CLASS: VramClass = 'climax';
/** Largest atlas page edge (docs/pack-format.md). */
export const MAX_PAGE_PX = 2048;
/** A15 Safari submit-after-output residual (sfx-pool.ts, HR-6.11 to HR-6.13). */
export const A15_SUBMIT_AFTER_OUTPUT_MS = 19.44;
/** Iso ground squash 1/sqrt(3) (HR-2.2, docs/iso-map-contract.md). */
export const GROUND_SQUASH = 0.5773502691896258;
export const ELEMENTS = ['hoa', 'kim', 'moc', 'tho', 'thuy', 'bang', 'loi', 'phong', 'custom'] as const;
export const HEADINGS = 8;
/** Concurrent casts a runtime may hold (fixed at construction, HR-3.14). */
export const MAX_CASTS = 16;

/** Where a module draws (HR-6.9): ground under the actors, at a body socket over them, or a screen overlay. */
export const LAYERS = ['Ground_Decal', 'Actor_Socket', 'Screen_FX'] as const;
export type Layer = typeof LAYERS[number];
export const LAYER_GROUND = 0, LAYER_BODY = 1, LAYER_SCREEN = 2;
/** Points a module is placed at. `path_head` is the release trajectory's head (snapped to the contact at contact). */
export const SOCKETS = ['caster_feet', 'caster_chest', 'target_feet', 'target_chest', 'viewport_center', 'path_head', 'sky_above_target'] as const;
export type Socket = typeof SOCKETS[number];
export const SOCKET_CASTER_FEET = 0, SOCKET_CASTER_CHEST = 1, SOCKET_TARGET_FEET = 2, SOCKET_TARGET_CHEST = 3,
  SOCKET_VIEWPORT = 4, SOCKET_PATH_HEAD = 5, SOCKET_SKY = 6;
/** Procedural modules (Devin) and the baked one (Dot). */
export const MODULE_TYPES = ['particles', 'ribbon', 'bolt', 'ring', 'flash', 'flipbook'] as const;
export type ModuleType = typeof MODULE_TYPES[number];
export const MOD_PARTICLES = 0, MOD_RIBBON = 1, MOD_BOLT = 2, MOD_RING = 3, MOD_FLASH = 4, MOD_FLIPBOOK = 5;
/** Modules drawn as meshes (vertices rebuilt in place); the rest are SpriteTable rows. */
export const MESH_MODULES: readonly ModuleType[] = ['ribbon', 'bolt', 'ring'];
export const PATH_KINDS = ['instant-beam', 'homing-bezier', 'ballistic', 'orbital'] as const;
/** burst: radial out (or in, with radius from > to); orbit: around the socket; rise / fall: height-led; fixed: placed once. */
export const MOTIONS = ['burst', 'orbit', 'rise', 'fall', 'fixed'] as const;
export const EASES = ['linear', 'quad', 'cubic', 'back'] as const;
export const ROTATE = ['none', 'heading', 'radial', 'spin', 'velocity'] as const;
/** Baked kinds that only spawn on Impact or Dissipate (HR-4.2). */
export const IMPACT_KINDS = ['impact-burst', 'climax-burst', 'shockwave', 'ground-decal', 'smoke', 'lingering-burn', 'debris'];
export const BAKED_KINDS = [...IMPACT_KINDS, 'weapon-model', 'aura-loop', 'socket-loop', 'charge-sigil'];
/** Audio cue events: beat starts, the gameplay contact, and the cast end. */
export const CUE_EVENTS = ['telegraph', 'release', 'contact', 'impact', 'dissipate', 'end'] as const;
/** Per-module ceilings that keep every pool small enough for 8 concurrent casts on the A15. */
export const MAX_PARTICLES = 64, MAX_RIBBON_POINTS = 48, MAX_BOLT_DEPTH = 6, MAX_BOLT_BRANCHES = 4, MAX_RING_SEGMENTS = 96,
  MAX_FLIPBOOK_FRAMES = 96;

// ---------- recipe JSON ----------

export interface SkillRecipe {
  format: typeof SKILL_FORMAT; version: typeof SKILL_VERSION;
  id: string;
  name: { vi: string; en?: string };
  element: typeof ELEMENTS[number];
  tier: Tier;
  /** Beat lengths in ms; `hold` must equal `hitStopMs`. `release` may be 0 only for an `instant-beam` path. */
  beats: Record<Beat, number>;
  hitStopMs: number;
  /** Camera shake (HR-3.8, HR-3.9): starts when the freeze releases, amplitude in px at scale 1. */
  shake: { ampPx: number; decayMs: number; ease: 'quad' | 'cubic'; freqX?: number; freqY?: number; ratioY?: number };
  /** The release trajectory (HR-6.3). Its head is the `path_head` socket. */
  path: { kind: typeof PATH_KINDS[number]; apexPx?: number; bendPx?: number; radiusPx?: number; turns?: number; launchHeightPx?: number };
  /** Concurrent casts the runtime is built for. */
  casts: number;
  /** Height of the sky point above the target for `sky_above_target`, px at scale 1. */
  skyPx?: number;
  modules: ModuleSpec[];
  audio?: { cues: CueSpec[] };
  /** Decoded VRAM plan of the skill's pack (one resident direction). `class` picks the ceiling (VRAM_CEILING_BYTES);
   *  `budgetBytes` is at or below that ceiling. */
  vram: { class: VramClass; budgetBytes: number; pages: { id: string; width: number; height: number; mipmaps?: boolean }[] };
  /** Free text for humans (design notes, provenance); never read by the runtime. */
  notes?: string[];
  [extension: string]: unknown;
}

export interface CueSpec {
  /** Sound id in the skill's `lenhon-sfx/1` manifest. */
  id: string;
  event: typeof CUE_EVENTS[number];
  /** Visual offset from the event on the hit-stopped clock, ms (may be negative). */
  offsetMs?: number;
  /** Position of the sound's transient in its file, ms (the manifest's `sync_anchor_ms`). */
  syncAnchorMs: number;
}

interface ModuleBase {
  id: string;
  type: ModuleType;
  owner: 'devin' | 'dot';
  layer: Layer;
  /** Beat the module starts in, and its start and length on the animation clock, ms. */
  beat: Beat;
  startMs?: number;
  durationMs: number;
  /** `anim` (default) freezes during the hit-stop; `cast` keeps running (contact flashes, freeze-time light). */
  clock?: 'anim' | 'cast';
  socket: Socket;
  /** Offset from the socket: along the heading, across it (world px, ground plane) and height (screen px). */
  offset?: [number, number, number];
  /** Fade in and out as fractions of the duration. */
  fadeIn?: number; fadeOut?: number;
  alpha?: number;
  blend?: 'add' | 'normal';
  /** Multiplies the texture colour (0xRRGGBB); default white. */
  tint?: number;
  /** Hidden on a whiff (no admitted contact, HR-6.15). Default: true for modules from the hold beat on. */
  onHit?: boolean;
}
export interface ParticlesSpec extends ModuleBase {
  type: 'particles';
  cells: string[]; count: number; motion: typeof MOTIONS[number];
  radiusPx: [number, number]; heightPx?: [number, number]; arcPx?: number;
  /** Angular spread around the heading in degrees (360: full circle). */
  spreadDeg?: number; turns?: number;
  scale: [number, number]; ease?: typeof EASES[number]; rotate?: typeof ROTATE[number]; spinTurns?: number;
  /** Per-particle start delay as a fraction of the duration, spread over the count. */
  stagger?: number; jitter?: number; fps?: number;
  /** Ground-plane particles (decals, rings of shards) take the iso squash on their y scale. */
  ground?: boolean;
}
export interface RibbonSpec extends ModuleBase {
  type: 'ribbon'; points: number; widthPx: number; source: 'path' | 'orbit';
  /** Mesh texture cell (a soft strip from Dot); default: the runtime's procedural ribbon gradient. */
  cell?: string;
  radiusPx?: number; turns?: number; heightPx?: [number, number]; phaseDeg?: number; tint?: number;
}
export interface BoltSpec extends ModuleBase {
  type: 'bolt'; cell?: string; to: Socket; depth: number; roughPx: number; widthPx: number; branches: number; flickerMs: number; tint?: number;
}
export interface RingSpec extends ModuleBase {
  type: 'ring'; segments: number; radiusPx: [number, number]; thicknessPx: [number, number]; ease?: typeof EASES[number];
  plane?: 'ground' | 'screen'; tint?: number; cell?: string;
}
export interface FlashSpec extends ModuleBase { type: 'flash'; peak: number; tint?: number }
export interface FlipbookSpec extends ModuleBase {
  type: 'flipbook'; kind: string; source: 'dot' | 'blender-cycles';
  /** Cell names in play order; `{dir}` is replaced by the heading (000, 045, ... 315) for directional bakes. */
  cells: string[]; fps: number; loop?: boolean; scale?: number; rotate?: 'none' | 'heading';
  alphaClip: true;
}
export type ModuleSpec = ParticlesSpec | RibbonSpec | BoltSpec | RingSpec | FlashSpec | FlipbookSpec;

// ---------- validation ----------

/** A recipe error: `code` is stable (SKF-*), for tests and the preflight report. */
export class RecipeError extends Error {
  constructor(readonly code: string, message: string) { super(`${code}: ${message}`); }
}
export interface RecipeIssue { code: string; message: string }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);

/** Decoded bytes of the recipe's VRAM plan: width × height × 4 per page, × 4/3 with mips (HR-4.6 counts mip levels). */
export function decodedBytes(pages: SkillRecipe['vram']['pages']): number {
  let total = 0;
  for (const p of pages) { const base = p.width * p.height * 4; total += p.mipmaps ? Math.ceil(base * 4 / 3) : base; }
  return total;
}

/** Every rule a recipe breaks, in a stable order. An empty list means the recipe compiles. */
export function checkRecipe(r: SkillRecipe): RecipeIssue[] {
  const out: RecipeIssue[] = [], fail = (code: string, message: string) => { out.push({ code, message }); };
  if (!r || typeof r !== 'object') { fail('SKF-001', 'recipe must be an object'); return out; }
  if (r.format !== SKILL_FORMAT || r.version !== SKILL_VERSION) fail('SKF-001', `format must be ${SKILL_FORMAT} version ${SKILL_VERSION}`);
  if (typeof r.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r.id)) fail('SKF-002', 'id must be kebab-case ascii');
  if (!r.name || typeof r.name.vi !== 'string' || !r.name.vi) fail('SKF-003', 'name.vi is required');
  if (!ELEMENTS.includes(r.element)) fail('SKF-004', `element must be one of ${ELEMENTS.join(', ')}`);
  const band = HIT_STOP_BANDS[r.tier];
  if (!band) fail('SKF-010', 'tier must be light, heavy or ultimate');
  // Beats (HR-6.14) and the hit-stop (HR-3.11).
  const b = r.beats ?? ({} as Record<Beat, number>);
  for (const beat of BEATS) {
    const ms = b[beat];
    const zeroOk = beat === 'release' && r.path?.kind === 'instant-beam';
    if (!isNum(ms) || ms < 0 || (ms === 0 && !zeroOk)) fail('SKF-011', `beats.${beat} must be > 0 ms${beat === 'release' ? ' (0 only for an instant-beam path)' : ''}`);
  }
  if (!isNum(r.hitStopMs)) fail('SKF-012', 'hitStopMs is required');
  else {
    if (band && (r.hitStopMs < band[0] || r.hitStopMs > band[1])) fail('SKF-012', `hitStopMs ${r.hitStopMs} is outside the ${r.tier} band ${band[0]}-${band[1]} ms (HR-3.11)`);
    if (b.hold !== r.hitStopMs) fail('SKF-013', 'beats.hold must equal hitStopMs (HR-6.14)');
  }
  // Shake (HR-3.8).
  const s = r.shake;
  if (!s || !isNum(s.ampPx) || s.ampPx < 0 || s.ampPx > SHAKE_MAX_PX) fail('SKF-020', `shake.ampPx must be within 0-${SHAKE_MAX_PX} px (HR-3.8)`);
  if (!s || !isNum(s.decayMs) || s.decayMs < SHAKE_MIN_DECAY_MS || s.decayMs > SHAKE_MAX_DECAY_MS) fail('SKF-021', `shake.decayMs must be within ${SHAKE_MIN_DECAY_MS}-${SHAKE_MAX_DECAY_MS} ms (HR-3.8)`);
  if (!s || (s.ease !== 'quad' && s.ease !== 'cubic')) fail('SKF-022', 'shake.ease must be quad or cubic (easeOutQuad / easeOutCubic, HR-3.8)');
  if (s && b.impact > 0 && isNum(s.decayMs) && s.decayMs > b.impact + b.dissipate) fail('SKF-023', 'shake outlasts the cast');
  // Path (HR-6.3).
  if (!r.path || !PATH_KINDS.includes(r.path.kind)) fail('SKF-030', `path.kind must be one of ${PATH_KINDS.join(', ')}`);
  else if (r.path.kind === 'orbital' && !(isNum(r.path.radiusPx) && r.path.radiusPx > 0)) fail('SKF-031', 'an orbital path needs radiusPx > 0');
  if (!Number.isSafeInteger(r.casts) || r.casts < 1 || r.casts > MAX_CASTS) fail('SKF-040', `casts must be an integer within 1-${MAX_CASTS}`);
  // VRAM (Gate 2a, HR-4.6/4.7).
  const v = r.vram;
  if (!v || !Array.isArray(v.pages) || !v.pages.length) fail('SKF-050', 'vram.pages must list the pack pages');
  else {
    for (const p of v.pages) if (!Number.isSafeInteger(p.width) || !Number.isSafeInteger(p.height) || p.width < 1 || p.height < 1 || p.width > MAX_PAGE_PX || p.height > MAX_PAGE_PX)
      fail('SKF-051', `page ${p.id} must be 1-${MAX_PAGE_PX} px per edge`);
    const bytes = decodedBytes(v.pages);
    if (!(bytes < VRAM_LIMIT_BYTES)) fail('SKF-052', `decoded VRAM ${bytes} B is not below ${VRAM_LIMIT_BYTES} B (Gate 2a)`);
    const ceiling = VRAM_CLASSES.includes(v.class) ? VRAM_CEILING_BYTES[v.class] : null;
    if (ceiling === null) fail('SKF-055', `vram.class must be ${VRAM_CLASSES.join(' or ')} (standard ${VRAM_CEILING_BYTES.standard} B, climax ${VRAM_CEILING_BYTES.climax} B)`);
    else if (bytes > ceiling) fail('SKF-055', `decoded VRAM ${bytes} B is above the ${v.class} ceiling ${ceiling} B`);
    if (!isNum(v.budgetBytes) || !(v.budgetBytes < VRAM_LIMIT_BYTES) || (ceiling !== null && v.budgetBytes > ceiling))
      fail('SKF-053', `vram.budgetBytes must be at or below the ${v.class} ceiling ${ceiling ?? '(unknown class)'} B`);
    else if (bytes > v.budgetBytes) fail('SKF-054', `decoded VRAM ${bytes} B exceeds the skill budget ${v.budgetBytes} B`);
  }
  // Modules.
  const ids = new Set<string>();
  if (!Array.isArray(r.modules) || !r.modules.length) fail('SKF-060', 'modules must not be empty');
  for (const m of r.modules ?? []) {
    const at = `module ${m?.id}`;
    if (typeof m?.id !== 'string' || ids.has(m.id)) fail('SKF-061', `${at}: id must be unique`);
    ids.add(m?.id);
    if (!MODULE_TYPES.includes(m?.type)) { fail('SKF-062', `${at}: type must be one of ${MODULE_TYPES.join(', ')}`); continue; }
    if (!LAYERS.includes(m.layer)) fail('SKF-063', `${at}: layer must be one of ${LAYERS.join(', ')}`);
    if (!BEATS.includes(m.beat)) fail('SKF-064', `${at}: beat must be one of ${BEATS.join(', ')}`);
    if (!SOCKETS.includes(m.socket)) fail('SKF-065', `${at}: socket must be one of ${SOCKETS.join(', ')}`);
    if (!isNum(m.durationMs) || m.durationMs <= 0) fail('SKF-066', `${at}: durationMs must be > 0`);
    if (m.startMs !== undefined && !isNum(m.startMs)) fail('SKF-066', `${at}: startMs must be a number`);
    const expect = m.type === 'flipbook' ? 'dot' : 'devin';
    if (m.owner !== expect) fail('SKF-067', `${at}: ${m.type} is owned by ${expect} (HR-1.1, HR-1.2)`);
    if (m.layer === 'Ground_Decal' && m.socket !== 'caster_feet' && m.socket !== 'target_feet') fail('SKF-068', `${at}: Ground_Decal needs a feet socket (HR-6.9)`);
    if (m.layer === 'Screen_FX' && m.type === 'flipbook' && m.socket !== 'viewport_center') fail('SKF-068', `${at}: a baked Screen_FX sprite has no body socket (HR-6.9)`);
    if (m.beat === 'hold' && m.clock !== 'cast') fail('SKF-069', `${at}: a hold-beat module needs clock "cast" (the animation clock is frozen)`);
    for (const f of ['fadeIn', 'fadeOut'] as const) if (m[f] !== undefined && !(isNum(m[f]) && m[f]! >= 0 && m[f]! <= 1)) fail('SKF-070', `${at}: ${f} must be 0-1`);
    if (m.fadeIn !== undefined && m.fadeOut !== undefined && m.fadeIn + m.fadeOut > 1) fail('SKF-070', `${at}: fadeIn + fadeOut must be <= 1`);
    switch (m.type) {
      case 'particles':
        if (!Number.isSafeInteger(m.count) || m.count < 1 || m.count > MAX_PARTICLES) fail('SKF-080', `${at}: count must be 1-${MAX_PARTICLES}`);
        if (!MOTIONS.includes(m.motion)) fail('SKF-081', `${at}: motion must be one of ${MOTIONS.join(', ')}`);
        if (!pair(m.radiusPx) || !pair(m.scale) || (m.heightPx !== undefined && !pair(m.heightPx))) fail('SKF-082', `${at}: radiusPx, scale (and heightPx) are [from, to] pairs`);
        if (!Array.isArray(m.cells) || !m.cells.length) fail('SKF-083', `${at}: cells must not be empty`);
        break;
      case 'ribbon':
        if (!Number.isSafeInteger(m.points) || m.points < 2 || m.points > MAX_RIBBON_POINTS) fail('SKF-084', `${at}: points must be 2-${MAX_RIBBON_POINTS}`);
        if (m.blend !== 'add') fail('SKF-085', `${at}: ribbon glow blends additively (HR-3.2)`);
        if (m.source === 'orbit' && !(isNum(m.radiusPx) && m.radiusPx > 0)) fail('SKF-086', `${at}: an orbit ribbon needs radiusPx`);
        if (m.source !== 'path' && m.source !== 'orbit') fail('SKF-086', `${at}: source must be path or orbit`);
        break;
      case 'bolt':
        if (!Number.isSafeInteger(m.depth) || m.depth < 1 || m.depth > MAX_BOLT_DEPTH) fail('SKF-087', `${at}: depth must be 1-${MAX_BOLT_DEPTH} (HR-3.7)`);
        if (!Number.isSafeInteger(m.branches) || m.branches < 0 || m.branches > MAX_BOLT_BRANCHES) fail('SKF-087', `${at}: branches must be 0-${MAX_BOLT_BRANCHES}`);
        if (!SOCKETS.includes(m.to)) fail('SKF-065', `${at}: to must be a socket`);
        if (!isNum(m.flickerMs) || m.flickerMs < 16) fail('SKF-088', `${at}: flickerMs must be >= 16`);
        break;
      case 'ring':
        if (!Number.isSafeInteger(m.segments) || m.segments < 8 || m.segments > MAX_RING_SEGMENTS) fail('SKF-089', `${at}: segments must be 8-${MAX_RING_SEGMENTS}`);
        if (!pair(m.radiusPx) || !pair(m.thicknessPx)) fail('SKF-082', `${at}: radiusPx and thicknessPx are [from, to] pairs`);
        if (m.plane !== 'screen' && m.layer === 'Screen_FX') fail('SKF-090', `${at}: a ground ring draws on the ground or at a body socket`);
        break;
      case 'flash':
        if (!(isNum(m.peak) && m.peak > 0 && m.peak <= 1)) fail('SKF-091', `${at}: peak must be within (0, 1]`);
        if (m.layer !== 'Screen_FX' || m.socket !== 'viewport_center') fail('SKF-091', `${at}: a flash is a Screen_FX overlay at viewport_center`);
        break;
      case 'flipbook':
        if (!Array.isArray(m.cells) || !m.cells.length || m.cells.length > MAX_FLIPBOOK_FRAMES) fail('SKF-092', `${at}: cells must list 1-${MAX_FLIPBOOK_FRAMES} frames`);
        if (!(isNum(m.fps) && m.fps > 0 && m.fps <= 60)) fail('SKF-093', `${at}: fps must be within (0, 60]`);
        if (m.alphaClip !== true) fail('SKF-094', `${at}: baked frames must be alpha-clipped (HR-4.3)`);
        if (!BAKED_KINDS.includes(m.kind)) fail('SKF-095', `${at}: kind must be one of ${BAKED_KINDS.join(', ')}`);
        if (IMPACT_KINDS.includes(m.kind) && m.beat !== 'impact' && m.beat !== 'dissipate') fail('SKF-096', `${at}: ${m.kind} spawns only on impact or dissipate (HR-4.2)`);
        if (m.kind === 'ground-decal' && m.layer !== 'Ground_Decal') fail('SKF-097', `${at}: a ground decal draws on Ground_Decal (HR-6.10)`);
        if (m.source !== 'dot' && m.source !== 'blender-cycles') fail('SKF-098', `${at}: source must be dot or blender-cycles (HR-4.1)`);
        break;
    }
  }
  const procedural = (r.modules ?? []).filter(m => m && m.type !== 'flipbook').length, baked = (r.modules ?? []).filter(m => m?.type === 'flipbook').length;
  if (Array.isArray(r.modules) && r.modules.length && (!procedural || !baked)) fail('SKF-099', 'a hybrid skill has at least one procedural and one baked module (HR-1)');
  for (const c of r.audio?.cues ?? []) {
    if (typeof c.id !== 'string' || !CUE_EVENTS.includes(c.event)) fail('SKF-100', `audio cue ${c?.id}: event must be one of ${CUE_EVENTS.join(', ')}`);
    if (!isNum(c.syncAnchorMs) || c.syncAnchorMs < 0) fail('SKF-101', `audio cue ${c?.id}: syncAnchorMs must be >= 0`);
    if (c.offsetMs !== undefined && !isNum(c.offsetMs)) fail('SKF-101', `audio cue ${c?.id}: offsetMs must be a number`);
  }
  return out;
}

/** Throws the first issue of `checkRecipe`. */
export function validateRecipe(r: SkillRecipe): SkillRecipe {
  const issues = checkRecipe(r);
  if (issues.length) throw new RecipeError(issues[0].code, issues[0].message + (issues.length > 1 ? ` (+${issues.length - 1} more)` : ''));
  return r;
}

// ---------- compiled form ----------

/**
 * Module parameter block: P_STRIDE doubles per module, the same columns for every type (unused ones stay 0). Kernels read
 * these with integer offsets; no per-module object is touched per frame.
 */
export const P_START = 0, P_DURATION = 1, P_FADE_IN = 2, P_FADE_OUT = 3, P_ALPHA = 4, P_OFF_ALONG = 5, P_OFF_ACROSS = 6, P_OFF_Z = 7,
  P_R0 = 8, P_R1 = 9, P_Z0 = 10, P_Z1 = 11, P_S0 = 12, P_S1 = 13, P_SPREAD = 14, P_TURNS = 15, P_ARC = 16, P_STAGGER = 17,
  P_JITTER = 18, P_FPS = 19, P_SPIN = 20, P_W = 21, P_ROUGH = 22, P_FLICKER = 23, P_PEAK = 24, P_PHASE = 25, P_TH0 = 26, P_TH1 = 27;
export const P_STRIDE = 28;
/** Module integer block: I_STRIDE ints per module. */
export const I_TYPE = 0, I_LAYER = 1, I_BEAT = 2, I_SOCKET = 3, I_TO = 4, I_COUNT = 5, I_MOTION = 6, I_EASE = 7, I_ROTATE = 8,
  I_CLOCK_CAST = 9, I_ON_HIT = 10, I_FRAME0 = 11, I_FRAMES = 12, I_LOOP = 13, I_GROUND = 14, I_ROW0 = 15, I_ROWS = 16,
  I_MESH0 = 17, I_MESHES = 18, I_VERTS = 19, I_SOURCE_ORBIT = 20, I_DIRECTIONAL = 21, I_BRANCHES = 22, I_DEPTH = 23,
  I_ADD = 24, I_TINT = 25, I_SCREEN_PLANE = 26;
export const I_STRIDE = 27;

export interface CompiledSkill {
  recipe: SkillRecipe;
  id: string;
  moduleCount: number;
  ints: Int32Array;
  params: Float64Array;
  /** Animation-clock start of each beat (hold has length 0 on that clock); [5] is the animation end. */
  beatAnim: Float64Array;
  /** Nominal cast-clock start of each beat with a contact; [5] is the cast end. */
  beatCast: Float64Array;
  /** Nominal cast time of the contact (= hold start). */
  contactMs: number;
  hitStopMs: number;
  castMs: number;
  /** Frame names: `frameNames[f]`; per heading, a directional module's frame k is `frameTable[heading * frameNames.length + f]`. */
  frameNames: string[];
  frameTable: Int32Array;
  /** Rows per cast in each layer's sprite table, meshes per cast, and vertices per mesh of each module. */
  rowsPerCast: Int32Array;
  meshesPerCast: number;
  /** Shake: amp px, decay ms, cubic (1) or quad (0), x frequency, y frequency, y ratio. */
  shake: Float64Array;
  path: Float64Array;
  pathKind: number;
  skyPx: number;
  cueIds: string[];
  /** Per cue: event index, offset ms, sync anchor ms. */
  cues: Float64Array;
  decodedBytes: number;
  castsCapacity: number;
}

const DIRS = ['000', '045', '090', '135', '180', '225', '270', '315'];
const idx = <T extends readonly string[]>(list: T, v: string | undefined, d = 0) => { const i = list.indexOf(v as T[number]); return i < 0 ? d : i; };

/** Validates and compiles a recipe into the flat form the runtime plays. Runs once, at load. */
export function compileRecipe(recipe: SkillRecipe): CompiledSkill {
  validateRecipe(recipe);
  const mods = recipe.modules, n = mods.length, ints = new Int32Array(n * I_STRIDE), params = new Float64Array(n * P_STRIDE);
  const b = recipe.beats, beatAnim = new Float64Array(6), beatCast = new Float64Array(6);
  beatAnim[0] = 0; beatAnim[1] = b.telegraph; beatAnim[2] = b.telegraph + b.release; beatAnim[3] = beatAnim[2];
  beatAnim[4] = beatAnim[3] + b.impact; beatAnim[5] = beatAnim[4] + b.dissipate;
  beatCast[0] = 0; beatCast[1] = b.telegraph; beatCast[2] = b.telegraph + b.release; beatCast[3] = beatCast[2] + recipe.hitStopMs;
  beatCast[4] = beatCast[3] + b.impact; beatCast[5] = beatCast[4] + b.dissipate;
  const frameNames: string[] = [], rowsPerCast = new Int32Array(3);
  const directional: number[][] = [];
  let meshes = 0;
  for (let i = 0; i < n; i++) {
    const m = mods[i], I = i * I_STRIDE, P = i * P_STRIDE, type = MODULE_TYPES.indexOf(m.type), layer = LAYERS.indexOf(m.layer);
    ints[I + I_TYPE] = type; ints[I + I_LAYER] = layer; ints[I + I_BEAT] = BEATS.indexOf(m.beat); ints[I + I_SOCKET] = SOCKETS.indexOf(m.socket);
    ints[I + I_CLOCK_CAST] = m.clock === 'cast' ? 1 : 0;
    ints[I + I_ON_HIT] = (m.onHit ?? BEATS.indexOf(m.beat) >= BEAT_HOLD) ? 1 : 0;
    ints[I + I_ADD] = (m.blend ?? (m.type === 'flipbook' ? 'normal' : 'add')) === 'add' ? 1 : 0;
    // Start on the clock the module runs on. A cast-clock module in the hold beat starts at the contact.
    // (On the animation clock the hold beat has length 0, so beatAnim[hold] = beatAnim[impact] = the contact.)
    const beatStart = m.clock === 'cast' ? beatCast[BEATS.indexOf(m.beat)] : beatAnim[BEATS.indexOf(m.beat)];
    params[P + P_START] = beatStart + (m.startMs ?? 0); params[P + P_DURATION] = m.durationMs;
    params[P + P_FADE_IN] = m.fadeIn ?? 0; params[P + P_FADE_OUT] = m.fadeOut ?? 0.3; params[P + P_ALPHA] = m.alpha ?? 1;
    const off = m.offset ?? [0, 0, 0];
    params[P + P_OFF_ALONG] = off[0]; params[P + P_OFF_ACROSS] = off[1]; params[P + P_OFF_Z] = off[2];
    const tint = (m as { tint?: number }).tint;
    ints[I + I_TINT] = typeof tint === 'number' ? tint : 0xffffff;
    switch (m.type) {
      case 'particles': {
        ints[I + I_COUNT] = m.count; ints[I + I_MOTION] = idx(MOTIONS, m.motion); ints[I + I_EASE] = idx(EASES, m.ease, 2);
        ints[I + I_ROTATE] = idx(ROTATE, m.rotate); ints[I + I_GROUND] = m.ground ? 1 : 0;
        params[P + P_R0] = m.radiusPx[0]; params[P + P_R1] = m.radiusPx[1];
        params[P + P_Z0] = m.heightPx?.[0] ?? 0; params[P + P_Z1] = m.heightPx?.[1] ?? 0;
        params[P + P_S0] = m.scale[0]; params[P + P_S1] = m.scale[1]; params[P + P_SPREAD] = (m.spreadDeg ?? 360) * Math.PI / 180;
        params[P + P_TURNS] = m.turns ?? 0; params[P + P_ARC] = m.arcPx ?? 0; params[P + P_STAGGER] = m.stagger ?? 0;
        params[P + P_JITTER] = m.jitter ?? 0; params[P + P_FPS] = m.fps ?? 0; params[P + P_SPIN] = (m.spinTurns ?? 0) * Math.PI * 2;
        ints[I + I_FRAME0] = frameNames.length; ints[I + I_FRAMES] = m.cells.length;
        for (const c of m.cells) frameNames.push(c);
        ints[I + I_ROW0] = rowsPerCast[layer]; ints[I + I_ROWS] = m.count; rowsPerCast[layer] += m.count;
        break;
      }
      case 'flipbook': {
        params[P + P_FPS] = m.fps; params[P + P_S0] = params[P + P_S1] = m.scale ?? 1;
        ints[I + I_LOOP] = m.loop ? 1 : 0; ints[I + I_ROTATE] = m.rotate === 'heading' ? 1 : 0;
        const dir = m.cells.some(c => c.includes('{dir}'));
        ints[I + I_DIRECTIONAL] = dir ? 1 : 0;
        ints[I + I_FRAME0] = frameNames.length; ints[I + I_FRAMES] = m.cells.length;
        // Directional cells: one block of `cells.length` frames per heading, heading-major after the base block.
        const base = m.cells.map(c => c.replace('{dir}', DIRS[0]));
        for (const c of base) frameNames.push(c);
        if (dir) directional.push([i, ...DIRS.slice(1).map(d => { const at = frameNames.length; for (const c of m.cells) frameNames.push(c.replace('{dir}', d)); return at; })]);
        ints[I + I_ROW0] = rowsPerCast[layer]; ints[I + I_ROWS] = 1; rowsPerCast[layer] += 1;
        break;
      }
      case 'flash':
        params[P + P_PEAK] = m.peak; ints[I + I_ROW0] = rowsPerCast[layer]; ints[I + I_ROWS] = 1; rowsPerCast[layer] += 1;
        break;
      case 'ribbon':
        ints[I + I_COUNT] = m.points; ints[I + I_SOURCE_ORBIT] = m.source === 'orbit' ? 1 : 0; params[P + P_W] = m.widthPx;
        params[P + P_R0] = params[P + P_R1] = m.radiusPx ?? 0; params[P + P_TURNS] = m.turns ?? 1;
        params[P + P_Z0] = m.heightPx?.[0] ?? 0; params[P + P_Z1] = m.heightPx?.[1] ?? 0; params[P + P_PHASE] = (m.phaseDeg ?? 0) * Math.PI / 180;
        ints[I + I_MESH0] = meshes; ints[I + I_MESHES] = 1; ints[I + I_VERTS] = m.points * 2; meshes += 1;
        break;
      case 'bolt': {
        ints[I + I_TO] = SOCKETS.indexOf(m.to); ints[I + I_DEPTH] = m.depth; ints[I + I_BRANCHES] = m.branches;
        params[P + P_W] = m.widthPx; params[P + P_ROUGH] = m.roughPx; params[P + P_FLICKER] = m.flickerMs;
        ints[I + I_COUNT] = (1 << m.depth) + 1; // points of the main strike
        ints[I + I_MESH0] = meshes; ints[I + I_MESHES] = 1 + m.branches; ints[I + I_VERTS] = ints[I + I_COUNT] * 2; meshes += 1 + m.branches;
        break;
      }
      case 'ring':
        ints[I + I_COUNT] = m.segments; ints[I + I_EASE] = idx(EASES, m.ease, 2); ints[I + I_SCREEN_PLANE] = m.plane === 'screen' ? 1 : 0;
        params[P + P_R0] = m.radiusPx[0]; params[P + P_R1] = m.radiusPx[1]; params[P + P_TH0] = m.thicknessPx[0]; params[P + P_TH1] = m.thicknessPx[1];
        ints[I + I_MESH0] = meshes; ints[I + I_MESHES] = 1; ints[I + I_VERTS] = (m.segments + 1) * 2; meshes += 1;
        break;
    }
  }
  // Frame table: heading-major copy of the frame indices, with directional modules' blocks swapped per heading.
  const nf = frameNames.length, frameTable = new Int32Array(HEADINGS * nf);
  for (let h = 0; h < HEADINGS; h++) for (let f = 0; f < nf; f++) frameTable[h * nf + f] = f;
  for (const [mi, ...starts] of directional) {
    const I = mi * I_STRIDE, f0 = ints[I + I_FRAME0], len = ints[I + I_FRAMES];
    for (let h = 1; h < HEADINGS; h++) for (let k = 0; k < len; k++) frameTable[h * nf + f0 + k] = starts[h - 1] + k;
  }
  const s = recipe.shake;
  const shake = Float64Array.of(s.ampPx, s.decayMs, s.ease === 'cubic' ? 1 : 0, s.freqX ?? 0.11, s.freqY ?? 0.137, s.ratioY ?? 0.6);
  const p = recipe.path;
  const path = Float64Array.of(p.apexPx ?? 0, p.bendPx ?? 0, p.radiusPx ?? 0, p.turns ?? 1, p.launchHeightPx ?? 0);
  const cues = recipe.audio?.cues ?? [], cueArr = new Float64Array(cues.length * 3);
  cues.forEach((c, i) => { cueArr[i * 3] = CUE_EVENTS.indexOf(c.event); cueArr[i * 3 + 1] = c.offsetMs ?? 0; cueArr[i * 3 + 2] = c.syncAnchorMs; });
  return {
    recipe, id: recipe.id, moduleCount: n, ints, params, beatAnim, beatCast, contactMs: beatCast[2], hitStopMs: recipe.hitStopMs,
    castMs: beatCast[5], frameNames, frameTable, rowsPerCast, meshesPerCast: meshes, shake, path, pathKind: PATH_KINDS.indexOf(p.kind),
    skyPx: recipe.skyPx ?? 260, cueIds: cues.map(c => c.id), cues: cueArr, decodedBytes: decodedBytes(recipe.vram.pages), castsCapacity: recipe.casts,
  };
}

/**
 * Cast-clock time of each audio cue's visual event for one cast, and the trigger timestamp the scheduler hands to
 * `SfxVoices.trigger` (HR-6.11): `visual - syncAnchor + 19.44` on WebKit's audio clock, `visual - syncAnchor` elsewhere.
 * `out` gets two doubles per cue: visual ms, trigger ms (relative to the cast origin). Called once per cast, not per frame.
 */
export function scheduleCues(skill: CompiledSkill, contactMs: number, whiff: boolean, webkit: boolean, out: Float64Array): number {
  const c = skill.cues, n = skill.cueIds.length, hold = whiff ? 0 : skill.hitStopMs, b = skill.recipe.beats;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const ev = c[i * 3];
    if (whiff && (ev === 2 || ev === 3)) { out[k * 2] = NaN; out[k * 2 + 1] = NaN; k++; continue; } // no contact, no impact cue (HR-6.15)
    // Event times written out (no array literal: a cast may start inside the measured window).
    const at = ev === 0 ? 0 : ev === 1 ? b.telegraph : ev === 2 ? contactMs : ev === 3 ? contactMs + hold
      : ev === 4 ? contactMs + hold + b.impact : contactMs + hold + b.impact + b.dissipate;
    const visual = at + c[i * 3 + 1];
    out[k * 2] = visual; out[k * 2 + 1] = visual - c[i * 3 + 2] + (webkit ? A15_SUBMIT_AFTER_OUTPUT_MS : 0);
    k++;
  }
  return k;
}
