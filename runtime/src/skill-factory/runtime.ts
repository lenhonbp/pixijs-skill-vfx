// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// SkillRuntime and SkillFactory: play any `lenhon-skill/1` recipe with no per-skill code. A recipe (JSON, or the manifest
// of a .vfxb pack) is compiled once; `spawn()` builds every Pixi object the recipe can ever need (sprites per layer, one
// mesh per procedural strand per cast slot), so a cast and a frame create nothing. Built only from the ZeroGCPixiHelper
// patterns that passed Devin's Chromium bench at 0 B/frame: SpriteTable in `'fold'` mode with created sprites (never
// `adopt`, which the Van Kiem polish path uses and which spiked to 34-35 B/frame there), TimelinePool, FramePasses.
import { PRESSURE_CRITICAL } from '../core/vram-manager.js';
import * as PIXI from 'pixi.js';
import type { Container, Sprite, Texture } from 'pixi.js';
import { v8 } from '../compat.js';
import { ribbonGradient } from '../climax.js';
import { FramePasses, SpriteTable } from '../zero-gc.js';
import {
  I_ADD, I_LAYER, I_MESH0, I_MESHES, I_ROW0, I_ROWS, I_STRIDE, I_TINT, I_TYPE, I_VERTS, LAYERS, MOD_BOLT, MOD_FLASH, MOD_FLIPBOOK, MOD_PARTICLES, MOD_RIBBON,
  RecipeError, compileRecipe, type CompiledSkill, type SkillRecipe,
} from './recipe.js';
import { SkillState } from './state.js';

export interface SkillRuntimeOptions {
  /** One parent per layer: Ground_Decal (under the actors), Actor_Socket (y-sorted with them), Screen_FX (camera space). */
  layers: readonly [Container, Container, Container];
  /** Texture of each frame name in `skill.frameNames` (a pack's cells, or placeholders). */
  textures: Readonly<Record<string, Texture>>;
  /** Called for a frame name missing from `textures`; default: throw SKF-110 (a missing Dot bake must fail at load). */
  resolve?: (name: string) => Texture | undefined;
  /** Pixel scale of the whole skill (recipes are authored at 1). */
  scale?: number;
  /** Apply the 19.44 ms A15 submit-after-output offset to cue triggers (pass `isWebKitAudioClock()`). */
  webkit?: boolean;
  /** Sprite class (pass `Sprite` from 'pixi.js'). */
  Sprite: new (texture?: Texture) => Sprite;
}

/** Pixi 8 container fields written by the mesh flush (same fields as `SpriteTable.flush`; pixi.js 8.23.0). */
interface MeshFields { localAlpha: number; _updateFlags: number; _onUpdate(): void; visible: boolean }

/**
 * One spawned skill: the state, a SpriteTable per layer, the meshes, and the frame passes. Per frame: write `dt[0]`, call
 * `advance()`, read `shake` (camera offset) and `frozenCount` (freeze the actors while > 0). Per cast: write `input`
 * (IN_* columns from state.ts) and call `cast()`; after the next `advance()`, hand the cue rows of `cueSlots` to the
 * audio scheduler (`SfxVoices.trigger`).
 */
export class SkillRuntime {
  readonly skill: CompiledSkill;
  readonly state: SkillState;
  readonly tables: readonly [SpriteTable, SpriteTable, SpriteTable];
  readonly meshes: Container[] = [];
  readonly input: Float64Array;
  readonly dt: Float64Array;
  readonly viewport: Float64Array;
  readonly shake: Float64Array;
  /** Audio schedule (see `SkillState.cues`): read `cueSlots[0 .. cueSlotCount)` after each `advance()`. */
  readonly cues: Float64Array;
  readonly cueSlots: Int32Array;
  private readonly buffers: { data: Float32Array; update(): void }[] = [];
  private readonly meshShown: Uint8Array;
  private readonly passes = new FramePasses();

