// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Engine core library: the blocks every module of the engine builds on, independent of any skill.
// docs/studio/engine-architecture.md is the architecture; docs/zero-gc-pixi-helper.md the per-frame rules.
export { ALPHA_EPSILON, GPU_FRAMES_IN_FLIGHT, VRAM_BUDGET_BYTES, ZERO_GC_BUDGET_BYTES_PER_FRAME, rgba8Bytes } from './budget.js';
export { FixedPool, IndexPool, IntQueue, SLOT_ENDED, SLOT_FREE, SLOT_LIVE, TimelinePool, TypedRing } from './pools.js';
export { COL_ALPHA, COL_ROTATION, COL_SCALE_X, COL_SCALE_Y, COL_X, COL_Y, KEEP_FRAME, SPRITE_STRIDE, SpriteTable, hasPixiFields } from './sprite-table.js';
export type { PixiFields, PixiPointFields, SpriteTableOptions } from './sprite-table.js';
export { CLOCK_DT_MS, CLOCK_TIME_MS, FrameLoop, FramePasses, PHASE_AFTER_RENDER, PHASE_FLUSH, PHASE_UPDATE } from './frame.js';
export {
  MAX_TIERS, ON_FULL_DEGRADE, ON_FULL_QUEUE, ON_FULL_REFUSE, PRESSURE_CRITICAL, PRESSURE_HIGH, PRESSURE_NORMAL, VC_BUSY, VC_CRITICAL_FRAMES, VC_SHED,
  VP_LEVEL, VP_STALL_FRAMES, VRV_BUDGET, VRV_BYTES, VRV_COMMITTED, VRV_OK, VRV_RELEASING, VRV_STATE, VRV_WAITING, VC_DEGRADED, VC_DESTROYED, VC_EVICTIONS, VC_FAILED,
  VC_LOADS, VC_NEVER, VC_WAIT_FRAMES, VL_COMMITTED, VL_EXTERNAL, VL_FRAME, VL_PEAK, VL_RELEASING, VR_LOADING, VR_RELEASING,
  VR_RESIDENT, VR_UNLOADED, VRQ_BUSY, VRQ_LOADING, VRQ_NEVER, VRQ_RESIDENT, VRQ_WAITING, VramError, VramManager,
} from './vram-manager.js';
export type { VramManagerOptions, VramResourceSpec } from './vram-manager.js';
