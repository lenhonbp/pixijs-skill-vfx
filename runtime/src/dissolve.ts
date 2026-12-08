// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Procedural noise erosion for expiring ground decals: the decal is eaten away along a 128x128 wrapping noise texture, with a
// burning rim on the boundary, instead of fading out uniformly. Pixi 8 + WebGL only (see GroundDissolveFilter.supported).
import * as PIXI from 'pixi.js';
import type { Texture } from 'pixi.js';
import { v8 } from './compat.js';
import { repeat, sharedNoiseTexture } from './flow.js';

// Pixi 8's default filter vertex shader (it is not exported from the package).
const VERTEX = /* glsl */`
in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}`;

// The anti-aliased cut below needs fwidth(). Pixi hands a shader without a `#version 300 es` line to the driver as GLSL ES 1.00 (it
// adds `#define in varying` and so on), even on a WebGL2 context, and in ES 1.00 fwidth() does not exist on WebGL2 and needs
// OES_standard_derivatives on WebGL1. So the source comes in three variants (see programFor / variantFor), picked once the renderer
// is known:
//   'derivatives300'  WebGL2: `#version 300 es`, where fwidth() is core.
//   'derivatives100'  WebGL1 that exposes OES_standard_derivatives (enabled on the context before the shader compiles).
//   'fixed'           anything else: a band of FIXED_AA_BAND / uNoiseScale, the 1.25 px that the default noise averages on screen.
type Variant = 'derivatives300' | 'derivatives100' | 'fixed';
/**
 * Noise units of transition, times screen pixels per noise tile, for 1.25 px of anti-aliasing without derivatives: the default
 * 128x128 noise changes by 4.5 per tile on average (|dx|+|dy|, what fwidth() reads), so 1.25 * 4.5. A custom noise texture
 * with a very different gradient gets a proportionally wider or tighter cut here; with derivatives it is exact.
 */
const FIXED_AA_BAND = 5.7;
const FRAGMENT_HEAD: Record<Variant, string> = {
  derivatives300: '#version 300 es\n',
  derivatives100: '#extension GL_OES_standard_derivatives : enable\n',
  fixed: '',
};
const FRAGMENT_AA_BAND: Record<Variant, string> = {
  derivatives300: 'max(1.25 * fwidth(noiseVal), 1e-5)',
  derivatives100: 'max(1.25 * fwidth(noiseVal), 1e-5)',
  fixed: `${FIXED_AA_BAND.toFixed(2)} / uNoiseScale`,
};

// The noise is sampled in screen pixels (not filter UVs, which change with the decal's bounds), so the erosion pattern stays
// put on the ground. The threshold runs from 0 to 1 + uEdgeWidth, so progress 0 keeps every pixel and 1 removes every pixel.
// Inputs are premultiplied: scaling the whole colour by alpha erodes it, and the rim adds light only where the decal has coverage.
// Edge anti-aliasing: the cut-out transition is a band of 1.25 screen pixels, computed from fwidth() of the noise sample
// (the noise change per pixel), so the boundary stays crisp at any noise gradient and does not step on mobile.
// The radial mask is measured in the decal's own quad (its frame UVs through uMaskMatrix, normalised to -1..1, so it follows
// rotation, shear and mirroring and ignores how the bounds are clipped; the filtered bounds when no sprite is set). It takes
// the rim to zero before the quad's border at once, so faint texels at a frame's edges never burn its rectangle, and eases
// onto the decal itself over the first quarter of the erosion, so the held frame does not lose its corners in one step.
const fragmentSource = (variant: Variant) => /* glsl */`${FRAGMENT_HEAD[variant]}
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uNoise;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
// x: progress, y: edge width, z: edge intensity, w: noise scale (one vec4, so the player can write progress into a typed array).
uniform vec4 uParams;
uniform vec3 uEdgeColor;
uniform vec2 uNoiseOffset;
// x: radius where the mask starts to fall off (0-1, 1 = the quad's edge), y: vertical squash of the mask ellipse,
// z: 1 when uMaskMatrix maps filter coordinates to the sprite's frame UVs.
uniform vec3 uMask;
uniform mat3 uMaskMatrix;
void main(void) {
  float uProgress = uParams.x, uEdgeWidth = uParams.y, uEdgeIntensity = uParams.z, uNoiseScale = uParams.w;
  vec4 color = texture(uTexture, vTextureCoord);
  vec2 screen = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
  float noiseVal = texture(uNoise, screen / uNoiseScale + uNoiseOffset).r;
  float threshold = uProgress * (1.0 + uEdgeWidth);
  // One screen pixel is fwidth(noiseVal) of noise units; 1.25 px of transition gives a crisp, anti-aliased cut.
  float aaBand = ${FRAGMENT_AA_BAND[variant]};
  float alpha = smoothstep(threshold - aaBand, threshold, noiseVal);
  float rim = alpha * (1.0 - smoothstep(threshold, threshold + uEdgeWidth, noiseVal)) * step(0.0001, uProgress);
  vec2 quad = uMask.z > 0.5 ? (uMaskMatrix * vec3(vTextureCoord, 1.0)).xy : vTextureCoord * uInputSize.xy / uOutputFrame.zw;
  vec2 centerCoord = (quad - 0.5) * 2.0;
  centerCoord.y /= uMask.y;
  float radialMask = 1.0 - smoothstep(uMask.x, 1.0, length(centerCoord));
  finalColor = color * (alpha * mix(1.0, radialMask, smoothstep(0.0, 0.25, uProgress)));
  finalColor.rgb += uEdgeColor * (uEdgeIntensity * rim * color.a * radialMask);
}`;

