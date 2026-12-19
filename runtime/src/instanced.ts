// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Instanced LVFX packs (`format: "lenhon-vfx-instanced"`): one LVFX container per bake direction holding a JSON manifest,
// the texture sheets and an LVQT v2 track. Every keyframe lists affine quads (x, y, a, b, c, d, u0, v0, u1, v1, alpha)
// anchored to the caster's feet, the target's feet or the viewport centre. Playback only writes sprite transforms.
import { Container, Sprite, Texture } from 'pixi.js';
import { applyMatrix, frameTexture, scratchMatrix, scratchPosition, scratchScale, scratchSkew, v8 } from './compat.js';
import { readLvfx } from './format.js';

export const INSTANCED_FORMAT = 'lenhon-vfx-instanced';
export const INSTANCED_VERSION = 3;
export const QUAD_FLOATS = 11, QUAD_BYTES = 4;
export const INSTANCED_ANCHORS = ['caster_feet', 'target_feet', 'viewport_center'] as const;
export const VIEWPORT_ANCHOR = 2;
/** Row flag bits: 1 = flash row (ignores camera shake), 2 = drawn after (over) the actors. */
export const FLAG_FLASH = 1, FLAG_AFTER_ACTORS = 2;
export const MAX_HIT_STOP_MS = 250;

export interface InstancedTexture { sheet: string; width: number; height: number; sha256?: string }
export interface InstancedCell { id: string; rect: [number, number, number, number]; texture: number }
export interface InstancedImpact { contactMs: number; releaseMs?: number; hitStopMs?: number; impactFrame?: number; contactFrame?: number; runtimeHitStopMs?: [number, number]; hitStopBaked?: boolean; [key: string]: unknown }
export interface InstancedManifest {
  format: typeof INSTANCED_FORMAT;
  version: number;
  id: string;
  direction: number;
  fps?: number;
  frameCount: number;
  durationMs: number;
  textures: InstancedTexture[];
  cells: InstancedCell[];
  track: { sheet: string; sha256?: string };
  target: { x: number; y: number };
  anchors: { reference: [number, number][]; rangePx?: number; [key: string]: unknown };
  layers?: string[];
  local: { peakQuads: number; [key: string]: unknown };
  viewport: { peakQuads: number; [key: string]: unknown };
  impact?: InstancedImpact;
  audio?: { metadata?: string; [key: string]: unknown };
  [key: string]: unknown;
}
export interface InstancedPart { offsets: Uint32Array; floats: Float32Array; bytes: Uint8Array; rows: number }
export interface InstancedTrack { frameCount: number; tMs: Float64Array; local: InstancedPart; viewport: InstancedPart; shake: Float32Array }

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fail = (what: string): never => { throw Error(`Invalid instanced LVFX manifest: ${what}`); };
const point = (v: any) => !!v && finite(v.x) && finite(v.y);

