// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Skill factory: play any skill from `lenhon-skill/1` metadata (JSON or .vfxb) with no per-skill code.
// docs/studio/skill-factory.md is the architecture; docs/studio/xianxia-preflight.md the checklist before a new skill.
export * from './recipe.js';
export { IN_CASTER_H, IN_CASTER_X, IN_CASTER_Y, IN_CONTACT_MS, IN_SEED, IN_STRIDE, IN_TARGET_H, IN_TARGET_X, IN_TARGET_Y, IN_WHIFF, CHEST_FRACTION, SkillState, beatAt } from './state.js';
export type { SkillStateOptions } from './state.js';
export { SkillFactory, SkillRuntime } from './runtime.js';
export type { SkillRuntimeOptions } from './runtime.js';
export { checkSheetBytes, imageHeaderSize, loadSkillContainer, parseRecipe, readSkillContainer, texturesFromAtlas, writeSkillContainer } from './vfxb.js';
export { REQ_BUSY, REQ_LOADING, REQ_NEVER, REQ_RESIDENT, REQ_WAITING, RES_LOADING, RES_RELEASING, RES_RESIDENT, RES_UNLOADED, VramResidency } from './residency.js';
export type { ResidencyLoader, VramResidencyOptions } from './residency.js';
export type { SkillAtlas } from './vfxb.js';