const programs: Partial<Record<Variant, unknown>> = {};
/** The shared GlProgram of a variant, built on first use (Pixi 8 only: this module is also imported on Pixi 7). */
function programFor(variant: Variant): any {
  return programs[variant] ??= (PIXI as any).GlProgram.from({ vertex: VERTEX, fragment: fragmentSource(variant), name: `lenhon-ground-dissolve-${variant}` });
}
const variants = new WeakMap<object, Variant>();
/** Which shader variant a renderer can run, decided once per GL context. Enabling the WebGL1 extension has to happen before the shader compiles. */
function variantFor(renderer: any): Variant {
  const gl = renderer?.gl;
  if (!gl) return 'fixed';
  let variant = variants.get(gl);
  if (!variant) {
    variant = renderer.context?.webGLVersion === 2 ? 'derivatives300' : gl.getExtension?.('OES_standard_derivatives') ? 'derivatives100' : 'fixed';
    variants.set(gl, variant);
  }
  return variant;
}

/** Rim colour of neutral ground (cracks, soil scorch): #2b231a. Matches baker/ground-palette.mjs (GROUND_PALETTES.neutral). */
export const NEUTRAL_GROUND_EDGE = 0x2b231a;
/**
 * Element-strict ground rims, the factory's ground palettes: what a pack's ground layers burn with when its manifest has no
 * `ground_dissolve` and the player sets no `edgeColor`. Only Hỏa burns ember; no element falls back to an orange rim.
 * Must stay identical to baker/ground-palette.mjs GROUND_PALETTES (checked by its groundPaletteProblems).
 */
export const GROUND_EDGE_COLORS: Readonly<Record<string, number>> = Object.freeze({
  moc: 0x3ccf8e, hoa: 0x7a2410, thuy: 0x4fc3ff, phong: 0x8ff0d0, loi: 0x8a7dff, kim: 0xdfe8ff, tho: NEUTRAL_GROUND_EDGE, neutral: NEUTRAL_GROUND_EDGE,
});

export interface GroundDissolveOptions {
  /** Wrapping greyscale noise (red channel). Default: the 128x128 procedural texture FlowTrail also uses. */
  noise?: Texture;
  /** Width of the soft glow band of the rim, in noise units 0-1. Default 0.12. */
  edgeWidth?: number;
  /** Colour of the burning rim. Default NEUTRAL_GROUND_EDGE (0x2b231a, dark soil). */
  edgeColor?: number;
  /** Brightness of the rim added on top of the decal. Default 1.5. */
  edgeIntensity?: number;
  /** Screen pixels covered by one tile of the noise. Default 96. */
  noiseScale?: number;
  /** Radius, 0-1 of the quad's half size, where the radial mask starts fading to zero alpha at the quad's edge. Default 0.7. */
  maskFalloff?: number;
  /**
   * Vertical squash of the mask ellipse, 0-1. Default 1: the ellipse fills the quad, whose bounds already carry the camera's
   * ground squash (baked ground frames are 1/sqrt(3) = 0.57735 as tall as wide, the isometric camera). Lower values narrow it further.
   */
  maskSquash?: number;
}

/**
 * Erodes whatever it is applied to along a noise texture: `progress` 0 is untouched, 1 is fully gone, and the boundary glows
 * `edgeColor * edgeIntensity`. Pass the class as `PlayerOptions.groundDissolve.filter` and the player runs it on every pack's
 * ground layers as they expire, from a pool (one filter per dissolving play, reused). Setting properties writes uniforms in
 * place: nothing is allocated per frame.
 */