export function isInstancedManifest(value: unknown): boolean {
  return !!value && typeof value === 'object' && (value as { format?: unknown }).format === INSTANCED_FORMAT;
}
export function validateInstanced(value: unknown): InstancedManifest {
  const m = value as InstancedManifest;
  if (!isInstancedManifest(m)) fail('format');
  if (m.version !== INSTANCED_VERSION) fail(`unsupported version ${m.version}; expected ${INSTANCED_VERSION}`);
  if (typeof m.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(m.id)) fail('id');
  if (!finite(m.direction)) fail('direction');
  if (!Number.isInteger(m.frameCount) || m.frameCount < 1 || !finite(m.durationMs) || m.durationMs <= 0) fail('timeline');
  if (!Array.isArray(m.textures) || !m.textures.length || m.textures.length > 255) fail('textures');
  for (const t of m.textures) if (!t || typeof t.sheet !== 'string' || !Number.isSafeInteger(t.width) || !Number.isSafeInteger(t.height) || t.width < 1 || t.height < 1) fail('texture');
  if (!Array.isArray(m.cells) || !m.cells.length || m.cells.length > 256) fail('cells');
  for (const c of m.cells) if (!c || !Number.isInteger(c.texture) || !m.textures[c.texture]) fail('cell texture');
  if (!m.track || typeof m.track.sheet !== 'string') fail('track');
  if (!point(m.target)) fail('target');
  const ref = m.anchors?.reference;
  if (!Array.isArray(ref) || ref.length < INSTANCED_ANCHORS.length || ref.some(p => !Array.isArray(p) || !finite(p[0]) || !finite(p[1]))) fail('anchors');
  if (!Number.isSafeInteger(m.local?.peakQuads) || m.local.peakQuads < 0 || !Number.isSafeInteger(m.viewport?.peakQuads) || m.viewport.peakQuads < 0) fail('peakQuads');
  if (m.impact !== undefined) {
    const hit = m.impact;
    if (!hit || !finite(hit.contactMs) || hit.contactMs < 0 || hit.contactMs >= m.durationMs) fail('impact');
    const span = hit.runtimeHitStopMs;
    if (span !== undefined && (!Array.isArray(span) || span.length !== 2 || !finite(span[0]) || !finite(span[1]) ||
        span[0] < 0 || span[1] < span[0] || span[1] > MAX_HIT_STOP_MS)) fail('impact runtimeHitStopMs');
    if (hit.hitStopMs !== undefined && (!finite(hit.hitStopMs) || hit.hitStopMs < 0 || hit.hitStopMs > MAX_HIT_STOP_MS)) fail('impact hitStopMs');
  }
  return m;
}
/** Reads one direction of an instanced pack from an LVFX container (same envelope as `readContainer`). */
export function readInstancedContainer(buffer: ArrayBuffer, key = 'lenhon-vfx'): { manifest: InstancedManifest; sheets: Map<string, Uint8Array> } {
  const { manifest, sheets } = readLvfx(buffer, key);
  return { manifest: validateInstanced(manifest), sheets };
}
/** Decodes an LVQT v2 track: frame times, local and viewport quad rows, and the per-frame camera shake. */
export function decodeTrack(bytes: Uint8Array): InstancedTrack {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'LVQT' || v.getUint32(4, true) !== 2) throw Error('Not an LVQT v2 track');
  const frames = v.getUint32(8, true), counts = [v.getUint32(12, true), v.getUint32(16, true)];
  const expected = 24 + frames * 16 + (frames + 1) * 8 + (counts[0] + counts[1]) * (QUAD_FLOATS * 4 + QUAD_BYTES);
  if (!frames || v.getUint32(20, true) !== 0 || expected !== bytes.byteLength) throw Error('Track is truncated or has an invalid header/size');
  const buffer = new ArrayBuffer(bytes.length); new Uint8Array(buffer).set(bytes);
  let at = 24;
  function take<T extends Float64Array | Float32Array | Uint32Array | Uint8Array>(Type: { new(b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number): T {
    if (at + n * Type.BYTES_PER_ELEMENT > buffer.byteLength) throw Error('Track is truncated');
    const out = new Type(buffer, at, n); at += n * Type.BYTES_PER_ELEMENT; return out;
  }
  const tMs = take(Float64Array, frames);
  const parts = counts.map(rows => ({ offsets: take(Uint32Array, frames + 1), floats: take(Float32Array, rows * QUAD_FLOATS), bytes: take(Uint8Array, rows * QUAD_BYTES), rows }));
  const shake = take(Float32Array, frames * 2);
  if (at !== buffer.byteLength) throw Error('Track has trailing or missing bytes');
  for (const p of parts) {
    if (p.offsets[0] !== 0 || p.offsets[frames] !== p.rows) throw Error('Track offsets do not cover its rows');
    for (let f = 0; f < frames; f++) if (p.offsets[f + 1] < p.offsets[f]) throw Error('Track offsets decrease');
  }
  if (tMs[0] !== 0) throw Error('Track must start at zero');
  for (let f = 1; f < frames; f++) if (!Number.isFinite(tMs[f]) || !(tMs[f] > tMs[f - 1])) throw Error('Track keyframes are not finite and increasing');
  for (let i = 0; i < shake.length; i++) if (!Number.isFinite(shake[i])) throw Error('Track shake is not finite');
  return { frameCount: frames, tMs, local: parts[0], viewport: parts[1], shake };
}
/** Last keyframe at or before `tMs`; `frameCount` once the cast is over. */
export function frameAtOrBefore(track: InstancedTrack, tMs: number, durationMs: number): number {
  if (tMs >= durationMs) return track.frameCount;
  const times = track.tMs;
  let lo = 0, hi = times.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (times[mid] <= tMs) lo = mid; else hi = mid - 1; }
  return lo;
}
/** First keyframe at or after `contactMs`: the impact frame. */
export function contactFrameOf(track: InstancedTrack, contactMs: number, durationMs: number): number {
  const f = frameAtOrBefore(track, contactMs, durationMs);
  return f < track.frameCount && track.tMs[f] < contactMs ? f + 1 : f;
}
/** Frame at cast time `tMs` with a runtime hit-stop: the contact frame holds for `hitStopMs`, then the timeline resumes late. */
export function hitStopFrameAt(track: InstancedTrack, tMs: number, contactMs: number, hitStopMs: number, durationMs: number): number {
  if (tMs < contactMs) return frameAtOrBefore(track, tMs, durationMs);
  const c = contactFrameOf(track, contactMs, durationMs);
  if (tMs < contactMs + hitStopMs) return c;
  const f = frameAtOrBefore(track, tMs - hitStopMs, durationMs);
  return f < c ? c : f;
}

