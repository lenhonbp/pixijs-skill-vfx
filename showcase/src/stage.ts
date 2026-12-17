// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { ActorPose, CueEvent } from '../../runtime/src/index';
import type { SwordStagePose } from './sword-stage';
import { type Timeline, createStick, facingOf, type StickRig } from './stick';
import { N, NX } from './stick-core';
import { sampleTramMaReceiver } from './tram-ma-receiver';
import { sampleTramMaCaster } from './tram-ma-caster';
import { tramMaCasterLift } from '../../runtime/src/tram-ma-cadence';

function painted(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, density = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = width * density; canvas.height = height * density;
  const ctx = canvas.getContext('2d')!; ctx.scale(density, density); draw(ctx);
  const sprite = new Sprite(Texture.from(canvas)); sprite.width = width; sprite.height = height;
  return sprite;
}

/** The room and the round arena the units stand on, painted in the same ground projection as the actors and the compass. */
function atmosphere(ground: Ground) {
  const { centre, range, squash } = ground, radius = range / 2 + 62;
  return painted(1000, 580, ctx => {
    const ellipse = (r: number, dy = 0) => ctx.ellipse(centre.x, centre.y + dy, r, r * squash, 0, 0, Math.PI * 2);
    const sky = ctx.createLinearGradient(0, 0, 0, 580);
    sky.addColorStop(0, '#070c15'); sky.addColorStop(0.45, '#18212c'); sky.addColorStop(1, '#0a0f17');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, 1000, 580);
    // Distant ridges, kept low in contrast: they only give the room some depth.
    for (let layer = 0; layer < 3; layer++) {
      ctx.fillStyle = ['#141d28', '#101923', '#0d151e'][layer];
      ctx.beginPath(); ctx.moveTo(0, 320);
      for (let x = 0; x <= 1050; x += 35) ctx.lineTo(x, 205 + layer * 22 + Math.sin(x * 0.013 + layer) * 24 + Math.sin(x * 0.037) * 10);
      ctx.lineTo(1000, 340); ctx.lineTo(0, 340); ctx.fill();
    }
    const haze = ctx.createLinearGradient(0, 235, 0, 345);
    haze.addColorStop(0, '#9fb0b800'); haze.addColorStop(0.6, '#9fb0b81f'); haze.addColorStop(1, '#9fb0b800');
    ctx.fillStyle = haze; ctx.fillRect(0, 235, 1000, 110);
    const floor = ctx.createLinearGradient(0, 292, 0, 580);
    floor.addColorStop(0, '#1b222a'); floor.addColorStop(1, '#0b1017');
    ctx.fillStyle = floor; ctx.fillRect(0, 292, 1000, 288);
    // A pool of light on the floor, then the contact shadow of the arena.
    ctx.save(); ctx.translate(centre.x, centre.y); ctx.scale(1, squash);
    const pool = ctx.createRadialGradient(0, 0, 30, 0, 0, 430);
    pool.addColorStop(0, '#e0cf9f2a'); pool.addColorStop(0.55, '#b9bdad0e'); pool.addColorStop(1, '#c1b68a00');
    ctx.fillStyle = pool; ctx.fillRect(-500, -500, 1000, 1000);
    const contact = ctx.createRadialGradient(0, 24 / squash, radius * 0.9, 0, 24 / squash, radius * 1.18);
    contact.addColorStop(0, '#000000b8'); contact.addColorStop(1, '#00000000');
    ctx.fillStyle = contact; ctx.fillRect(-500, -500, 1000, 1000);
    ctx.restore();
    // The arena: a slab with a visible edge.
    const thickness = 13;
    ctx.beginPath(); ellipse(radius, thickness); ctx.rect(centre.x - radius, centre.y, radius * 2, thickness);
    const side = ctx.createLinearGradient(0, centre.y, 0, centre.y + radius * squash + thickness);
    side.addColorStop(0, '#2a323a'); side.addColorStop(1, '#0c1116');
    ctx.fillStyle = side; ctx.fill();
    ctx.save(); ctx.translate(centre.x, centre.y); ctx.scale(1, squash);
    const top = ctx.createRadialGradient(0, -radius * 0.12, 10, 0, 0, radius);
    top.addColorStop(0, '#323a43'); top.addColorStop(0.7, '#262d35'); top.addColorStop(1, '#1b2128');
    ctx.fillStyle = top; ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill();
    ctx.clip();
    let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) { // fine stone grain, deterministic
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * radius;
      ctx.fillStyle = random() > 0.5 ? '#ffffff08' : '#00000012'; ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.6, 1.6);
    }
    const sheen = ctx.createLinearGradient(-radius, -radius, radius * 0.6, radius * 0.6);
    sheen.addColorStop(0, '#ffffff12'); sheen.addColorStop(0.5, '#ffffff00');
    ctx.fillStyle = sheen; ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
    // Eight spokes and rim marks, one per cast direction, plus two faint inner rings.
    ctx.save(); ctx.translate(centre.x, centre.y); ctx.scale(1, squash);
    ctx.lineCap = 'round';
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      ctx.strokeStyle = '#d6b4770f'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c * 34, s * 34); ctx.lineTo(c * (radius - 16), s * (radius - 16)); ctx.stroke();
      ctx.strokeStyle = '#d6b47766'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c * (radius - 14), s * (radius - 14)); ctx.lineTo(c * (radius - 3), s * (radius - 3)); ctx.stroke();
    }
    for (const r of [range * 0.25, range / 2 + 26]) { ctx.strokeStyle = '#d6b47714'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = '#d6b4774d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#d6b47714'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, radius - 7, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    const vignette = ctx.createRadialGradient(500, 320, 150, 500, 320, 600);
    vignette.addColorStop(0, '#070b1200'); vignette.addColorStop(1, '#070b12e0'); ctx.fillStyle = vignette; ctx.fillRect(0, 0, 1000, 580);
  });
}
/** The ground the actors stand on: both always stand on opposite stations of a ring of diameter `range`, squashed by `squash`. */
export interface Ground { centre: { x: number; y: number }; range: number; squash: number }
export function createStage(world: Container, from: { x: number; y: number }, to: { x: number; y: number }, art: { dummy: Texture }, ground: Ground) {
  // The painted room is 1000 × 580; when the camera pulls back for a tall effect it continues in the colour its vignetted edges fade to.
  // Its edges fade into that colour as the camera pulls back (`edge.alpha`), so the home framing looks exactly as painted.
  const backdrop = new Container(), edge = painted(1000, 580, ctx => {
    for (const [x0, y0, x1, y1] of [[0, 0, 0, 90], [0, 580, 0, 490], [0, 0, 140, 0], [1000, 0, 860, 0]]) {
      const fade = ctx.createLinearGradient(x0, y0, x1, y1);
      fade.addColorStop(0, '#04070bff'); fade.addColorStop(1, '#04070b00'); ctx.fillStyle = fade; ctx.fillRect(0, 0, 1000, 580);
    }
  }, 1);
  edge.alpha = 0;
  backdrop.addChild(new Graphics().rect(-1500, -1500, 4000, 3580).fill(0x04070b), atmosphere(ground), edge); world.addChild(backdrop);
  // Eight-way compass painted on the floor in the same projection as the actors and the baked effects.
  const compass = new Graphics(); world.addChild(compass);
  let sideFacing = 1; // the training dummy's art is drawn from one side: a pure up or down cast keeps the side it last faced
  function updateFacing() { const dx = to.x - from.x; if (Math.abs(dx) > 1) sideFacing = dx > 0 ? 1 : -1; }
  const stationA = { x: 0, y: 0 }, stationB = { x: 0, y: 0 };
  function drawCompass() {
    const { centre, range, squash } = ground, radius = range / 2;
    const station = (k: number, out: { x: number; y: number }) => {
      const ang = k * Math.PI / 4;
      out.x = centre.x + Math.cos(ang) * radius;
      out.y = centre.y + Math.sin(ang) * radius * squash;
    };
    const aimStep = Math.round(Math.atan2((to.y - from.y) / squash, to.x - from.x) * 180 / Math.PI / 45);
    const target = aimStep === -4 ? 4 : aimStep, source = target > 0 ? target - 4 : target + 4;
    compass.clear();
    compass.ellipse(centre.x, centre.y, radius, radius * squash).stroke({ color: 0xd6b477, width: 1.3, alpha: 0.34 });
    for (let k = -3; k <= 4; k++) {
      station(k, stationA);
      const x = stationA.x, y = stationA.y, on = k === target, from_ = k === source;
      compass.ellipse(x, y, on ? 18 : 13, (on ? 18 : 13) * squash).fill({ color: 0xd6b477, alpha: on ? 0.24 : 0.09 }).stroke({ color: 0xd6b477, width: on ? 1.8 : 1.1, alpha: on ? 0.95 : from_ ? 0.6 : 0.34 });
      if (on) compass.ellipse(x, y, 27, 27 * squash).stroke({ color: 0xd6b477, width: 1, alpha: 0.3 });
    }
    station(source, stationA); station(target, stationB);
    const dx = stationB.x - stationA.x, dy = stationB.y - stationA.y, length = Math.sqrt(dx * dx + dy * dy);
    for (let at = 14; at < length - 14; at += 14) { // dashed aim line from the caster to the target
      const t0 = at / length, t1 = Math.min(length - 14, at + 7) / length;
      compass.moveTo(stationA.x + dx * t0, stationA.y + dy * t0).lineTo(stationA.x + dx * t1, stationA.y + dy * t1);
    }
    compass.stroke({ color: 0xd6b477, width: 1.2, alpha: 0.28 });
  }
  updateFacing();
  const glow = painted(180, 180, ctx => {
    const g = ctx.createRadialGradient(90, 90, 0, 90, 90, 90);
    g.addColorStop(0, '#ffffffff'); g.addColorStop(0.15, '#ffffff90'); g.addColorStop(0.5, '#ffffff20'); g.addColorStop(1, '#ffffff00');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 180, 180);
  });
  const shadowTexture = painted(100, 40, ctx => {
    ctx.scale(1, 0.4); const g = ctx.createRadialGradient(50, 50, 4, 50, 50, 50);
    g.addColorStop(0, '#000000a8'); g.addColorStop(1, '#00000000'); ctx.fillStyle = g; ctx.fillRect(0, 0, 100, 100);
  }).texture;
  const shadow = (point: { x: number; y: number }) => {
    const s = new Sprite(shadowTexture); s.anchor.set(0.5); s.position.set(point.x, point.y + 3); s.width = 90; s.height = 32; world.addChild(s); return s;
  };
  const casterShadow = shadow(from), dummyShadow = shadow(to);
  const floorFlash = new Sprite(glow.texture); floorFlash.anchor.set(0.5); floorFlash.position.set(to.x, to.y); floorFlash.width = 300; floorFlash.height = 95; floorFlash.blendMode = 'add'; floorFlash.alpha = 0; world.addChild(floorFlash);
  // The caster is the shared stick figure (stick.ts): a skeleton turned to the aim, posed from the playback clock and the
  // pack's windup / release cues. Its root container stands on the caster's feet.
  const rig = createStick(world, ground.squash), caster = rig.root;
  const dummy = new Container();
  dummy.position.set(to.x, to.y);
  const figure = (texture: Texture, parent: Container) => {
    const s = new Sprite(texture); s.anchor.set(0.5, 1); s.width = 80; s.height = 120; parent.addChild(s); return s;
  };
  const dummyArt = figure(art.dummy, dummy);
  const dummyFlash = figure(art.dummy, dummy); dummyFlash.blendMode = 'add'; dummyFlash.alpha = 0;
  world.addChild(dummy);
  const motes = Array.from({ length: 16 }, (_, i) => {
    const s = new Sprite(glow.texture); s.anchor.set(0.5); s.width = s.height = 3 + i % 3; s.tint = 0xd6b477; s.alpha = 0.2; world.addChild(s); return s;
  });
  let clock = 0, castAge = Infinity, releaseAge = Infinity, hitAge = Infinity, color = 0x91c9da;
  let swordContact = false, hitWeight = 1, lastDaoHit = -Infinity;
  let casterLift = 0, targetLift = 0, casterMs = -1, timeline: Timeline = { move: 'thrust', windup: 0, release: 250 };
  /** Fades a unit in or out and keeps its shadow on the ground (the shadow shrinks as the unit lifts). */
  function grounded(node: Container, shadow: Sprite, x: number, y: number, lift: number, visible: boolean, dt: number) {
    const alpha = visible ? 1 : 0;
    node.alpha += Math.sign(alpha - node.alpha) * Math.min(Math.abs(alpha - node.alpha), dt / 80);
    shadow.position.set(x, y + 3); shadow.scale.set(90 / shadowTexture.width / (1 + lift / 32), 32 / shadowTexture.height / (1 + lift / 32));
    shadow.alpha = node.alpha * 0.85 / (1 + lift / 100);
    return lift;
  }
  let swordStand: SwordStagePose | undefined;
  const swordNodes = [caster, dummy, casterShadow, dummyShadow];
  const tramCasterPose = new Float64Array(N), tramCasterFace = new Float64Array(NX);
  function animate(ms: number, casterPose?: ActorPose | null, targetPose?: ActorPose | null, elapsedMs?: number, handAnchor?: { x: number; y: number } | null, sword?: SwordStagePose, tramCasterMs?: number, tramHeading = 45) {
    sword ??= swordStand;
    const dt = Math.min(ms, 50); clock += dt; castAge += dt; releaseAge += dt; hitAge += dt;
    const dao = timeline.dao, finalDao = dao && lastDaoHit === dao.second;
    if (dao && elapsedMs !== undefined) hitAge = elapsedMs >= lastDaoHit ? elapsedMs - lastDaoHit : Infinity;
    const hit = hitWeight * Math.exp(-hitAge / (swordContact ? 100 : 210));
    const spring = Number.isFinite(hitAge) ? Math.sin(hitAge / (swordContact ? 40 : 67)) * hit : 0;
    // caster: faces the target along the aim (exactly one of the eight ground directions), a pack's turn-around bit faces it away
    const cx = from.x + (dao ? 0 : casterPose?.x ?? 0), cy = from.y + (dao ? 0 : casterPose?.y ?? 0), cLift = tramCasterMs === undefined ? sword?.lift ?? (dao ? 0 : Math.max(0, casterPose?.lift ?? 0)) : tramMaCasterLift(tramCasterMs);
    casterMs = elapsedMs ?? (Number.isFinite(castAge) ? castAge : -1); // the playback clock, or the cast started by a windup cue
    rig.setFacing(facingOf(Math.round(Math.atan2((to.y - from.y) / ground.squash, to.x - from.x) * 180 / Math.PI), casterPose?.facing, from.x, to.x, casterMs));
    if (tramCasterMs === undefined) {
      rig.update(cx, cy, cLift, casterMs, clock, handAnchor ? handAnchor.x - cx : Number.NaN, handAnchor ? handAnchor.y - (cy - cLift) : Number.NaN);
    } else {
      sampleTramMaCaster(tramCasterPose, tramCasterFace, tramCasterMs, tramHeading);
      rig.drawPose(cx, cy - cLift, tramCasterPose, tramCasterFace, Math.min(tramCasterMs, 3500));
    }
    casterLift = grounded(caster, casterShadow, cx, cy, cLift, casterPose?.visible !== false, dt);
    // target: the training dummy
    const tx = to.x + (sword?.targetX ?? targetPose?.x ?? 0), ty = to.y + (targetPose?.y ?? 0), tLift = Math.max(0, targetPose?.lift ?? 0);
    dummy.position.set(tx, ty - tLift); dummy.scale.x = targetPose?.facing ?? sideFacing;
    targetLift = grounded(dummy, dummyShadow, tx, ty, tLift, targetPose?.visible !== false, dt);
    const t = clock / 1000;
    backdrop.position.set(sword?.shakeX ?? 0, sword?.shakeY ?? 0);
    compass.position.copyFrom(backdrop.position);
    dummyArt.height = dummyFlash.height = sword?.targetHeight ?? (dao ? 96 : 120);
    if (sword) {
      dummy.rotation = 0;
      dummy.scale.y = sword.targetScale;
      dummyFlash.tint = 0xffffff;
      dummyFlash.alpha = sword.flash;
      for (const node of swordNodes) { node.x += sword.shakeX; node.y += sword.shakeY; }
    } else if (dao) {
      const strength = finalDao ? 9 : 2, dx = (to.x - from.x) / ground.range;
      dummy.x += dx * spring * strength;
      dummy.y += (to.y - from.y) / ground.range * spring * strength;
      dummy.rotation = Math.sin(t * 1.4) * .009 + spring * dx * (finalDao ? .19 : .055);
      dummy.scale.x *= 1 + hit * .075;
      dummy.scale.y = 1 - Math.exp(-hitAge / (finalDao ? 165 : 83)) * (finalDao ? .145 : .035);
      dummyFlash.tint = hitAge < 65 ? 0xffffff : color;
      dummyFlash.alpha = Math.exp(-hitAge / 85) * (finalDao ? .85 : .38);
    } else {
    dummy.x += (swordContact && to.x < from.x ? -1 : 1) * (swordContact ? 5 : 10) * spring; dummy.rotation = Math.sin(t * 1.4) * 0.009 + spring * 0.14;
    dummy.scale.x *= 1 + hit * 0.075; dummy.scale.y = 1 - hit * 0.07;
    dummyFlash.tint = hitAge < 65 ? 0xffffff : color; dummyFlash.alpha = Math.exp(-hitAge / (swordContact ? 48 : 85)) * 0.85 * hitWeight;
    }
    floorFlash.position.set(to.x + (targetPose?.x ?? 0), to.y + (targetPose?.y ?? 0));
    floorFlash.tint = color; floorFlash.alpha = sword || swordContact || dao ? 0 : Math.exp(-hitAge / 160) * 0.5;
    motes.forEach((s, i) => { s.x = 90 + (i * 59 + Math.sin(t * 0.2 + i) * 15) % 830; s.y = 180 + (i * 31 - t * (3 + i % 4) + 10000) % 210; s.alpha = 0.06 + (Math.sin(t + i) + 1) * 0.06; });
  }
  let receiver: StickRig | undefined;
  const receiverPose = new Float64Array(N), receiverFace = new Float64Array(NX);
  function poseTramMaReceiver(heading: number, ms: number, contact: number, release: number) {
    if (heading < 0) {
      if (receiver) receiver.root.visible = false;
      dummyArt.visible = dummyFlash.visible = true;
      return;
    }
    if (!receiver) {
      receiver = createStick(dummy, ground.squash);
      receiver.root.label = 'tram-ma-main-receiver';
    }
    const facing = heading + 180, yaw = facing * Math.PI / 180;
    const shift = sampleTramMaReceiver(receiverPose, receiverFace, ms, contact, release);
    const hairTime = ms < contact ? Math.max(0, ms) : contact + Math.max(0, ms - release);
    dummyArt.visible = dummyFlash.visible = false;
    dummy.position.set(to.x, to.y); dummy.rotation = 0; dummy.scale.set(1, 1);
    receiver.root.visible = true;
    receiver.setFacing(facing);
    receiver.drawPose(0, 0, receiverPose, receiverFace, hairTime);
    dummyShadow.position.set(to.x + shift * Math.cos(yaw), to.y + 3 + shift * Math.sin(yaw) * ground.squash);
  }
  function cue(event: CueEvent, tint: number) {
    color = tint;
    if (event.type === 'sound' && event.id === 'windup') {
      castAge = 0; releaseAge = Infinity; lastDaoHit = -Infinity; swordContact = event.handle?.manifest.fit_body_contact === true; // a cue sent by hand (tests, tools) has no handle
    }
    if (event.type === 'sound' && ['release', 'buff', 'debuff'].includes(event.id ?? '')) releaseAge = 0;
    if (swordContact && event.type === 'visual-hit') { hitAge = 0; hitWeight = event.amp ?? 0.35; }
    else if (!swordContact && event.type === 'hit') { hitAge = 0; hitWeight = 1; lastDaoHit = event.t; }
  }
  function reset() {
    castAge = releaseAge = hitAge = Infinity; hitWeight = 1; swordContact = false; lastDaoHit = -Infinity;
    caster.alpha = dummy.alpha = 1; animate(0);
  }
  drawCompass();
  animate(0);
  /** Re-reads `from`/`to` after the aim changes; the nearer unit (larger ground y) draws in front. */
  function layout() {
    updateFacing(); drawCompass();
    const back = from.y <= to.y ? caster : dummy, front = back === caster ? dummy : caster;
    world.setChildIndex(back, Math.min(world.getChildIndex(caster), world.getChildIndex(dummy)));
    world.setChildIndex(front, Math.max(world.getChildIndex(caster), world.getChildIndex(dummy)));
    reset();
  }
  return { animate, cue, reset, layout, poseTramMaReceiver, setSwordStand(pose: SwordStagePose | undefined) { swordStand = pose; }, backdrop, backdropEdge: edge, compass, prepare(next: Timeline) { timeline = next; rig.setTimeline(next); dummyArt.height = dummyFlash.height = next.dao ? 96 : 120; }, caster, dummy, casterShadow, dummyShadow, floorFlash, rig,
    get state() { return { clock, castAge, releaseAge, hitAge, casterLift, targetLift, casterMs, move: timeline.move, mood: timeline.mood, windup: timeline.windup, release: timeline.release }; } };
}
