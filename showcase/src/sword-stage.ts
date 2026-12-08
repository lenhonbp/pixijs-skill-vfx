// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import type { InstancedPack } from '../../runtime/src/index';
import { clamp01, ease } from './stick-core';

export const SWORD_FIRST_FRAME = 90;
const DUMMY_CHEST_RATIO = 70 / 120; // marked centre of the training dummy, measured from the sole pivot
export interface SwordStagePose { lift: number; targetX: number; targetScale: number; targetHeight: number; flash: number; shakeX: number; shakeY: number }
export const swordStagePose = (): SwordStagePose => ({ lift: 0, targetX: 0, targetScale: 1, targetHeight: 120, flash: 0, shakeX: 0, shakeY: 0 });

/** Extract the sword's projected tip once. Only the actor rig consumes this track; the effect and its ground anchors remain untouched. */
export function swordStageOf(pack: Pick<InstancedPack, 'manifest' | 'track'>) {
  const { manifest, track } = pack, part = track.local;
  const first = manifest.impact?.events;
  if (!Array.isArray(first)) return undefined;
  const body = first.find(e => e.event === 'contact'), slam = manifest.impact?.contactFrame;
  if (!body || body.frame !== SWORD_FIRST_FRAME || !Number.isInteger(slam) || slam! <= body.frame || slam! >= track.frameCount) return undefined;
  const end = slam!, tips = new Float32Array((end - body.frame + 1) * 2);
  for (let f = body.frame; f <= end; f++) {
    let found = false;
    for (let r = part.offsets[f]; r < part.offsets[f + 1]; r++) {
      const b = r * 4, q = r * 11, data = part.floats;
      if (part.bytes[b] !== 1 || !manifest.cells[part.bytes[b + 3]].id.startsWith('crowns.')) continue;
      const i = (f - body.frame) * 2;
      tips[i] = data[q] + 0.5 * data[q + 2] + data[q + 4];
      tips[i + 1] = data[q + 1] + 0.5 * data[q + 3] + data[q + 5];
      found = true;
      break;
    }
    if (!found) return undefined;
  }
  return { first: body.frame as number, end, tips, shake: track.shake, initialHeight: -tips[1] / DUMMY_CHEST_RATIO };
}
export type SwordStage = NonNullable<ReturnType<typeof swordStageOf>>;

export function sampleSwordStage(out: SwordStagePose, rig: SwordStage, frame: number, authoredMs: number, shake: boolean): void {
  out.lift = 18 * ease(clamp01(authoredMs / 850)) * (1 - ease(clamp01((authoredMs - 4070) / 1000)));
  out.targetHeight = rig.initialHeight;
  out.targetX = rig.tips[0];
  const k = (Math.max(rig.first, Math.min(frame, rig.end)) - rig.first) * 2;
  const recovery = ease(clamp01((authoredMs - 4250) / 780));
  out.targetScale = 1 + (rig.tips[k + 1] / rig.tips[1] - 1) * (1 - recovery);
  out.flash = frame === rig.first || frame === rig.first + 1 ? 0.45 : frame === rig.end ? 0.9 : 0;
  out.shakeX = shake ? rig.shake[frame * 2] : 0;
  out.shakeY = shake ? rig.shake[frame * 2 + 1] : 0;
}