/** Extra presentation hold, never a second hold on footage already frozen by the baker. */
export function resolveInstancedHitStop(manifest: Pick<InstancedManifest, 'impact'>, requested = 0): number {
  if (!Number.isFinite(requested) || requested < 0 || requested > MAX_HIT_STOP_MS) throw RangeError(`Runtime hit-stop must be within 0-${MAX_HIT_STOP_MS} ms`);
  if (!requested) return 0;
  const hit = manifest.impact;
  if (!hit) throw RangeError('Runtime hit-stop requires an impact marker');
  if (hit.hitStopBaked || (hit.hitStopMs ?? 0) > 0) throw RangeError('This pack already contains baked hit-stop');
  const range = hit.runtimeHitStopMs;
  if (range && (requested < range[0] || requested > range[1])) throw RangeError(`This pack allows runtime hit-stop within ${range[0]}-${range[1]} ms`);
  return requested;
}

export function instancedDecodedTextureBytes(manifest: Pick<InstancedManifest, 'textures'>): number {
  const bytes = manifest.textures.reduce((n, t) => n + t.width * t.height * 4, 0);
  if (!Number.isSafeInteger(bytes)) fail('decoded texture size');
  return bytes;
}

const MIME: Record<string, string> = { webp: 'image/webp', png: 'image/png', avif: 'image/avif' };
async function sha256Hex(bytes: Uint8Array): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const hash = new Uint8Array(await subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
}
async function decodeSheet(name: string, bytes: Uint8Array): Promise<Texture> {
  const type = MIME[name.split('.').pop()!.toLowerCase()];
  if (!type) throw Error(`Unsupported texture sheet: ${name}`);
  const src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  try {
    const image = new Image(); image.src = src; await image.decode();
    return Texture.from(image);
  } finally { URL.revokeObjectURL(src); }
}

