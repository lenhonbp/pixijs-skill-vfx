// SPDX-License-Identifier: MIT
import type { Container } from 'pixi.js';
import { createStick } from './stick';
import { N, NX } from './stick-core';
import { sampleTramMaReceiver } from './tram-ma-receiver';
import type { PreviewSideArt } from './tram-ma-preview';

export function qaSideArt(parent: Container): PreviewSideArt {
  const squat = .57735;
  const rig = createStick(parent, squat);
  const pose = new Float64Array(N), face = new Float64Array(NX);
  rig.root.scale.set(.90);
  rig.root.label = parent.label + '-figure';
  return {
    body: rig.root,
    faceToward(dx, dy) { rig.setFacing(Math.atan2(dy / squat, dx) * 180 / Math.PI); },
    draw(age) {
      // The parent carries wave displacement. The rig adds a planted step
      // and brace, not a second impulse or an effect painted over its feet.
      sampleTramMaReceiver(pose, face, age, 0, 0);
      rig.drawPose(0, 0, pose, face, Math.max(0, age));
    },
    destroy() { rig.destroy(); },
  };
}
