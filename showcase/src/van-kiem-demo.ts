// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Live demo of the full Vạn Kiếm Trảm Ma skill (runtime/src/van-kiem.ts) on the staged climax and Dot atlases.
import 'pixi.js/unsafe-eval'; // lets the page's CSP keep script-src 'self' (see vite.config.ts)
import { Application, ColorMatrixFilter, Container, Graphics, type Texture } from 'pixi.js';
import { VK_BEATS, VK_GROUND_Y, VanKiemTramMa, climaxHeadingFile, decodeClimaxHeading, loadClimaxAtlas, loadVanKiemAtlas } from '../../runtime/src/index';
import type { ClimaxHeading, VanKiemEvent } from '../../runtime/src/index';
import '../../brand/fonts.css';
import '../../brand/tokens.css';
import './style.css';
import './van-kiem-demo.css';

const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];
const ARROW = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const BEAT_LABEL = ['1 Tụ khí · Buildup', '2 Đường dẫn · Telegraph', '3 Hit-stop 150 ms', '4 Impact', '5 Tàn dư · Embers'];
const BEAT_DETAIL = [
  'Bagua sigil, aura, light column, 36 qi motes',
  '16 flying swords orbit, then dive on ribbon trails',
  'VK_HIT_STOP = 150 ms freeze at contact',
  'Colossal sword slam, radial shockwave, crater',
  'Sword fragments, dust, ground cracks, cooling embers',
];
const fx = (dir: string, file: string) => new URL(`${import.meta.env.BASE_URL}fx/${dir}/${file}`, location.href).href;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<header class="site-header vk-header">
  <a class="brand" href="./" aria-label="VFX Store home"><span>VFX <b>Store</b></span><small>Live climax demo</small></a>
  <nav aria-label="Main navigation"><a href="./#library">Browse effects</a><a href="https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/runtime#vạn-kiếm-trảm-ma-full-skill">Runtime docs</a></nav>
</header>
<main class="vk-main">
  <div class="vk-title"><p class="eyebrow">CLIMAX SKILL <span aria-hidden="true">/</span> PIXIJS 8</p><h1>Vạn Kiếm <em>Trảm Ma</em></h1>
    <p class="lede">Five beats, eight directions. Tap the stage or press Cast.</p></div>
  <section class="vk-stage-wrap" aria-label="Vạn Kiếm Trảm Ma stage">
    <div id="vk-stage" class="vk-stage" role="button" tabindex="0" aria-label="Cast Vạn Kiếm Trảm Ma"><p id="vk-status" class="vk-status" aria-live="polite">Loading atlases…</p></div>
    <div class="vk-controls">
      <button id="vk-cast" class="vk-cast" type="button" disabled>Cast</button>
      <div class="vk-headings" role="radiogroup" aria-label="Cast direction">${HEADINGS.map((d, i) =>
        `<button type="button" role="radio" data-heading="${d}" aria-checked="${d === 0}" aria-label="${d}°">${ARROW[i]}</button>`).join('')}</div>
      <label class="vk-toggle"><input id="vk-loop" type="checkbox" checked> Loop</label>
      <label class="vk-toggle"><input id="vk-shake" type="checkbox" ${reducedMotion ? '' : 'checked'}> Shake</label>
      <span id="vk-time" class="vk-time">0 ms</span>
    </div>
    <ol id="vk-beats" class="vk-beats">${VK_BEATS.map((b, i) => `<li data-beat="${b}"><b>${BEAT_LABEL[i]}</b><span>${BEAT_DETAIL[i]}</span></li>`).join('')}</ol>
  </section>