/** One decoded direction of an instanced pack, resident on the GPU. Share it between any number of playbacks. */
export class InstancedPack {
  private constructor(
    readonly manifest: InstancedManifest,
    readonly track: InstancedTrack,
    readonly sheets: Texture[],
    /** Sub-rect textures, one per distinct (texture, uv) rect of the track. */
    readonly frames: Texture[],
    /** Index into `frames` for every local / viewport row. */
    readonly rowFrames: [Uint16Array, Uint16Array],
    readonly byteLength: number,
  ) {}
  static async load(url: string, key = 'lenhon-vfx'): Promise<InstancedPack> {
    const response = await fetch(url);
    if (!response.ok) throw Error(`VFX load failed (${response.status}): ${url}`);
    return InstancedPack.fromBuffer(await response.arrayBuffer(), key);
  }
  static async fromBuffer(buffer: ArrayBuffer, key = 'lenhon-vfx'): Promise<InstancedPack> {
    const { manifest, sheets } = readInstancedContainer(buffer, key);
    const trackBytes = sheets.get(manifest.track.sheet);
    if (!trackBytes) throw Error(`Missing track sheet: ${manifest.track.sheet}`);
    const checks: [string, Uint8Array, string | undefined][] = [[manifest.track.sheet, trackBytes, manifest.track.sha256]];
    for (const t of manifest.textures) {
      const bytes = sheets.get(t.sheet);
      if (!bytes) throw Error(`Missing texture sheet: ${t.sheet}`);
      checks.push([t.sheet, bytes, t.sha256]);
    }
    for (const [name, bytes, expected] of checks) {
      if (!expected) continue;
      const actual = await sha256Hex(bytes);
      if (actual && actual !== expected.toLowerCase()) throw Error(`Checksum mismatch: ${name}`);
    }
    const track = decodeTrack(trackBytes);
    if (track.frameCount !== manifest.frameCount || track.tMs[track.frameCount - 1] > manifest.durationMs) throw Error('Track timing does not match the manifest');
    const bytes = instancedDecodedTextureBytes(manifest);
    const parts = [track.local, track.viewport];
    for (let partIndex = 0; partIndex < parts.length; partIndex++) {
      const p = parts[partIndex];
      for (let r = 0; r < p.rows; r++) {
        const b = r * QUAD_BYTES;
        if (partIndex ? p.bytes[b] !== VIEWPORT_ANCHOR : p.bytes[b] >= VIEWPORT_ANCHOR) throw Error('Track row has an invalid anchor for its part');
        if (p.bytes[b + 3] >= manifest.cells.length) throw Error('Track row has an unknown sprite cell');
        const flags = p.bytes[b + 2], i = r * QUAD_FLOATS;
        if (flags & ~(FLAG_FLASH | FLAG_AFTER_ACTORS)) throw Error('Track row has unsupported flags');
        for (let j = 0; j < QUAD_FLOATS; j++) if (!Number.isFinite(p.floats[i + j])) throw Error('Track row has non-finite data');
        if (p.floats[i + 10] < 0 || p.floats[i + 10] > 1) throw Error('Track row alpha is outside 0–1');
      }
    }
    for (let f = 0; f < track.frameCount; f++) {
      if (track.local.offsets[f + 1] - track.local.offsets[f] > manifest.local.peakQuads ||
        track.viewport.offsets[f + 1] - track.viewport.offsets[f] > manifest.viewport.peakQuads) throw Error('Track frame exceeds its declared peakQuads');
    }
    const textures: Texture[] = [], frames: Texture[] = [];
    try {
      for (const t of manifest.textures) {
        const texture = await decodeSheet(t.sheet, sheets.get(t.sheet)!);
        textures.push(texture);
        if (texture.width !== t.width || texture.height !== t.height) throw Error(`Texture ${t.sheet} decoded at the wrong size`);
      }
      const seen = new Map<string, number>();
      const rowFrames = parts.map(p => {
        const out = new Uint16Array(p.rows);
        for (let r = 0; r < p.rows; r++) {
          const q = r * QUAD_FLOATS, f = p.floats, ti = manifest.cells[p.bytes[r * QUAD_BYTES + 3]].texture, t = manifest.textures[ti];
          const x0 = Math.min(f[q + 6], f[q + 8]) * t.width, x1 = Math.max(f[q + 6], f[q + 8]) * t.width;
          const y0 = Math.min(f[q + 7], f[q + 9]) * t.height, y1 = Math.max(f[q + 7], f[q + 9]) * t.height;
          if (x0 < -0.5 || y0 < -0.5 || x1 > t.width + 0.5 || y1 > t.height + 0.5 || !(x1 > x0) || !(y1 > y0)) throw Error('Track row UV outside its texture');
          const id = `${ti}:${x0.toFixed(2)}:${y0.toFixed(2)}:${x1.toFixed(2)}:${y1.toFixed(2)}`;
          let index = seen.get(id);
          if (index === undefined) {
            const cx0 = Math.max(0, x0), cy0 = Math.max(0, y0);
            index = frames.push(frameTexture(textures[ti], cx0, cy0, Math.min(t.width, x1) - cx0, Math.min(t.height, y1) - cy0)) - 1;
            if (index > 0xffff) throw Error('Too many distinct track UV rects');
            seen.set(id, index);
          }
          out[r] = index;
        }
        return out;
      }) as [Uint16Array, Uint16Array];
      return new InstancedPack(manifest, track, textures, frames, rowFrames, bytes);
    } catch (error) { frames.forEach(t => t.destroy()); textures.forEach(t => t.destroy(true)); throw error; }
  }
  /** Distance in screen pixels between the baked caster and target anchors. */
  get bakedRange(): number { const tx = this.manifest.target.x, ty = this.manifest.target.y; return Math.sqrt(tx * tx + ty * ty); }
  /** Cast length including a runtime hit-stop of `hitStopMs`. */
  castMs(hitStopMs = 0): number { return this.manifest.durationMs + hitStopMs; }
  destroy(): void { this.frames.forEach(t => t.destroy()); this.sheets.forEach(t => t.destroy(true)); this.frames.length = 0; this.sheets.length = 0; }
}

