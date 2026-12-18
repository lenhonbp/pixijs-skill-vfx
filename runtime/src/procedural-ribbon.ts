// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Nightglass-compatible Zero-GC procedural triangle-strip mesh ribbon & custom GLSL shader pipeline.

export const RIBBON_UNIFORM_FLOATS = 16 as const;

export const RibbonUniform = {
  TIME: 0,
  PROGRESS: 1,
  DISSOLVE: 2,
  UV_DISTORT: 3,
  EDGE_SOFTNESS: 4,
  GLOW_BOOST: 5,
  ALPHA: 6,
  CORE_R: 7,
  CORE_G: 8,
  CORE_B: 9,
  MAIN_R: 10,
  MAIN_G: 11,
  MAIN_B: 12,
  RIM_R: 13,
  RIM_G: 14,
  RIM_B: 15,
} as const;

export const NIGHTGLASS_RIBBON_VERT_GLSL1 = `
precision highp float;

attribute vec2 aPosition;
attribute vec2 aUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

varying vec2 vUV;

void main() {
  vUV = aUV;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec3 pos = mvp * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`.trim();

export const NIGHTGLASS_RIBBON_FRAG_GLSL1 = `
precision highp float;

varying vec2 vUV;

uniform float uTime;
uniform float uProgress;
uniform float uDissolve;
uniform float uUvDistort;
uniform float uEdgeSoftness;
uniform float uGlowBoost;
uniform float uAlpha;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;
uniform vec3 uRimColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = vUV;
  float n1 = valueNoise(vec2(uv.x * 6.0 - uTime * 3.5, uv.y * 4.0));
  float n2 = valueNoise(vec2(uv.x * 14.0 - uTime * 7.0, uv.y * 8.0 + 3.1));
  float noise = n1 * 0.65 + n2 * 0.35;

  float distort = (noise - 0.5) * uUvDistort;
  float crossDist = abs((uv.y + distort) - 0.5) * 2.0;

  float edge = 1.0 - smoothstep(max(0.01, 1.0 - uEdgeSoftness), 1.0, crossDist);
  float headMask = smoothstep(0.0, 0.08, uv.x) * (1.0 - smoothstep(uProgress, min(1.0, uProgress + 0.14), uv.x));
  float dissolveMask = smoothstep(uDissolve, uDissolve + 0.22, noise + (1.0 - crossDist) * 0.35);

  float body = edge * headMask * dissolveMask;
  if (body <= 0.002) discard;

  float coreFactor = 1.0 - smoothstep(0.0, 0.38, crossDist);
  vec3 col = mix(uRimColor, uMainColor, smoothstep(0.15, 0.7, body));
  col = mix(col, uCoreColor, coreFactor) * uGlowBoost;

  float outAlpha = clamp(body * uAlpha, 0.0, 1.0);
  gl_FragColor = vec4(col * outAlpha, outAlpha);
}
`.trim();

export const NIGHTGLASS_RIBBON_VERT_GLSL3 = `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;

void main() {
  vUV = aUV;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec3 pos = mvp * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`.trim();

export const NIGHTGLASS_RIBBON_FRAG_GLSL3 = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 fragColor;