export class GroundDissolveFilter extends (PIXI.Filter as unknown as new (options: any) => PIXI.Filter) {
  private readonly u: any;
  /** The shader variant `glProgram` currently holds (see variantFor). */
  private variant: Variant;
  /** The shader's `uParams`: progress (0-1), edge width, edge intensity, noise scale. Writing `params[0]` is `progress` without the clamp. */
  readonly params!: Float32Array;
  /**
   * The sprite the filter is on. When set, the radial mask follows that sprite's frame (rotated, sheared or partly off screen);
   * when null, it is measured in the filtered bounds. The player sets it for each ground layer it dissolves.
   */
  sprite: PIXI.Sprite | null;

  /** True when the renderer can run the shader: Pixi 8 on WebGL. Elsewhere ground layers keep their baked fade. */
  static supported(app: { renderer: { name?: string } }): boolean { return v8 && app.renderer.name === 'webgl'; }

  constructor(options: GroundDissolveOptions = {}) {
    if (!v8) throw Error('GroundDissolveFilter needs Pixi 8');
    const noise = options.noise ?? sharedNoiseTexture();
    repeat(noise);
    // Starts on the variant that compiles on any context; the first apply() switches to the best one the renderer runs.
    super({
      glProgram: programFor('fixed'),
      resources: {
        dissolve: {
          uParams: { value: new Float32Array([0, 0.12, 1.5, 96]), type: 'vec4<f32>' },
          uEdgeColor: { value: new Float32Array(3), type: 'vec3<f32>' }, uNoiseOffset: { value: new Float32Array(2), type: 'vec2<f32>' },
          uMask: { value: new Float32Array([0.7, 1, 0]), type: 'vec3<f32>' }, uMaskMatrix: { value: new PIXI.Matrix(), type: 'mat3x3<f32>' },
        },
        uNoise: noise.source,
      },
    });
    this.u = (this as any).resources.dissolve.uniforms;
    this.params = this.u.uParams;
    this.variant = 'fixed';
    this.sprite = null;
    this.edgeWidth = options.edgeWidth ?? 0.12;
    this.edgeColor = options.edgeColor ?? NEUTRAL_GROUND_EDGE;
    this.edgeIntensity = options.edgeIntensity ?? 1.5;
    this.noiseScale = options.noiseScale ?? 96;
    this.maskFalloff = options.maskFalloff ?? 0.7;
    this.maskSquash = options.maskSquash ?? 1;
  }
  apply(filterManager: any, input: unknown, output: unknown, clearMode: unknown): void {
    const variant = variantFor(filterManager.renderer);
    if (variant !== this.variant) { this.variant = variant; (this as any).glProgram = programFor(variant); }
    const sprite = this.sprite, u = this.u;
    u.uMask[2] = sprite ? 1 : 0;
    if (sprite) filterManager.calculateSpriteMatrix(u.uMaskMatrix, sprite);
    filterManager.applyFilter(this, input, output, clearMode);
  }
  /** Erosion, 0 (untouched) to 1 (gone). */
  get progress(): number { return this.params[0]; }
  set progress(value: number) { this.params[0] = value < 0 ? 0 : value > 1 ? 1 : value; }
  get edgeWidth(): number { return this.params[1]; }
  set edgeWidth(value: number) { this.params[1] = Math.max(1e-3, Math.min(1, value)); }
  get edgeIntensity(): number { return this.params[2]; }
  set edgeIntensity(value: number) { this.params[2] = Math.max(0, value); }
  get noiseScale(): number { return this.params[3]; }
  set noiseScale(value: number) { this.params[3] = Math.max(1, value); }
  get maskFalloff(): number { return this.u.uMask[0]; }
  set maskFalloff(value: number) { this.u.uMask[0] = Math.max(0, Math.min(0.999, value)); }
  get maskSquash(): number { return this.u.uMask[1]; }
  set maskSquash(value: number) { this.u.uMask[1] = Math.max(0.05, Math.min(1, value)); }
  get edgeColor(): number { const c = this.u.uEdgeColor; return Math.round(c[0] * 255) << 16 | Math.round(c[1] * 255) << 8 | Math.round(c[2] * 255); }
  set edgeColor(value: number) { const c = this.u.uEdgeColor; c[0] = (value >> 16 & 255) / 255; c[1] = (value >> 8 & 255) / 255; c[2] = (value & 255) / 255; }
  /** Shifts the noise so decals that dissolve side by side do not erode in the same pattern. Any number; only its fraction matters. */
  seed(value: number): void { const o = this.u.uNoiseOffset; o[0] = value * 0.618034 % 1; o[1] = value * 0.414214 % 1; }
}