  constructor(skill: CompiledSkill, options: SkillRuntimeOptions) {
    this.skill = skill;
    const c = skill.castsCapacity, names = skill.frameNames, k = options.scale ?? 1;
    const frames: Texture[] = [];
    for (const name of names) {
      const t = options.textures[name] ?? options.resolve?.(name);
      if (!t) throw new RecipeError('SKF-110', `skill ${skill.id}: no texture for frame "${name}" (Dot bake missing or misnamed)`);
      frames.push(t);
    }
    const flashFrame = frames.length;
    frames.push(PIXI.Texture.WHITE);
    // Per layer: which module owns each row of a cast, for the one-time blend and tint setup.
    const rowModule = [new Int32Array(skill.rowsPerCast[0]), new Int32Array(skill.rowsPerCast[1]), new Int32Array(skill.rowsPerCast[2])];
    for (let m = 0; m < skill.moduleCount; m++) {
      const I = m * I_STRIDE, rows = skill.ints[I + I_ROWS];
      for (let r = 0; r < rows; r++) rowModule[skill.ints[I + I_LAYER]][skill.ints[I + I_ROW0] + r] = m;
    }
    const table = (l: number) => new SpriteTable({
      // A layer with no rows still gets a table of capacity 0 (its flush is empty).
      parents: options.layers[l], capacity: c * skill.rowsPerCast[l], frames, Sprite: options.Sprite, anchorMode: 'fold',
      init: (s, i) => {
        const m = rowModule[l][i % skill.rowsPerCast[l]], I = m * I_STRIDE;
        s.blendMode = (skill.ints[I + I_ADD] ? (v8 ? 'add' : 1) : (v8 ? 'normal' : 0)) as any;
        s.tint = skill.ints[I + I_TINT];
        s.label = `${skill.id}:${skill.recipe.modules[m].id}`;
      },
    });
    this.tables = [table(0), table(1), table(2)];
    // Meshes: one per strand per cast slot, slot-major, built once. Hidden (visible false) until a cast draws them.
    for (let s = 0; s < c; s++) for (let m = 0; m < skill.moduleCount; m++) {
      const I = m * I_STRIDE, type = skill.ints[I + I_TYPE], count = skill.ints[I + I_MESHES];
      for (let j = 0; j < count; j++) {
        const verts = skill.ints[I + I_VERTS], n = verts / 2, uvs = new Float32Array(verts * 2), indices = new Uint32Array(verts);
        for (let i = 0; i < n; i++) { const u = i / (n - 1); uvs[i * 4] = u; uvs[i * 4 + 1] = 0; uvs[i * 4 + 2] = u; uvs[i * 4 + 3] = 1; indices[i * 2] = i * 2; indices[i * 2 + 1] = i * 2 + 1; }
        const spec = skill.recipe.modules[m] as { cell?: string };
        const texture = spec.cell ? (options.textures[spec.cell] ?? options.resolve?.(spec.cell)) : type === MOD_RIBBON || type === MOD_BOLT ? ribbonGradient(type === MOD_BOLT ? 0.4 : 1) : PIXI.Texture.WHITE;
        if (!texture) throw new RecipeError('SKF-110', `skill ${skill.id}: no texture for mesh cell "${spec.cell}"`);
        const vertices = new Float32Array(verts * 2);
        const mesh = v8 ? new (PIXI as any).MeshSimple({ texture, vertices, uvs, indices, topology: 'triangle-strip' })
          : new (PIXI as any).SimpleMesh(texture, vertices, uvs, indices, (PIXI as any).DRAW_MODES.TRIANGLE_STRIP);
        if (v8) mesh.autoUpdate = false;
        mesh.blendMode = (skill.ints[I + I_ADD] ? (v8 ? 'add' : 1) : (v8 ? 'normal' : 0)) as any;
        mesh.tint = skill.ints[I + I_TINT];
        mesh.visible = false; mesh.alpha = 0;
        mesh.label = `${skill.id}:${skill.recipe.modules[m].id}#${s}.${j}`;
        options.layers[skill.ints[I + I_LAYER]].addChild(mesh);
        const buffer = mesh.geometry.getBuffer(v8 ? 'aPosition' : 'aVertexPosition');
        this.meshes[s * skill.meshesPerCast + skill.ints[I + I_MESH0] + j] = mesh;
        this.buffers[s * skill.meshesPerCast + skill.ints[I + I_MESH0] + j] = buffer;
      }
    }
    this.meshShown = new Uint8Array(this.meshes.length);
    const t = this.tables;
    this.state = new SkillState(skill, {
      rows: [t[0].rows, t[1].rows, t[2].rows], frames: [t[0].frame, t[1].frame, t[2].frame],
      vertices: this.buffers.map(b => b.data), scale: k, webkit: options.webkit, flashFrame,
    });
    this.input = this.state.input; this.dt = this.state.dt; this.viewport = this.state.viewport; this.shake = this.state.shake; this.cues = this.state.cues; this.cueSlots = this.state.cueSlots;
    // Passes: clock (recycles last frame's ended casts first), one per module, one flush per table, the mesh flush. Each pass is its own small function.
    const st = this.state;
    this.passes.add(() => st.clock());
    for (let m = 0; m < skill.moduleCount; m++) {
      const type = skill.ints[m * I_STRIDE + I_TYPE];
      // One closure per module, built once; each calls its kernel directly so the call site stays monomorphic per pass.
      if (type === MOD_PARTICLES) this.passes.add(() => { st.current = m; st.drawParticles(); });
      else if (type === MOD_FLIPBOOK) this.passes.add(() => { st.current = m; st.drawFlipbook(); });
      else if (type === MOD_FLASH) this.passes.add(() => { st.current = m; st.drawFlash(); });
      else if (type === MOD_RIBBON) this.passes.add(() => { st.current = m; st.drawRibbon(); });
      else if (type === MOD_BOLT) this.passes.add(() => { st.current = m; st.drawBolt(); });
      else this.passes.add(() => { st.current = m; st.drawRing(); });
    }
    for (let l = 0; l < 3; l++) if (t[l].capacity > 0) { const tb = t[l]; this.passes.add(() => tb.flush()); }
    if (this.meshes.length) this.passes.add(() => this.flushMeshes());
  }