uniform float uTime;
uniform float uProgress;
uniform float uDissolve;
uniform float uUvDistort;
uniform float uEdgeSoftness;
uniform float uGlowBoost;
uniform float uAlpha;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;
uniform vec3 uRimColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = vUV;
  float n1 = valueNoise(vec2(uv.x * 6.0 - uTime * 3.5, uv.y * 4.0));
  float n2 = valueNoise(vec2(uv.x * 14.0 - uTime * 7.0, uv.y * 8.0 + 3.1));
  float noise = n1 * 0.65 + n2 * 0.35;

  float distort = (noise - 0.5) * uUvDistort;
  float crossDist = abs((uv.y + distort) - 0.5) * 2.0;

  float edge = 1.0 - smoothstep(max(0.01, 1.0 - uEdgeSoftness), 1.0, crossDist);
  float headMask = smoothstep(0.0, 0.08, uv.x) * (1.0 - smoothstep(uProgress, min(1.0, uProgress + 0.14), uv.x));
  float dissolveMask = smoothstep(uDissolve, uDissolve + 0.22, noise + (1.0 - crossDist) * 0.35);

  float body = edge * headMask * dissolveMask;
  if (body <= 0.002) discard;

  float coreFactor = 1.0 - smoothstep(0.0, 0.38, crossDist);
  vec3 col = mix(uRimColor, uMainColor, smoothstep(0.15, 0.7, body));
  col = mix(col, uCoreColor, coreFactor) * uGlowBoost;

  float outAlpha = clamp(body * uAlpha, 0.0, 1.0);
  fragColor = vec4(col * outAlpha, outAlpha);
}
`.trim();

/**
 * Zero-GC pre-allocated procedural triangle-strip mesh geometry & uniform buffer container.
 */
export class ProceduralRibbonMeshBuffers {
  readonly maxSegments: number;
  readonly vertexCount: number;
  readonly indexCount: number;
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array;
  readonly uniforms: Float32Array;
  readonly arcParams: Float64Array;
  activeSegments = 0;

  constructor(maxSegments: number) {
    if (!Number.isInteger(maxSegments) || maxSegments < 1 || maxSegments > 4096) {
      throw new Error(`ProceduralRibbonMeshBuffers: maxSegments must be an integer in [1, 4096], got ${maxSegments}`);
    }
    this.maxSegments = maxSegments;
    const pts = maxSegments + 1;
    this.vertexCount = pts * 2;
    this.indexCount = maxSegments * 6;
    this.positions = new Float32Array(this.vertexCount * 2);
    this.uvs = new Float32Array(this.vertexCount * 2);
    this.indices = new Uint16Array(this.indexCount);
    this.uniforms = new Float32Array(RIBBON_UNIFORM_FLOATS);
    this.arcParams = new Float64Array(8);

    for (let i = 0; i < maxSegments; i++) {
      const v0 = i * 2;
      const v1 = v0 + 1;
      const v2 = v0 + 2;
      const v3 = v0 + 3;
      const o = i * 6;
      this.indices[o] = v0;
      this.indices[o + 1] = v1;
      this.indices[o + 2] = v2;
      this.indices[o + 3] = v2;
      this.indices[o + 4] = v1;
      this.indices[o + 5] = v3;
    }

    this.uniforms[RibbonUniform.PROGRESS] = 1;
    this.uniforms[RibbonUniform.DISSOLVE] = 0;
    this.uniforms[RibbonUniform.UV_DISTORT] = 0.08;
    this.uniforms[RibbonUniform.EDGE_SOFTNESS] = 0.18;
    this.uniforms[RibbonUniform.GLOW_BOOST] = 1.4;
    this.uniforms[RibbonUniform.ALPHA] = 1;
    this.setPaletteRgb(0xffffff, 0xffe08a, 0x7a2410);
  }

  setPaletteRgb(coreHex: number, mainHex: number, rimHex: number): void {
    const u = this.uniforms;
    u[RibbonUniform.CORE_R] = ((coreHex >> 16) & 0xff) / 255;
    u[RibbonUniform.CORE_G] = ((coreHex >> 8) & 0xff) / 255;
    u[RibbonUniform.CORE_B] = (coreHex & 0xff) / 255;
    u[RibbonUniform.MAIN_R] = ((mainHex >> 16) & 0xff) / 255;
    u[RibbonUniform.MAIN_G] = ((mainHex >> 8) & 0xff) / 255;
    u[RibbonUniform.MAIN_B] = (mainHex & 0xff) / 255;
    u[RibbonUniform.RIM_R] = ((rimHex >> 16) & 0xff) / 255;
    u[RibbonUniform.RIM_G] = ((rimHex >> 8) & 0xff) / 255;
    u[RibbonUniform.RIM_B] = (rimHex & 0xff) / 255;
  }

  setShaderUniforms(
    time: number,
    progress: number,
    dissolve: number,
    uvDistort: number,
    edgeSoftness: number,
    glowBoost: number,
    alpha: number,
  ): void {
    const u = this.uniforms;
    u[RibbonUniform.TIME] = time;
    u[RibbonUniform.PROGRESS] = progress;
    u[RibbonUniform.DISSOLVE] = dissolve;
    u[RibbonUniform.UV_DISTORT] = uvDistort;
    u[RibbonUniform.EDGE_SOFTNESS] = edgeSoftness;
    u[RibbonUniform.GLOW_BOOST] = glowBoost;
    u[RibbonUniform.ALPHA] = alpha;
  }

  buildSlashRibbonFromSpine(
    spineXY: Float32Array,
    pointCount: number,
    halfWidth: number,
    taperTail = 0.15,
    taperHead = 0.25,
  ): number {
    const maxPts = this.maxSegments + 1;
    const n = pointCount < 2 ? 0 : pointCount > maxPts ? maxPts : pointCount;
    if (n < 2) {
      this.activeSegments = 0;
      this.positions.fill(0);
      return 0;
    }
    const pos = this.positions;
    const uv = this.uvs;
    const invDenom = 1 / (n - 1);
    let lastX = 0;
    let lastY = 0;

    for (let i = 0; i < n; i++) {
      const px = spineXY[i * 2];
      const py = spineXY[i * 2 + 1];
      lastX = px;
      lastY = py;
      const prevIdx = i > 0 ? i - 1 : 0;
      const nextIdx = i < n - 1 ? i + 1 : n - 1;
      let tx = spineXY[nextIdx * 2] - spineXY[prevIdx * 2];
      let ty = spineXY[nextIdx * 2 + 1] - spineXY[prevIdx * 2 + 1];
      const len = Math.sqrt(tx * tx + ty * ty);
      if (len > 1e-6) {
        tx /= len;
        ty /= len;
      } else {
        tx = 1;
        ty = 0;
      }
      const nx = -ty;
      const ny = tx;
      const u = i * invDenom;
      let widthScale = 1;
      if (n > 2) {
        if (u < taperTail && taperTail > 0) widthScale = u / taperTail;
        else if (u > 1 - taperHead && taperHead > 0) widthScale = (1 - u) / taperHead;
      }
      const hw = halfWidth * (widthScale < 0 ? 0 : widthScale);

      const vo = i * 4;
      pos[vo] = px + nx * hw;
      pos[vo + 1] = py + ny * hw;
      pos[vo + 2] = px - nx * hw;
      pos[vo + 3] = py - ny * hw;
      uv[vo] = u;
      uv[vo + 1] = 0;
      uv[vo + 2] = u;
      uv[vo + 3] = 1;
    }

    for (let i = n; i < maxPts; i++) {
      const vo = i * 4;
      pos[vo] = lastX;
      pos[vo + 1] = lastY;
      pos[vo + 2] = lastX;
      pos[vo + 3] = lastY;
      uv[vo] = 1;
      uv[vo + 1] = 0;
      uv[vo + 2] = 1;
      uv[vo + 3] = 1;
    }

    this.activeSegments = n - 1;
    return this.activeSegments;
  }

  buildCrescentArc(
    cx: number,
    cy: number,
    radiusX: number,
    radiusY: number,
    startAngle: number,
    sweepAngle: number,
    maxThickness: number,
    segments = this.maxSegments,
  ): number {
    const p = this.arcParams;
    p[0] = cx;
    p[1] = cy;
    p[2] = radiusX;
    p[3] = radiusY;
    p[4] = startAngle;
    p[5] = sweepAngle;
    p[6] = maxThickness;
    p[7] = segments;
    return this.buildCrescentArcFromParams();
  }

  buildCrescentArcFromParams(): number {
    const p = this.arcParams;
    const cx = p[0];
    const cy = p[1];
    const radiusX = p[2];
    const radiusY = p[3];
    const startAngle = p[4];
    const sweepAngle = p[5];
    const maxThickness = p[6];
    const segments = p[7] | 0;
    const segs = segments < 1 ? 1 : segments > this.maxSegments ? this.maxSegments : segments;
    const pts = segs + 1;
    const maxPts = this.maxSegments + 1;
    const pos = this.positions;
    const uv = this.uvs;
    const inv = 1 / segs;
    const ratio = radiusX > 1e-6 ? radiusY / radiusX : 1;
    let lastX = cx;
    let lastY = cy;

    for (let i = 0; i < pts; i++) {
      const u = i * inv;
      const angle = startAngle + sweepAngle * u;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const profile = segs === 1 ? 1 : Math.sin(Math.PI * u);
      const thick = maxThickness * profile;
      const outerRx = radiusX + thick * 0.5;
      const outerRy = radiusY + thick * 0.5 * ratio;
      const innerRx = Math.max(0, radiusX - thick * 0.5);
      const innerRy = Math.max(0, radiusY - thick * 0.5 * ratio);

      const ox = cx + ca * outerRx;
      const oy = cy + sa * outerRy;
      const ix = cx + ca * innerRx;
      const iy = cy + sa * innerRy;
      lastX = ox;
      lastY = oy;

      const vo = i * 4;
      pos[vo] = ox;
      pos[vo + 1] = oy;
      pos[vo + 2] = ix;
      pos[vo + 3] = iy;
      uv[vo] = u;
      uv[vo + 1] = 0;
      uv[vo + 2] = u;
      uv[vo + 3] = 1;
    }

    for (let i = pts; i < maxPts; i++) {
      const vo = i * 4;
      pos[vo] = lastX;
      pos[vo + 1] = lastY;
      pos[vo + 2] = lastX;
      pos[vo + 3] = lastY;
      uv[vo] = 1;
      uv[vo + 1] = 0;
      uv[vo + 2] = 1;
      uv[vo + 3] = 1;
    }

    this.activeSegments = segs;
    return segs;
  }
}
