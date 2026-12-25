// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Canonical V23 5-slot 2.5D depth-sandwich contract and 0x1F bitmask for @lenhonbp/pixijs-vfx-runtime.
// Reconciled with staging/*/*.skill.v2.json (depthSandwich.slots, emitters[].layerSlot) and showcase/src/v23-spec-core.ts.

import { V23_ISO_TILE_HEIGHT_PX, V23_ISO_TILE_WIDTH_PX } from './factory-constants.js';

export type V23LayerSlot = 'GROUND_DECAL' | 'REAR_VFX' | 'FRONT_VFX' | 'BODY_RESIDUAL' | 'DEBRIS_OVERLAY';

/** Ordered V23 slot ranks (0 = backmost ground decal, 4 = frontmost debris overlay). */
export const V23_LAYER_SLOT_RANK = {
  GROUND_DECAL: 0,
  REAR_VFX: 1,
  FRONT_VFX: 2,
  BODY_RESIDUAL: 3,
  DEBRIS_OVERLAY: 4,
} as const;

export type V23LayerSlotRankValue = typeof V23_LAYER_SLOT_RANK[V23LayerSlot];

/** One bit per V23 slot (1 << rank); their union is V23_LAYER_MASK_ALL (0x1F). */
export const V23_LAYER_SLOT_BIT = {
  GROUND_DECAL: 1 << 0,   // 0x01
  REAR_VFX: 1 << 1,       // 0x02
  FRONT_VFX: 1 << 2,      // 0x04
  BODY_RESIDUAL: 1 << 3,  // 0x08
  DEBRIS_OVERLAY: 1 << 4, // 0x10
} as const;

export const V23_LAYER_SLOTS: readonly V23LayerSlot[] = [
  'GROUND_DECAL',
  'REAR_VFX',
  'FRONT_VFX',
  'BODY_RESIDUAL',
  'DEBRIS_OVERLAY',
] as const;

/** Full 5-slot V23 visibility bitmask (0b11111 = 0x1F). */
export const V23_LAYER_MASK_ALL = 0x1f as const;

export { V23_ISO_TILE_HEIGHT_PX, V23_ISO_TILE_WIDTH_PX };

export function v23LayerSlotRank(slot: V23LayerSlot): V23LayerSlotRankValue {
  switch (slot) {
    case 'GROUND_DECAL': return V23_LAYER_SLOT_RANK.GROUND_DECAL;
    case 'REAR_VFX': return V23_LAYER_SLOT_RANK.REAR_VFX;
    case 'FRONT_VFX': return V23_LAYER_SLOT_RANK.FRONT_VFX;
    case 'BODY_RESIDUAL': return V23_LAYER_SLOT_RANK.BODY_RESIDUAL;
    case 'DEBRIS_OVERLAY': return V23_LAYER_SLOT_RANK.DEBRIS_OVERLAY;
  }
}

export function v23LayerSlotBit(slot: V23LayerSlot): number {
  return 1 << v23LayerSlotRank(slot);
}

/** Normalizes any mask to the 5 valid V23 slot bits (0x1F). */
export function normalizeV23LayerMask(mask: number): number {
  return (mask | 0) & V23_LAYER_MASK_ALL;
}

export function v23MaskHasSlot(mask: number, slot: V23LayerSlot): boolean {
  return ((mask & V23_LAYER_MASK_ALL) & (1 << v23LayerSlotRank(slot))) !== 0;
}

export function v23MaskAllowsRank(mask: number, rank: number): boolean {
  if (rank < 0 || rank > 4) return false;
  return ((mask & V23_LAYER_MASK_ALL) & (1 << rank)) !== 0;
}

/** Isometric depth sort key matching V23 IsoDepthSandwichPool (GROUND_DECAL always sorts below actor rows). */
export function v23IsoDepthSortKey(
  worldX: number,
  worldY: number,
  slotRank: number,
  tileW: number = V23_ISO_TILE_WIDTH_PX,
  tileH: number = V23_ISO_TILE_HEIGHT_PX,
): number {
  const tileY = Math.floor(worldY / tileH);
  const tileX = Math.floor(worldX / tileW);
  if (slotRank === V23_LAYER_SLOT_RANK.GROUND_DECAL) {
    return -1e9 + tileY * 1024 + tileX;
  }
  return (tileY * 4096 + tileX) * 8 + slotRank;
}