  /** Starts a cast from `input`; returns its slot or -1 when every slot is live. */
  cast(): number { return this.state.cast(); }
  /** One frame: reads `dt[0]`. */
  advance(): void { this.passes.run(); }
  /** Live casts, counting ones that ended on the last frame until the next `advance()` releases them. */
  get live(): number { return this.state.live; }
  /**
   * VRAM pressure level (PRESSURE_* of core/vram-manager.ts) → procedural detail: at PRESSURE_CRITICAL particle modules
   * draw every second particle. Event time (the residency calls it when the level changes), not per frame.
   */
  setDetail(level: number): void { this.state.particleShift = level >= PRESSURE_CRITICAL ? 1 : 0; }
  get frozenCount(): number { return this.state.frozenCount; }
  get cueSlotCount(): number { return this.state.cueSlotCount; }
  get passCount(): number { return this.passes.size; }

  private flushMeshes(): void {
    /* zero-gc:flush SkillRuntime.flushMeshes */
    const meshes = this.meshes, alpha = this.state.meshAlpha, dirty = this.state.meshDirty, shown = this.meshShown, buffers = this.buffers;
    for (let i = 0; i < meshes.length; i++) {
      const a = alpha[i], q = meshes[i] as unknown as MeshFields;
      if (!(a > 0.004)) {
        // `visible` changes on transitions only (a Pixi 8 visible write rebuilds the render group's instruction list).
        if (shown[i] === 1) { q.visible = false; shown[i] = 0; }
        continue;
      }
      if (shown[i] === 0) { q.visible = true; shown[i] = 1; }
      if (q.localAlpha !== a) { q.localAlpha = a; q._updateFlags |= 1; q._onUpdate(); }
      if (dirty[i] === 1) { buffers[i].update(); dirty[i] = 0; }
    }
    /* zero-gc:end */
  }

  destroy(): void {
    for (const t of this.tables) t.destroy();
    for (const m of this.meshes) m.destroy();
    this.meshes.length = 0;
  }
}

/**
 * Registry of compiled skills: register a recipe once (at load), spawn a runtime per scene. `spawn` builds the Pixi
 * objects; call it outside gameplay frames (load screen, room entry), never per cast.
 */
export class SkillFactory {
  private readonly skills = new Map<string, CompiledSkill>();
  register(recipe: SkillRecipe | CompiledSkill): CompiledSkill {
    const compiled: CompiledSkill = 'ints' in recipe ? recipe as CompiledSkill : compileRecipe(recipe as SkillRecipe);
    if (this.skills.has(compiled.id)) throw new RecipeError('SKF-111', `skill ${compiled.id} is already registered`);
    this.skills.set(compiled.id, compiled);
    return compiled;
  }
  get(id: string): CompiledSkill {
    const s = this.skills.get(id);
    if (!s) throw new RecipeError('SKF-112', `skill ${id} is not registered`);
    return s;
  }
  has(id: string): boolean { return this.skills.has(id); }
  get ids(): string[] { return [...this.skills.keys()]; }
  /** Sum of the registered skills' decoded VRAM: what is resident if every one is loaded at once. */
  get residentBytes(): number { let b = 0; for (const s of this.skills.values()) b += s.decodedBytes; return b; }
  spawn(id: string, options: SkillRuntimeOptions): SkillRuntime { return new SkillRuntime(this.get(id), options); }
}

export { LAYERS };