</main>`;

const stageEl = document.getElementById('vk-stage')!, statusEl = document.getElementById('vk-status')!, timeEl = document.getElementById('vk-time')!;
const castBtn = document.getElementById('vk-cast') as HTMLButtonElement, loopEl = document.getElementById('vk-loop') as HTMLInputElement;
const shakeEl = document.getElementById('vk-shake') as HTMLInputElement, beatEls = Array.from(document.querySelectorAll<HTMLLIElement>('#vk-beats li'));
const demo = { ready: false, casts: 0, heading: 0, beats: [] as number[], events: [] as string[], error: '' };
(window as any).__vanKiem = demo;

function dummy(): Container {
  const g = new Graphics();
  g.ellipse(0, 0, 18, 18 * VK_GROUND_Y).fill({ color: 0x000000, alpha: 0.35 });
  g.rect(-6, -86, 12, 86).fill(0xb78650).stroke({ color: 0x3b2a20, width: 1.5 });
  g.rect(-26, -66, 52, 8).fill(0xc89b66).stroke({ color: 0x3b2a20, width: 1.5 });
  g.circle(0, -96, 11).fill(0xd9b47b).stroke({ color: 0x3b2a20, width: 1.5 });
  g.rect(-7, -52, 14, 5).fill(0x626e79);
  const c = new Container(); c.addChild(g); return c;
}

function ground(): Graphics {
  const g = new Graphics();
  for (let r = 1; r <= 7; r++) g.ellipse(0, 0, r * 90, r * 90 * VK_GROUND_Y).stroke({ color: 0xd6b477, alpha: 0.11 - r * 0.012, width: 1 });
  for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; g.moveTo(0, 0).lineTo(Math.cos(t) * 630, Math.sin(t) * 630 * VK_GROUND_Y).stroke({ color: 0xd6b477, alpha: 0.05, width: 1 }); }
  return g;
}

async function start() {
  const app = new Application();
  await app.init({ resizeTo: stageEl, preference: 'webgl', antialias: true, background: 0x0a0d12, resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true });
  stageEl.prepend(app.canvas);
  const [textures, art] = await Promise.all([loadClimaxAtlas(fx('climax-sword-impact', 'atlas-climax-sword.json')), loadVanKiemAtlas(fx('van-kiem-tram-ma', 'atlas.json'))]);
  const cells = Object.keys(textures), headings = new Map<number, { heading: ClimaxHeading; sides: number[][] }>();
  const headingOf = async (d: number) => {
    if (!headings.has(d)) {
      const json = await (await fetch(fx('climax-sword-impact', climaxHeadingFile(d)))).json();
      headings.set(d, { heading: decodeClimaxHeading(json, cells), sides: json.sideAnchorsRelativePx });
    }
    return headings.get(d)!;
  };
  const world = new Container(), under = new Container(), actors = new Container(), over = new Container();
  world.addChild(ground(), under, actors, over); app.stage.addChild(world);
  actors.sortableChildren = true;
  // Flash target 0 is struck at the impact point; targets 1 and 2 stand on the heading's baked side anchors.
  const targets = [0, 1, 2].map(() => actors.addChild(dummy()));
  let skill: VanKiemTramMa | null = null, castStart = -1, cx = 0, cy = 0;
  const onEvent = (e: VanKiemEvent) => {
    demo.events.push(e.type);
    if (e.type !== 'beat') return;
    demo.beats.push(e.beat);
    beatEls.forEach((li, i) => { li.classList.toggle('active', i === e.beat); li.classList.toggle('done', i < e.beat); });
  };
  const layout = () => {
    const w = app.screen.width, h = app.screen.height, s = Math.min(w / 560, h / 520), rad = demo.heading * Math.PI / 180;
    world.scale.set(s);
    cx = w / 2 + 130 * s * Math.cos(rad); cy = h * (w < h ? 0.64 : 0.78) + 130 * s * VK_GROUND_Y * Math.sin(rad);
    world.position.set(cx, cy);
  };
  const build = async (d: number) => {
    const { heading, sides } = await headingOf(d);
    skill?.destroy();
    targets[0].position.set(0, 0);
    sides.forEach(([x, y], i) => targets[i + 1].position.set(x, y));
    targets.forEach(t => { t.zIndex = t.position.y; });
    demo.heading = d; layout();
    skill = new VanKiemTramMa({ textures: textures as Record<string, Texture>, art, heading, impact: { x: 0, y: 0 }, under, over, targets, colorMatrixFilter: ColorMatrixFilter, onEvent });
  };
  const cast = () => {
    if (!skill) return;
    skill.restart(); demo.casts++; demo.beats.length = 0; castStart = performance.now();
    beatEls.forEach(li => li.classList.remove('active', 'done'));
  };
  app.renderer.on('resize', layout);
  app.ticker.add(() => {
    if (!skill || castStart < 0) return;
    const t = performance.now() - castStart;
    if (!skill.update(t)) {
      beatEls.forEach(li => { li.classList.remove('active'); li.classList.add('done'); });
      if (loopEl.checked) { castStart = performance.now() + 600; skill.restart(); } else castStart = -1;
      return;
    }
    timeEl.textContent = `${Math.max(0, t).toFixed(0)} ms${skill.frozen ? ' · frozen' : ''}`;
    const shake = shakeEl.checked;
    world.position.set(cx + (shake ? skill.shake[0] * world.scale.x : 0), cy + (shake ? skill.shake[1] * world.scale.y : 0));
  });
  castBtn.addEventListener('click', cast);
  stageEl.addEventListener('click', cast);
  stageEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cast(); } });
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('.vk-headings button'))) b.addEventListener('click', async () => {
    document.querySelectorAll('.vk-headings button').forEach(o => o.setAttribute('aria-checked', String(o === b)));
    await build(Number(b.dataset.heading)); cast();
  });
  await build(0);
  statusEl.hidden = true; castBtn.disabled = false; demo.ready = true;
  cast();
}
start().catch(err => { demo.error = String(err); statusEl.textContent = `Could not start the demo: ${err?.message ?? err}`; console.error(err); });
