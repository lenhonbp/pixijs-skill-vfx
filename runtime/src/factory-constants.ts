// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// GENERATED, DO NOT EDIT. These constants are defined once, upstream, and shared with the tools that bake the packs.
// A change starts there; runtime/test/factory-constants.test.mjs fails when this file is edited or a module redefines a value.
// body-sha256: 2784614fa89df25914e17cce03b1245bec010ad4b7b4da88dd5b414f8ba0fbd4

/** Freezes nested tables too, so no caller can change a shared constant. */
const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};

export const PortableEffectState = /* @__PURE__ */ freeze({ IDLE: 0, WARMED: 1, ACTIVE: 2, PAUSED: 3, DISPOSED: 4 } as const);
export const PortableStateField = /* @__PURE__ */ freeze({ ELAPSED_MS: 0, DURATION_MS: 1, SPEED: 2, FROM_X: 3, FROM_Y: 4, TO_X: 5, TO_Y: 6, NORMALIZED_T: 7, DT_MS: 8 } as const);
export const PortableIntField = /* @__PURE__ */ freeze({ LIFECYCLE: 0, LAYER_MASK: 1, SEED: 2 } as const);
export const CONTACTS_SCHEMA_VERSION = '1.0.0' as const;
export const CONTACT_TYPES = /* @__PURE__ */ freeze(['hit', 'impact', 'dot', 'tick', 'burst', 'shockwave', 'shatter', 'custom'] as const);
export const CONTACT_TYPE_CODE = /* @__PURE__ */ freeze({ hit: 0, impact: 1, dot: 2, tick: 3, burst: 4, shockwave: 5, shatter: 6, custom: 7 } as const);
export const RibbonUniform = /* @__PURE__ */ freeze({
  TIME: 0,
  PROGRESS: 1,
  DISSOLVE: 2,
  UV_DISTORT: 3,
  EDGE_SOFTNESS: 4,
  GLOW_BOOST: 5,
  CORE_R: 6,
  CORE_G: 7,
  CORE_B: 8,
  MAIN_R: 9,
  MAIN_G: 10,
  MAIN_B: 11,
  RIM_R: 12,
  RIM_G: 13,
  RIM_B: 14,
  ALPHA: 15,
} as const);
export const RIBBON_UNIFORM_FLOATS = 16 as const;
export const RIBBON_DEFAULT_PALETTE = /* @__PURE__ */ freeze({ core: 0xe6c387, main: 0x48c7a6, rim: 0x14171a } as const);
export const ANCHOR_NAMES = /* @__PURE__ */ freeze(['feet_ground', 'chest', 'head', 'mouth', 'hand_r', 'hand_l', 'weapon_tip', 'back', 'overhead'] as const);
export const ANCHOR_MAP = /* @__PURE__ */ freeze({
  feet_ground: { x: 0, y: 0 },
  chest: { x: 0.05, y: 0.55 },
  head: { x: 0.05, y: 0.9 },
  mouth: { x: 0.15, y: 0.85 },
  hand_r: { x: 0.3, y: 0.62 },
  hand_l: { x: -0.18, y: 0.58 },
  weapon_tip: { x: 0.55, y: 0.7 },
  back: { x: -0.12, y: 0.6 },
  overhead: { x: 0, y: 1.15 },
} as const);
export const ANCHOR_FALLBACKS = /* @__PURE__ */ freeze({
  feet_ground: [],
  chest: ['feet_ground'],
  head: ['chest', 'feet_ground'],
  mouth: ['head', 'chest', 'feet_ground'],
  hand_r: ['chest', 'feet_ground'],
  hand_l: ['hand_r', 'chest', 'feet_ground'],
  weapon_tip: ['hand_r', 'chest', 'feet_ground'],
  back: ['chest', 'feet_ground'],
  overhead: ['head', 'chest', 'feet_ground'],
} as const);
export const SKELETON_ALIASES = /* @__PURE__ */ freeze({
  feet_ground: ['root', 'feet', 'ground'],
  chest: ['chest', 'spine2', 'spine_02', 'mixamorig:spine2', 'upperchest', 'torso'],
  head: ['head', 'mixamorig:head'],
  mouth: ['mouth', 'jaw', 'mixamorig:headtop_end'],
  hand_r: ['hand_r', 'hand.r', 'r_hand', 'righthand', 'mixamorig:righthand', 'hand_right'],
  hand_l: ['hand_l', 'hand.l', 'l_hand', 'lefthand', 'mixamorig:lefthand', 'hand_left'],
  weapon_tip: ['weapon_tip', 'weapon', 'sword_tip', 'blade_tip', 'staff_tip'],
  back: ['back', 'spine', 'spine1', 'mixamorig:spine1'],
  overhead: ['overhead', 'head_top', 'headtop_end'],
} as const);
export const RAMP_PRESETS = /* @__PURE__ */ freeze([
  { id: 'kim', aliases: ['metal'], stops: [[0, 0], [0.3, 0x8a6a2a], [0.65, 0xffe08a], [1, 0xffffff]] },
  { id: 'moc', aliases: ['wood', 'nature'], stops: [[0, 0], [0.3, 0x2c6b24], [0.65, 0x7ee05a], [1, 0xf2ffd8]] },
  { id: 'thuy', aliases: ['water', 'ice'], stops: [[0, 0], [0.3, 0x174a9a], [0.65, 0x4fc3ff], [1, 0xeaffff]] },
  { id: 'hoa', aliases: ['fire'], stops: [[0, 0], [0.3, 0x8a1a05], [0.65, 0xff7a1a], [1, 0xfff3c4]] },
  { id: 'tho', aliases: ['earth', 'stone'], stops: [[0, 0], [0.3, 0x5a3a1a], [0.65, 0xd9a050], [1, 0xfff0d0]] },
  { id: 'loi', aliases: ['lightning', 'storm'], stops: [[0, 0], [0.3, 0x3a2a9a], [0.65, 0xa8b4ff], [1, 0xffffff]] },
  { id: 'phong', aliases: ['wind'], stops: [[0, 0], [0.3, 0x2a7f78], [0.65, 0x8ff0d0], [1, 0xffffff]] },
  { id: 'gold', aliases: [], stops: [[0, 0], [0.3, 0x5a3a08], [0.65, 0xffc23a], [1, 0xfff6d0]] },
  { id: 'crimson', aliases: [], stops: [[0, 0], [0.3, 0x400408], [0.65, 0xd01030], [1, 0xffd0b0]] },
  { id: 'cyan', aliases: [], stops: [[0, 0], [0.3, 0x06304a], [0.65, 0x22d4ff], [1, 0xe8ffff]] },
] as const);
export const V23_ISO_TILE_WIDTH_PX = 64 as const;
export const V23_ISO_TILE_HEIGHT_PX = 32 as const;
export const SFX_MAX_ONSET_TOLERANCE_MS = 5 as const;
