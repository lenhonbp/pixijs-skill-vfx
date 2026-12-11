// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Skill metadata in and out of files. A skill ships as either
//  - `<id>.skill.json`: the recipe alone (cells resolved by name from packs already loaded), or
//  - `<id>.vfxb`: the LVFX v1 container (docs/pack-format.md) whose manifest is the recipe and whose sheets are the Dot
//    bakes the recipe's `atlas` block cuts into cells. Same envelope, same reader (`readLvfx`), different manifest format:
//    `lenhon-skill` instead of `lenhon-vfx`, so an old player rejects it instead of misreading it.
// Load time only: nothing here runs per frame.
import type { Texture } from 'pixi.js';
import { frameTexture } from '../compat.js';
import { readLvfx } from '../format.js';
import { RecipeError, SKILL_FORMAT, compileRecipe, decodedBytes, validateRecipe, type CompiledSkill, type SkillRecipe } from './recipe.js';

/**
 * Optional atlas block of a recipe: the sheets (container sheet names, at most 2048 x 2048) and each cell's rectangle and
 * anchor: `[sheetIndex, x, y, width, height, anchorX, anchorY]`, anchor as a fraction of the cell (Dot's pivot).
 */
export interface SkillAtlas {
  sheets: string[];
  cells: Record<string, [number, number, number, number, number, number, number]>;
}

/** Parses and validates a recipe from JSON text or an already parsed object. */
export function parseRecipe(json: string | unknown): SkillRecipe {
  const r = (typeof json === 'string' ? JSON.parse(json) : json) as SkillRecipe;
  if (!r || typeof r !== 'object' || r.format !== SKILL_FORMAT) throw new RecipeError('SKF-001', 'not a lenhon-skill recipe');
  return validateRecipe(r);
}

/** Decodes a skill container: the recipe (validated) and its sheets' bytes. */
export function readSkillContainer(buffer: ArrayBuffer, key?: string): { recipe: SkillRecipe; sheets: Map<string, Uint8Array> } {
  const { manifest, sheets } = readLvfx(buffer, key);
  const recipe = parseRecipe(manifest);
  const atlas = recipe.atlas as SkillAtlas | undefined;
  if (atlas) for (const name of atlas.sheets) if (!sheets.has(name)) throw new RecipeError('SKF-113', `skill ${recipe.id}: sheet ${name} missing from the container`);
  return { recipe, sheets };
}

/** Loads a skill from a container and compiles it (the textures come from `texturesFromAtlas`). */
export function loadSkillContainer(buffer: ArrayBuffer, key?: string): { skill: CompiledSkill; sheets: Map<string, Uint8Array> } {
  const { recipe, sheets } = readSkillContainer(buffer, key);
  return { skill: compileRecipe(recipe), sheets };
}

/**
 * Pixel size of a PNG or WebP image from its header, without decoding it (`null`: not a PNG or WebP header).
 */
export function imageHeaderSize(b: Uint8Array): { width: number; height: number } | null {
  const u32be = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u24le = (o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { width: u32be(16), height: u32be(20) };
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length < 30 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null;
  const chunk = tag(12);
  if (chunk === 'VP8X') return { width: 1 + u24le(24), height: 1 + u24le(27) };
  if (chunk === 'VP8L') { const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return { width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 }; }
  if (chunk === 'VP8 ') return { width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
  return null;
}

/**
 * Before decoding a container's sheets: their decoded size from the image headers (width × height × 4 each), checked
 * against the recipe's VRAM plan, which is what the residency counted. Throws SKF-124 when a sheet is unreadable or the
 * sheets decode to more than the plan, so a mislabeled bake can never decode past the count. Returns the bytes.
 */
export function checkSheetBytes(recipe: SkillRecipe, sheets: ReadonlyMap<string, Uint8Array>): number {
  const atlas = recipe.atlas as SkillAtlas | undefined;
  let total = 0;
  for (const name of atlas ? atlas.sheets : [...sheets.keys()]) {
    const bytes = sheets.get(name), size = bytes ? imageHeaderSize(bytes) : null;
    if (!size) throw new RecipeError('SKF-124', `skill ${recipe.id}: sheet ${name} is missing or not a PNG/WebP image`);
    total += size.width * size.height * 4;
  }
  const plan = decodedBytes(recipe.vram.pages);
  if (total > plan) throw new RecipeError('SKF-124', `skill ${recipe.id}: sheets decode to ${total} B, more than the VRAM plan's ${plan} B`);
  return total;
}

/** Cuts the recipe's atlas cells out of the decoded sheet textures (one Texture per cell, built once at load). */
export function texturesFromAtlas(recipe: SkillRecipe, sheets: Readonly<Record<string, Texture>>): Record<string, Texture> {
  const atlas = recipe.atlas as SkillAtlas | undefined, out: Record<string, Texture> = {};
  if (!atlas) return out;
  for (const [name, c] of Object.entries(atlas.cells)) {
    const sheet = sheets[atlas.sheets[c[0]]];
    if (!sheet) throw new RecipeError('SKF-113', `skill ${recipe.id}: cell ${name} points at a missing sheet`);
    out[name] = frameTexture(sheet, c[1], c[2], c[3], c[4], { x: c[5], y: c[6] });
  }
  return out;
}

/**
 * Writes an LVFX v1 container for a recipe and its sheets (tools and tests). `scramble` applies the same keyed XOR as
 * the pack baker so `readLvfx(buffer, key)` reads it back.
 */
export function writeSkillContainer(recipe: SkillRecipe, sheets: ReadonlyMap<string, Uint8Array>, options: { scramble?: boolean; key?: string } = {}): ArrayBuffer {
  validateRecipe(recipe);
  const enc = new TextEncoder(), manifest = enc.encode(JSON.stringify(recipe));
  const parts: Uint8Array[] = [], u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
  parts.push(u32(manifest.length), manifest, u32(sheets.size));
  for (const [name, bytes] of sheets) {
    const nb = enc.encode(name);
    if (nb.length > 0xffff) throw new RecipeError('SKF-113', `sheet name too long: ${name}`);
    parts.push(Uint8Array.of(nb.length & 255, nb.length >> 8), nb, u32(bytes.length), bytes);
  }
  const body = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { body.set(p, at); at += p.length; }
  if (options.scramble) {
    let state = 0x811c9dc5;
    for (const byte of enc.encode(options.key ?? 'lenhon-vfx')) state = Math.imul(state ^ byte, 0x01000193) >>> 0;
    for (let i = 0; i < body.length; i++) {
      let n = state = (state + 0x6d2b79f5) >>> 0;
      n = Math.imul(n ^ (n >>> 15), n | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      body[i] ^= Math.floor(((n ^ (n >>> 14)) >>> 0) / 0x100000000 * 256);
    }
  }
  const out = new Uint8Array(8 + body.length);
  out.set(enc.encode('LVFX'), 0); out[4] = 1; out[5] = options.scramble ? 1 : 0;
  out.set(body, 8);
  return out.buffer;
}