export interface InstancedPoint { x: number; y: number }
export interface InstancedPlayOptions {
  /** Caster feet in the parent containers' space. */
  caster: InstancedPoint;
  /** Target feet in the parent containers' space. */
  target: InstancedPoint;
  /** Rows drawn before the actors (flag bit 2 clear). */
  under: Container;
  /** Rows drawn after the actors (flag bit 2 set); defaults to `under`. */
  over?: Container;
  /** Scale of local rows: a number, or 'fit' (default) to match the caster–target distance to the baked one. */
  scale?: number | 'fit';
  /** Viewport-anchored rows: the screen centre in parent space and their scale (defaults: midpoint of the anchors, `scale`). */
  viewport?: { x: number; y: number; scale?: number };
  /** Runtime hit-stop on contact, 0–250 ms (default 0). */
  hitStopMs?: number;
  /** Multiplier for the baked camera shake (default 1, 0 disables). */
  shake?: number;
}

/** Plays one InstancedPack: call `update(castMs)` every frame with the cast clock (e.g. AudioContext time since start). */
export class InstancedPlayback {
  readonly hitStopMs: number;
  readonly contactMs: number;
  readonly contactFrame: number;
  private readonly underSprites: Sprite[] = [];
  private readonly overSprites: Sprite[] = [];
  /** [0..5] caster/target/viewport xy, [6] scale, [7] viewportScale, [8] shakeScale, [9] bakedRange, [10] fitFlag, [11] vpFitFlag. */
  private readonly anchors = new Float64Array(INSTANCED_ANCHORS.length * 2 + 6);
  private readonly aOff = new Float64Array(INSTANCED_ANCHORS.length * 2);
  private readonly aOffA = new Uint8Array(INSTANCED_ANCHORS.length);
  private readonly aLin = new Float64Array(INSTANCED_ANCHORS.length * 4);
  private readonly alF = new Int16Array(INSTANCED_ANCHORS.length * 4);
  private readonly aPiv = new Float64Array(INSTANCED_ANCHORS.length * 2);
  private under: Container;
  private over: Container;
  private dead = false;
  private underCount = 0;
  private overCount = 0;
  frame = -1;
  constructor(readonly pack: InstancedPack, options: InstancedPlayOptions) {
    this.hitStopMs = resolveInstancedHitStop(pack.manifest, options.hitStopMs);
    const m = pack.manifest;
    this.contactMs = m.impact?.contactMs ?? m.durationMs;
    this.contactFrame = contactFrameOf(pack.track, this.contactMs, m.durationMs);
    this.under = options.under; this.over = options.over ?? options.under;
    this.anchors[0] = NaN;
    this.anchors[6] = 1; this.anchors[7] = 1; this.anchors[8] = 1; this.anchors[9] = pack.bakedRange; this.anchors[10] = 0; this.anchors[11] = 0;
    const capacity = m.local.peakQuads + m.viewport.peakQuads;
    for (const [list, parent] of [[this.underSprites, this.under], [this.overSprites, this.over]] as const) {
      if (list === this.overSprites && this.over === this.under) break;
      for (let i = 0; i < capacity; i++) { const s = new Sprite(pack.frames[0]); s.visible = false; list.push(s); parent.addChild(s); }
    }
    // Apply initial placement without polluting place()'s hidden-class feedback with the full constructor options shape.
    const a = this.anchors, cx = options.caster.x, cy = options.caster.y, tx = options.target.x, ty = options.target.y;
    a[0] = cx; a[1] = cy; a[2] = tx; a[3] = ty;
    if (typeof options.scale === 'number') { a[6] = options.scale; a[10] = 0; }
    else {
      const dx = tx - cx, dy = ty - cy, baked = a[9];
      a[6] = baked > 0 && (dx !== 0 || dy !== 0) ? Math.sqrt(dx * dx + dy * dy) / baked : 1;
      a[10] = 1;
    }
    const vp = options.viewport;
    if (vp !== undefined) {
      a[4] = vp.x; a[5] = vp.y;
      if (typeof vp.scale === 'number') { a[7] = vp.scale; a[11] = 0; }
      else { a[7] = a[6]; a[11] = 1; }
    } else {
      a[4] = (cx + tx) * 0.5; a[5] = (cy + ty) * 0.5; a[7] = a[6]; a[11] = 1;
    }
    if (options.shake !== undefined) a[8] = options.shake;
  }
  /** Moves the anchors (and rescales) without restarting. What it allocates is measured in benchmarks/zero-gc-instanced.md. */
  place(options: Pick<InstancedPlayOptions, 'caster' | 'target' | 'scale' | 'viewport' | 'shake'>): void {
    const caster = options.caster, target = options.target, a = this.anchors;
    const cx = caster.x, cy = caster.y, tx = target.x, ty = target.y;
    const optScale = options.scale;
    let scaleChanged = false;
    if (typeof optScale === 'number') {
      if (a[10] !== 0 || optScale !== a[6]) { a[6] = optScale; a[10] = 0; scaleChanged = true; }
    } else if (a[10] === 0 || cx !== a[0] || cy !== a[1] || tx !== a[2] || ty !== a[3]) {
      const dx = tx - cx, dy = ty - cy, baked = a[9];
      if (baked > 0 && (dx !== 0 || dy !== 0)) a[6] = Math.sqrt(dx * dx + dy * dy) / baked;
      else a[6] = 1;
      a[10] = 1;
      scaleChanged = true;
    }
    a[0] = cx; a[1] = cy; a[2] = tx; a[3] = ty;
    const vp = options.viewport;
    if (vp !== undefined) {
      a[4] = vp.x; a[5] = vp.y;
      const vpScale = vp.scale;
      if (typeof vpScale === 'number') { a[7] = vpScale; a[11] = 0; }
      else if (scaleChanged || a[11] === 0) { a[7] = a[6]; a[11] = 1; }
    } else {
      a[4] = (cx + tx) * 0.5; a[5] = (cy + ty) * 0.5;
      if (scaleChanged || a[11] === 0) { a[7] = a[6]; a[11] = 1; }
    }
    if (options.shake !== undefined) a[8] = options.shake;
  }
  /** Sets a per-frame screen offset on an anchor (0 = caster, 1 = target, 2 = viewport) without allocating. */
  setAnchorOffset(anchorIndex: 0 | 1 | 2, dx: number, dy: number, afterActorsOnly = false): void {
    const i = anchorIndex * 2;
    this.aOff[i] = dx;
    this.aOff[i + 1] = dy;
    this.aOffA[anchorIndex] = afterActorsOnly ? 1 : 0;
  }
  /** Sets a per-frame local 2x2 affine transform `[a, b, c, d]` around the shared bounding-box center of matching quads on an anchor without allocating. Optional `afterActorsOnly`, `layerIndex` (`-1` = any), and `spriteIndex` (`-1` = all matching quads, `>= 0` = single frame-local quad index) strictly scope which sprites are transformed. */
  setAnchorMatrix(anchorIndex: 0 | 1 | 2, mat: ArrayLike<number> | null, offset = 0, afterActorsOnly = false, layerIndex = -1, spriteIndex = -1): void {
    const li = anchorIndex * 4, al = this.aLin, f = this.alF;
    const a = mat ? mat[offset] : 1, b = mat ? mat[offset + 1] : 0, c = mat ? mat[offset + 2] : 0, d = mat ? mat[offset + 3] : 1;
    al[li] = a; al[li + 1] = b; al[li + 2] = c; al[li + 3] = d;
    f[li] = a !== 1 || b || c || d !== 1 ? 1 : 0;
    f[li + 1] = mat && afterActorsOnly ? 1 : 0;
    f[li + 2] = mat ? layerIndex : -1;
    f[li + 3] = mat ? spriteIndex : -1;
  }
  set shake(value: number) { this.anchors[8] = value; }
  get castMs(): number { return this.pack.castMs(this.hitStopMs); }
  /** Frame index shown at cast time `tMs` (`frameCount` once the cast is over). */
  frameAt(tMs: number): number {
    const m = this.pack.manifest;
    return hitStopFrameAt(this.pack.track, tMs, this.contactMs, this.hitStopMs, m.durationMs);
  }
  /** Draws cast time `tMs`; returns false once the cast has finished. */
  update(tMs: number): boolean {
    if (this.dead) return false;
    const frame = this.frame = this.frameAt(Math.max(0, tMs));
    this.underCount = this.overCount = 0;
    if (frame < this.pack.track.frameCount) {
      // Source painter order: the viewport track first, then the local track.
      this.draw(1, frame);
      this.draw(0, frame);
    }
    for (let i = this.underCount; i < this.underSprites.length; i++) this.underSprites[i].visible = false;
    if (this.over !== this.under) for (let i = this.overCount; i < this.overSprites.length; i++) this.overSprites[i].visible = false;
    return frame < this.pack.track.frameCount;
  }
  private draw(partIndex: 0 | 1, frame: number): void {
    const track = this.pack.track, part = partIndex ? track.viewport : track.local, rowFrames = this.pack.rowFrames[partIndex];
    const q = part.floats, m = part.bytes, a = this.anchors, ao = this.aOff, aoAfter = this.aOffA, al = this.aLin, af = this.alF, pv = this.aPiv, frames = this.pack.frames, split = this.over !== this.under;
    const k = partIndex ? a[7] : a[6], shakeScale = a[8];
    const sx = track.shake[frame * 2] * shakeScale, sy = track.shake[frame * 2 + 1] * shakeScale;
    const start = part.offsets[frame], end = part.offsets[frame + 1];
    if (start < end && (af[0] | af[4] | af[8])) {
      for (let idx = 0; idx < INSTANCED_ANCHORS.length; idx++) {
        const fi = idx * 4;
        if (!af[fi]) continue;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let r = start; r < end; r++) {
          const b = r * QUAD_BYTES;
          if (m[b] !== idx) continue;
          const flags = m[b + 2];
          if ((af[fi + 1] && !(flags & FLAG_AFTER_ACTORS)) || (af[fi + 2] >= 0 && m[b + 1] !== af[fi + 2]) || (af[fi + 3] >= 0 && r - start !== af[fi + 3])) continue;
          const i = r * QUAD_FLOATS, flash = flags & FLAG_FLASH;
          const x0 = q[i] + (flash ? 0 : sx), y0 = q[i + 1] + (flash ? 0 : sy);
          const x1 = x0 + q[i + 2], x2 = x0 + q[i + 4], x3 = x1 + q[i + 4];
          const y1 = y0 + q[i + 3], y2 = y0 + q[i + 5], y3 = y1 + q[i + 5];
          minX = Math.min(minX, x0, x1, x2, x3); maxX = Math.max(maxX, x0, x1, x2, x3);
          minY = Math.min(minY, y0, y1, y2, y3); maxY = Math.max(maxY, y0, y1, y2, y3);
        }
        if (minX <= maxX) { pv[idx * 2] = 0.5 * (minX + maxX); pv[idx * 2 + 1] = 0.5 * (minY + maxY); }
      }
    }
    for (let r = start; r < end; r++) {
      const b = r * QUAD_BYTES, i = r * QUAD_FLOATS, flags = m[b + 2], anchorIdx = m[b], anchor = anchorIdx * 2, fi = anchorIdx * 4, flash = flags & FLAG_FLASH;
      const after = split && (flags & FLAG_AFTER_ACTORS);
      const sprite = after ? this.overSprites[this.overCount++] : this.underSprites[this.underCount++];
      const texture = frames[rowFrames[r]];
      if (sprite.texture !== texture) sprite.texture = texture;
      const w = texture.frame.width, h = texture.frame.height;
      let ax = q[i + 2], ay = q[i + 3], bx = q[i + 4], by = q[i + 5];
      let x = q[i] + (flash ? 0 : sx), y = q[i + 1] + (flash ? 0 : sy);
      if (q[i + 6] > q[i + 8]) { x += ax; y += ay; ax = -ax; ay = -ay; }
      if (q[i + 7] > q[i + 9]) { x += bx; y += by; bx = -bx; by = -by; }
      const applyOffset = !aoAfter[anchorIdx] || (flags & FLAG_AFTER_ACTORS) !== 0;
      if (af[fi] && (!af[fi + 1] || (flags & FLAG_AFTER_ACTORS)) && (af[fi + 2] < 0 || m[b + 1] === af[fi + 2]) && (af[fi + 3] < 0 || r - start === af[fi + 3])) {
        const ta = al[fi], tb = al[fi + 1], tc = al[fi + 2], td = al[fi + 3];
        const px = pv[anchor], py = pv[anchor + 1];
        const dx = x - px, dy = y - py;
        x = px + ta * dx + tc * dy;
        y = py + tb * dx + td * dy;
        const nax = ta * ax + tc * ay, nay = tb * ax + td * ay;
        const nbx = ta * bx + tc * by, nby = tb * bx + td * by;
        ax = nax; ay = nay; bx = nbx; by = nby;
      }
      // Filled here, not passed to setMatrix: V8 boxes every fractional argument of a call it does not inline (compat.ts).
      const ma = k * ax / w, mb = k * ay / w, mc = k * bx / h, md = k * by / h;
      const tx = a[anchor] + (applyOffset ? ao[anchor] : 0) + k * x, ty = a[anchor + 1] + (applyOffset ? ao[anchor + 1] : 0) + k * y;
      scratchPosition.x = tx; scratchPosition.y = ty;
      if (!mb && !mc) { scratchScale.x = ma; scratchScale.y = md; applyMatrix(sprite, false); }
      else if (v8) {
        scratchScale.x = Math.sqrt(ma * ma + mb * mb); scratchScale.y = Math.sqrt(mc * mc + md * md);
        scratchSkew.x = -Math.atan2(-mc, md); scratchSkew.y = Math.atan2(mb, ma);
        sprite.rotation = 0; sprite.skew.copyFrom(scratchSkew); sprite.scale.copyFrom(scratchScale); sprite.position.copyFrom(scratchPosition);
      } else {
        const mat = scratchMatrix; mat.a = ma; mat.b = mb; mat.c = mc; mat.d = md; mat.tx = tx; mat.ty = ty; applyMatrix(sprite, true);
      }
      sprite.alpha = q[i + 10];
      sprite.visible = true;
    }
  }
  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    for (const s of this.underSprites) s.destroy();
    for (const s of this.overSprites) s.destroy();
    this.underSprites.length = this.overSprites.length = 0;
  }
}
