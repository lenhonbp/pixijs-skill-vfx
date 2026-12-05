// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import 'pixi.js/unsafe-eval'; // lets the page's CSP keep script-src 'self' (see vite.config.ts)
import { Application, Container, Texture, TilingSprite, type Ticker } from 'pixi.js';
import { GroundDissolveFilter, ISO_GROUND_SQUASH, InstancedPack, InstancedPlayback, VfxPlayer, packDirection } from '../../runtime/src/index';
import type { Playback, CueEvent } from '../../runtime/src/index';
import '../../brand/fonts.css'; // latin + vietnamese only: the full @fontsource sets would add ~85 KB to the first load (budget in runtime/test/smoke.mjs)
import '../../brand/tokens.css';
import './style.css';
import { eco, footer } from '../../brand/chrome.mjs';
import { createStage } from './stage';
import { sampleSwordStage, swordStageOf, swordStagePose, type SwordStage } from './sword-stage';
import { playSwordSound } from './sword-sound';
import { timelineOf } from './stick';
import { productDefinitions, resolveCatalog } from './catalog';
import type { CatalogProduct, ProductDefinition } from './catalog';
import instancedCatalog from './instanced-catalog.json';
import { createCatalogView } from './catalog-view';
import { zip } from './zip';
import type { PreviewSkill } from './preview-skill';
import type { TramMaPreview } from './tram-ma-preview';
import { sampleTramMaCamera } from './tram-ma-camera';
function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w * 3;
  c.height = h * 3;
  const ctx = c.getContext('2d')!; ctx.scale(3, 3);
  return [c, ctx];
}

function figurePainter(ctx: CanvasRenderingContext2D) {
  const shade = (x: number, y: number, width: number, light: string, mid: string, dark: string) => {
    const g = ctx.createLinearGradient(x, y, x + width, y + width * 0.28);
    g.addColorStop(0, light); g.addColorStop(0.4, mid); g.addColorStop(1, dark);
    return g;
  };
  const shape = (path: string, fill: string | CanvasGradient, edge = '#242431', width = 0.9) => {
    const p = new Path2D(path);
    ctx.fillStyle = fill; ctx.fill(p);
    ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.stroke(p);
  };
  const line = (path: string, color: string, width = 0.7) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(new Path2D(path));
  };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  return { shade, shape, line };
}

function dummyTexture() {
  const [c, ctx] = canvas(80, 120);
  const { shade, shape, line } = figurePainter(ctx);
  const wood = shade(29, 19, 25, '#f0cc8d', '#b78650', '#6b4936');
  const iron = shade(28, 25, 27, '#a9b3b6', '#626e79', '#37404d');
  const peg = shade(40, 40, 26, '#e9c18b', '#b08050', '#70503b');
  // Low mortised stand, with two splayed feet and visible top bevels.
  shape('M20 105 L58 105 L65 113 L60 117 L16 113Z', shade(16, 104, 48, '#b99c74', '#7e6550', '#453e38'));
  shape('M25 101 L31 100 L51 114 L46 118 L21 108Z', shade(21, 101, 30, '#d2b48b', '#907155', '#504236'));
  line('M18 109 L58 113 L62 112 M25 103 L48 115', '#d1ad79', 0.8);
  shape('M33 88 L48 88 L48 110 Q41 114 32 109Z', wood);
  // Continuous lathed post, not a humanoid torso.
  shape('M29 24 Q40 17 52 24 L52 95 Q42 101 29 95Z', wood);
  line('M31 28 L31 92', '#f4d69b', 1.1);
  for (let i = 0; i < 7; i++) {
    const x = 33 + i * 2.5;
    line(`M${x} 29 C${x - 3} 46 ${x + 3} 49 ${x} 64 S${x - 2} 83 ${x} 94`, i % 2 ? '#c89b66' : '#89603f', 0.45);
  }
  shape('M29 24 C29 18 52 18 52 24 C52 30 29 30 29 24Z', '#d9b47b');
  for (const r of [3, 6, 9]) {
    ctx.strokeStyle = '#9b764d'; ctx.lineWidth = 0.55;
    ctx.beginPath(); ctx.ellipse(40.5, 24, r, r * 0.29, 0, 0, Math.PI * 2); ctx.stroke();
  }
  line('M41 24 L47 22 L49 22', '#79573d', 0.6);
  // Forged bands with reflected sky light and individual rivets.
  for (const y of [31, 81]) {
    shape(`M29 ${y} Q40 ${y + 4} 52 ${y} L52 ${y + 5} Q41 ${y + 9} 29 ${y + 5}Z`, iron);
    line(`M30 ${y + 1} Q40 ${y + 4} 51 ${y + 1}`, '#c2bda9', 0.65);
    for (const x of [32, 47]) { ctx.fillStyle = '#d3cbb4'; ctx.beginPath(); ctx.arc(x, y + 3.5, 0.8, 0, Math.PI * 2); ctx.fill(); }
  }
  // Two upper striking arms, one lower arm, and an angled low leg.
  shape('M33 44 L17 38 L9 41 L11 47 L32 51Z', peg);
  shape('M44 43 L65 34 L71 36 L70 42 L48 51Z', peg);
  shape('M40 60 L64 61 L68 65 L65 70 L40 68Z', peg);
  line('M13 42 L29 47 M49 46 L66 38 M45 63 L63 65', '#f6d9a4', 1);
  shape('M38 88 L48 87 L59 98 L65 99 L67 104 L61 107 L53 103Z', peg);
  line('M43 90 L57 101 L63 102', '#e4bc87', 0.9);
  // Peg end grain and socket shadows make the arms read as solid cylinders.
  for (const [x, y, rx, ry] of [[11, 44, 2.7, 3.4], [69, 38, 2.6, 3.5], [65, 65, 2.8, 3.8]]) {
    ctx.fillStyle = '#d6af77'; ctx.strokeStyle = '#715039'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    line(`M${x - 0.8} ${y - 1.6} Q${x + 1.6} ${y} ${x - 0.5} ${y + 1.7}`, '#987044', 0.5);
  }
  for (let i = 0; i < 5; i++) line(`M30 ${72 + i * 1.45} Q40 ${76 + i * 1.45} 51 ${72 + i * 1.45}`, i % 2 ? '#e4c392' : '#8e704f', 1);
  line('M34 54 L38 57 M35 57 L39 60 M46 53 L43 56 M35 69 L38 70 M44 91 L46 94', '#f2d5a1', 0.8);
  line('M36 54 L39 56 M44 57 L46 55 M33 91 L35 86', '#79523c', 0.6);
  return Texture.from(c);
}

interface Variant { bytes: number; desktopBytes?: number; mobileBytes?: number; file?: string; sha256?: string }
interface HostedFile { file: string; bytes: number; sha256: string; mime?: string }
interface Entry extends Variant {
  id: string; name: { en: string; vi: string }; element: string; category: string; directions?: Record<string, Variant>;
  // Instanced packs (showcase/src/instanced-catalog.json): one container per ground direction in an immutable CDN release.
  format?: string; base?: string; release?: string; hitStopMs?: number; cues?: { t: number; type: string; id?: string }[];
  audio?: { metadata: string; stems: HostedFile[]; foley?: HostedFile }; extras?: HostedFile[];
  // How far the effect rises above the target's feet over the cast ([ms, px] keyframes, measured on the eight bakes), how far it reaches
  // below them, and how far it rises above the caster's feet at any time.
  stageRange?: number;
  camera?: { above: number[][]; below: number; casterAbove: number };
}
const instancedPacks = instancedCatalog.packs as Entry[];
const isInstanced = (p: Entry) => p.format === 'lenhon-vfx-instanced';
const instancedUrl = (p: Entry, file: string) => `${p.base!.replace(/\/+$/, '')}/${p.release}/${file}`;
const base = import.meta.env.BASE_URL;
// Free packs are same-origin by default. Set VITE_PACKS_URL (e.g. a CDN/R2 public URL) at build time to serve them elsewhere; the host must send CORS headers for this origin.
const packsBase = ((import.meta.env.VITE_PACKS_URL as string | undefined)?.trim() || `${base}packs/free`).replace(/\/+$/, '') + '/';
function arrowIcon(degrees: number, size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14m-6-6 6 6-6 6" transform="rotate(${degrees} 12 12)"/></svg>`;
}
// The headline number is the catalog's own count, never a typed-in figure.
const freeCount = productDefinitions.filter(product => product.tier === 'free').length + instancedCatalog.products.length;
document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<a class="skip-link" href="#library">Skip to the effect library</a>
${eco('vfx', { compact: { actionHref: '#library', actionLabel: 'Browse', menuLabel: 'Open site menu' } })}
<header class="site-header">
  <a class="brand" href="#" aria-label="VFX Store home">
    <svg class="brand-mark" viewBox="0 0 32 32" width="32" height="32" fill="none" aria-hidden="true"><path d="M16 4.7 27.89 13.34 23.35 27.31H8.65L4.11 13.34Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M16 4.7 23.35 27.31 4.11 13.34H27.89L8.65 27.31Z" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round" opacity=".4"/><circle cx="16" cy="4.7" r="2" fill="#ed9674"/><circle cx="27.89" cy="13.34" r="2" fill="#c6a783"/><circle cx="23.35" cy="27.31" r="2" fill="#d6b477"/><circle cx="8.65" cy="27.31" r="2" fill="#83bfd6"/><circle cx="4.11" cy="13.34" r="2" fill="#9cbe85"/></svg>
    <span>VFX <b>Store</b></span><small>Effect library</small>
  </a>
  <nav aria-label="Main navigation"><a href="#library">Browse effects</a><a href="#van-kiem-tram-ma">Vạn Kiếm demo</a><a href="https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/runtime">Runtime docs</a><a href="https://github.com/lenhonbp/pixijs-skill-vfx">GitHub <span aria-hidden="true">${arrowIcon(-45, 12)}</span></a></nav>
</header>
<main>
  <section class="intro" aria-labelledby="intro-title">
    <div class="intro-copy"><p class="eyebrow">THE FREE COLLECTION <span aria-hidden="true">/</span> PIXIJS 7 + 8</p><h1 id="intro-title">A little magic.<br><em>A lot of impact.</em></h1><p class="lede">Game-ready 2.5D effects, made for your next world.<br>Preview every angle. Find your effect. Make it yours.</p><a class="demo-link" href="#van-kiem-tram-ma"><span class="demo-dot" aria-hidden="true"></span>Play the Vạn Kiếm Trảm Ma climax live <span aria-hidden="true">${arrowIcon(0, 12)}</span></a></div>
    <div class="intro-note"><p class="eyebrow">CRAFTED TO BE SHARED</p><div class="collection-stat"><strong>${freeCount}</strong><span>effects.<br>All free.</span></div><p>MIT-licensed packs &amp; runtime.<br>Ready to use in your own game.</p><a href="#library">Explore the collection <span aria-hidden="true">${arrowIcon(90, 12)}</span></a></div>
  </section>
  <section id="library" class="library" aria-label="Interactive effect library">
    <aside aria-labelledby="catalog-heading">
      <div class="section-heading catalog-heading"><h2 id="catalog-heading" tabindex="-1">Browse effects</h2><span id="catalog-count" aria-live="polite">Loading…</span></div>
      <div id="catalog-access" role="group" aria-label="Product access" hidden></div>
      <label class="sr-only" for="collection-filter" hidden>Collection</label><select id="collection-filter" aria-label="Collection" hidden></select>
      <div class="search-field"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><label class="sr-only" for="search">Search effects and collections</label><input id="search" placeholder="Find an effect…" type="search" autocomplete="off"></div>
      <div id="filters" role="group" aria-label="Element filters"></div>
      <div id="list" class="skill-list" aria-label="Effects"></div>
      <p class="catalog-footnote">Every effect in this collection is free.</p>
    </aside>
    <div class="viewer">
      <div class="dock">
      <div class="arena-header"><div class="effect-heading"><p class="eyebrow" id="category">LIVE PREVIEW</p><h2><span id="selected-name">Loading collection…</span><span id="product-badge" class="product-badge"></span></h2><p id="selected-vi"></p></div><button id="browse" class="browse" type="button">Browse <span aria-hidden="true">${arrowIcon(90, 12)}</span></button></div>
      <div class="stage-wrap">
        <div id="stage" data-bg="stage" tabindex="0" role="group" aria-label="Effect preview arena"></div>
        <div class="stage-bar"><p class="arena-tip"><span class="tip-mouse">Click</span><span class="tip-touch">Tap</span> the floor to aim and cast<span class="tip-keys"> <span aria-hidden="true">·</span> <kbd>SPACE</kbd> to replay <span aria-hidden="true">·</span> <kbd>ARROWS</kbd> to aim</span></p><span id="status" role="status" aria-live="polite">Loading…</span></div>
        <div class="stage-tools"><div class="tool-group direction-group"><span class="tool-label" aria-hidden="true">Direction</span><div class="aim-toolbar" id="aim" role="group" aria-label="Cast direction"></div></div><div class="tool-group background-group"><span class="tool-label" aria-hidden="true">Backdrop</span><div class="stage-toolbar" role="group" aria-label="Preview background"><button type="button" data-bg="stage" title="Painted stage">Stage</button><button type="button" data-bg="dark" title="Dark #0e1118">Dark</button><button type="button" data-bg="light" title="Light">Light</button><button type="button" data-bg="checker" title="Transparent checkerboard: inspect additive glow and alpha">Alpha</button></div></div></div>
      </div>
      <div class="controls"><button id="replay" type="button"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.6 7.8M4 4v6h6"/></svg>Replay</button><label><input id="loop" type="checkbox"> Loop</label><label><input id="sound" type="checkbox"> Sound</label><label><input id="shake" type="checkbox" checked> Shake</label></div>
      </div>
      <div class="actions"><button id="download-kit" class="kit" type="button">Download kit (.zip) <span></span></button><button id="copy-url" type="button">Copy asset URL</button><button id="copy" type="button">Copy code</button></div>
      <div id="premium-preview" class="premium-preview" hidden></div>
      <div id="premium-actions" class="premium-actions" hidden>
        <p id="coming-soon"><strong>Coming soon</strong><span id="coming-soon-note">Pack contents, pricing and purchase links will be announced at launch.</span></p>
        <div id="purchase-links" class="purchase-links"></div><p id="purchase-note" hidden>Checkout and full pack delivery are handled by the store.</p>
      </div>
    </div>
    <div class="details">
      <p id="description" class="effect-description"></p>
      <section class="product-info" aria-label="Product details">
        <div class="product-meta"><span id="product-collection"></span><span id="product-status" class="release-status"></span></div>
        <div class="product-specs"><div><h3 id="product-includes-title">In the download kit</h3><ul id="product-includes"></ul></div><div><h3>Compatibility</h3><ul id="product-compatibility"></ul></div></div>
        <p id="product-license" class="product-license"></p>
      </section>
      <div id="integration" class="integration"><div class="section-heading"><h3>From preview to your game</h3><span>npm i @lenhonbp/pixijs-vfx-runtime</span></div><pre><code id="snippet"></code></pre><div class="downloads" aria-label="Download the selected pack"><a id="download-desktop" download>Desktop pack <span></span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/></svg></a><a id="download-mobile" download>Mobile pack <span></span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/></svg></a></div><p class="integration-note">Individual packs follow the selected cast direction. The complete kit includes every direction.</p><div class="documentation-links"><a href="https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/runtime/README.md">Runtime documentation <span aria-hidden="true">${arrowIcon(-45, 12)}</span></a><a href="https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/skills/lenhon-vfx">Agent skill <span aria-hidden="true">${arrowIcon(-45, 12)}</span></a></div></div>
    </div>
  </section>
  <section id="premium" hidden aria-label="Future collections"><div id="premium-grid" class="premium-grid"></div></section>
  <p class="collection-note">Premium collections are planned for later. <span>This entire collection is free.</span></p>
  ${footer({
    brand: 'VFX', brandAccent: 'Store', copyright: '© 2026 lenhonbp',
    links: [['MIT license', 'https://opensource.org/license/mit'], ['GitHub', 'https://github.com/lenhonbp/pixijs-skill-vfx'], ['Report an issue', 'https://github.com/lenhonbp/pixijs-skill-vfx/issues'], ['Get in touch', 'mailto:lenhon.vfx@gmail.com']],
    note: `All ${freeCount} effect packs and the runtime are free under MIT. Character artwork © 2026 lenhonbp is separate and excluded from the MIT license.`,
  })}
</main>`;
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
document.querySelector('.stage-wrap')!.prepend(el<HTMLTemplateElement>('preview-controls').content.cloneNode(true));
const skillSelect = el<HTMLSelectElement>('skill-selector');
const stageEl = el('stage'), loopControl = el<HTMLInputElement>('loop'), shakeControl = el<HTMLInputElement>('shake');
const tramMaId = 'van-kiem-tram-ma', swordId = 'cu-kiem';
const initialTramMa = location.hash === '#' + tramMaId;
const portraitPreview = matchMedia('(max-width: 720px) and (orientation: portrait)');
if (initialTramMa) stageEl.dataset.preview = tramMaId;
const panelHeight = () => stageEl.dataset.preview === tramMaId && portraitPreview.matches ? 750 : 580;
// Start the network work that does not need the renderer now, so it overlaps with renderer start-up
// instead of queueing behind it: the collection index, the caster sheet and the first pack.
const localIndex = new URL('packs/free/index.json', new URL(base, location.href)).href;
const remoteIndex = new URL(`${packsBase}index.json`, location.href).href;
async function fetchIndex(url: string): Promise<Entry[]> {
  const controller = new AbortController();
  const deadline = window.setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw Error('Collection index unavailable');
    return await response.json() as Entry[];
  } finally { window.clearTimeout(deadline); }
}
// The staged skill and Cự Kiếm do not depend on the public Free index CDN. Bootstrap
// their deep links with the bundled catalog so blocked R2 requests cannot disable Play.
const preferLocal = initialTramMa || location.hash === '#' + swordId;
const firstIndex = preferLocal ? localIndex : remoteIndex, fallbackIndex = preferLocal ? remoteIndex : localIndex;
const indexRequest = fetchIndex(firstIndex).catch(() => firstIndex === fallbackIndex ? [] : fetchIndex(fallbackIndex).catch(() => []));
void indexRequest.then(list => {
  if (initialTramMa || location.hash.startsWith('#product/') || instancedPacks.some(p => p.id === location.hash.slice(1).split('/')[0])) return;
  const entry = list.find(p => p.id === location.hash.slice(1).split('/')[0]) ?? list.find(p => p.id === 'hoa-fireball');
  if (!entry) return;
  // Same file the first cast loads (direction 0, desktop or mobile tier); the browser reuses the preloaded response.
  const mobile = matchMedia('(max-width:720px)').matches || (devicePixelRatio > 1.5 && innerWidth < 900);
  const link = document.createElement('link');
  link.rel = 'preload'; link.as = 'fetch'; link.crossOrigin = 'anonymous';
  link.href = new URL(`${packsBase}${entry.id}${mobile ? '.m' : ''}.vfxb`, location.href).href;
  document.head.append(link);
}).catch(() => {});
const app = new Application();
await app.init({ width: 1000, height: panelHeight(), backgroundColor: 0x0e1118, antialias: true, resolution: Math.min(devicePixelRatio, 2) * el('stage').clientWidth / 1000, autoDensity: true });
el('stage').prepend(app.canvas);
let resizeFrame = 0, compactStage = false, logicalStageHeight = panelHeight();
function queueStageResize() {
  // Safari can report a ResizeObserver loop when renderer writes land during
  // the observer's own layout delivery. Apply at most once on the next frame.
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    const width = stageEl.clientWidth;
    if (!width) return; // Premium previews hide the live canvas.
    const resolution = Math.min(devicePixelRatio, 2) * width / 1000;
    const height = panelHeight();
    if (app.renderer.resolution !== resolution || logicalStageHeight !== height) {
      logicalStageHeight = height;
      app.renderer.resize(1000, height, resolution);
    }
    app.canvas.style.width = app.canvas.style.height = '100%';
    compactStage = width < 640;
  });
}
const resize = new ResizeObserver(queueStageResize);
resize.observe(stageEl);
const world = new Container(); app.stage.addChild(world);
// Caster and target sit on a 360 px ground ring around the stage centre. The camera squashes ground depth by exactly the ratio the
// packs are baked with (1/√3, pitch 35.264°, yaw 45°), so ground layers play 1:1 and the arena, compass and decals share one projection.
const SQUASH = ISO_GROUND_SQUASH, RANGE = 360, CENTRE = { x: 480, y: 350 };
const from = { x: 0, y: 0 }, to = { x: 0, y: 0 };
let aim = 0, previewId = '';
let tramMa: TramMaPreview | undefined, tramMaDisposal: Promise<void> | undefined;
const ground = { centre: CENTRE, range: RANGE, squash: SQUASH };
function placeActors() {
  const a = aim * Math.PI / 180, vx = Math.cos(a) * ground.range, vy = Math.sin(a) * ground.range * SQUASH;
  from.x = CENTRE.x - vx / 2; from.y = CENTRE.y - vy / 2;
  to.x = CENTRE.x + vx / 2; to.y = CENTRE.y + vy / 2;
  if (ground.range === RANGE) {
    from.x = Math.round(from.x); from.y = Math.round(from.y);
    to.x = Math.round(to.x); to.y = Math.round(to.y);
  }
}
placeActors();
// Camera: the 1000 × 580 world (phones: 1.22× in on the arena). A skill whose effect climbs higher than that (a catalog `camera` entry)
// pulls the camera back while it plays, just far enough to keep the whole effect and the arena in shot, then eases back in. The camera
// is a pair of edges, eased together, so the frame never crops what the target shot holds. Clicks map through the same transform.
const ARENA_BOTTOM = CENTRE.y + (RANGE / 2 + 62) * SQUASH + 13;
const camera = { x: 500, top: 0, bottom: 580 };
const tramMaShot = { x: CENTRE.x, top: 0, bottom: 580 };
function moveTramMaCamera(elapsed: number) {
  const height = logicalStageHeight;
  const fx = tramMa;
  const ms = elapsed >= 0 ? elapsed : fx?.cameraMs ?? 0;
  sampleTramMaCamera(tramMaShot, from, to, 1000 / height, ms,
    fx?.launchMs ?? tramMaTimeline.release, fx?.contactMs ?? 4000, fx?.releaseMs ?? 4150);
  const shot = tramMaShot;
  // Update the shared camera state so switching back to Cự Kiếm still uses its
  // existing return-to-home easing and never inherits a stretched projection.
  camera.x = shot.x; camera.top = shot.top; camera.bottom = shot.bottom;
  const zoom = height / (shot.bottom - shot.top);
  app.stage.scale.set(zoom);
  app.stage.pivot.set(shot.x, (shot.top + shot.bottom) / 2);
  app.stage.position.set(500, height / 2);
  scene.backdropEdge.alpha = Math.min(1, Math.max(0, ((shot.bottom - shot.top) / 580 - 1) * 5));
}
const cameraViewport = { x: 500, y: 290, scale: 1 };
const cameraPlacement = { caster: from, target: to, viewport: cameraViewport };
function reachAbove(keys: number[][], ms: number) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= ms) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  return b[0] > a[0] && ms > a[0] ? a[1] + (b[1] - a[1]) * Math.min(1, (ms - a[0]) / (b[0] - a[0])) : a[1];
}
function moveCamera(deltaMs: number, ms: number | undefined) {
  const homeSize = compactStage ? 580 / 1.22 : 580;
  const homeY = compactStage ? CENTRE.y - 5 - 10 / 1.22 : 290;
  let x = compactStage ? CENTRE.x : 500, top = homeY - homeSize / 2, bottom = homeY + homeSize / 2;
  const frame = selected && isInstanced(selected) ? selected.camera : undefined;
  if (frame && ms !== undefined) {
    let above = 0;
    for (let t = Math.max(0, ms - 300); t <= ms + 400; t += 50) above = Math.max(above, reachAbove(frame.above, t));
    const low = Math.min(top, to.y - above, from.y - frame.casterAbove);
    const high = Math.max(ARENA_BOTTOM + 12, to.y + frame.below, from.y + 24);
    if (high - low > homeSize) { top = low; bottom = high; }
  }
  const k = 1 - Math.exp(-deltaMs / 160);
  const dx = x - camera.x, dt = top - camera.top, db = bottom - camera.bottom;
  camera.x += Math.abs(dx) < 0.05 ? dx : dx * k;
  camera.top += Math.abs(dt) < 0.05 ? dt : dt * k;
  camera.bottom += Math.abs(db) < 0.05 ? db : db * k;
  const zoom = 580 / (camera.bottom - camera.top), y = (camera.top + camera.bottom) / 2;
  app.stage.scale.set(zoom); app.stage.pivot.set(camera.x, y); app.stage.position.set(500, 290);
  scene.backdropEdge.alpha = Math.min(1, Math.max(0, ((camera.bottom - camera.top) / homeSize - 1) * 5));
  if (instancedRun) {
    cameraViewport.x = camera.x; cameraViewport.y = y; cameraViewport.scale = VIEWPORT.scale / zoom;
    instancedRun.playback.place(cameraPlacement);
  }
}
const scene = createStage(world, from, to, { dummy: dummyTexture() }, ground);
// Impact tiers (packs baked with an `impact` block): ground feedback draws under both actors' shadows, body
// residual right over the dummy, the hit point above everything. Packs without tiers ignore these slots.
const fxGround = new Container(), fxBody = new Container();
world.addChildAt(fxGround, world.getChildIndex(scene.casterShadow));
world.addChildAt(fxBody, world.getChildIndex(scene.dummy) + 1);
const impactLayers = { background: fxGround, overlay: fxBody };
// One bake direction of the selected skill stays in GPU memory: cycling the eight aims keeps a flat texture ceiling on phones.
// Ground decals erode along noise with a burning rim as they expire (Pixi 8 + WebGL; elsewhere they keep their baked fade).
const vfx = await VfxPlayer.create(app, {
  shake: { target: world }, hitstop: true, maxResidentDirections: 1,
  groundDissolve: GroundDissolveFilter.supported(app) ? { filter: GroundDissolveFilter } : undefined
});
const legacyPacks = await indexRequest;
const packs = [...legacyPacks, ...instancedPacks];
const products = resolveCatalog(packs, [...(legacyPacks.length ? productDefinitions : []), ...instancedCatalog.products as ProductDefinition[]]);
let selected = (packs.find(p => p.id === 'hoa-fireball') ?? instancedPacks[0])!, current: Playback | undefined, request = 0;
let activeProduct = products.find(p => p.tier === 'free' && p.packId === selected.id)!;
function readHash() {
  const parts = location.hash.slice(1).split('/');
  const product = parts[0] === 'product'
    ? products.find(p => p.tier === 'premium' && p.id === parts[1])
    : products.find(p => p.tier === 'free' && p.packId === parts[0]);
  if (!product) return false;
  activeProduct = product;
  if (product.tier === 'free') selected = packs.find(p => p.id === product.packId)!;
  return true;
}
function layoutSelection() { scene.setSwordStand(undefined); ground.range = previewId === tramMaId ? 260 : selected.stageRange ?? RANGE; placeActors(); scene.layout(); }
if (!readHash() && location.hash.startsWith('#product/')) history.replaceState(null, '', '#' + selected.id);
layoutSelection();
const selectedId = () => selected.id;
const formatBytes = (bytes: number) => bytes >= 1000000 ? (bytes / 1000000).toFixed(2) + ' MB' : Math.round(bytes / 1000) + ' KB';
const sizeLabel = () => { const v = variantOf(selected, castDirection()); return formatBytes((mobileAsset() ? v.mobileBytes : v.desktopBytes) ?? v.bytes); };
function loading(active: boolean) {
  el('status').classList.toggle('is-loading', active); el('stage').setAttribute('aria-busy', String(active));
  if (active) el('status').textContent = 'Loading · ' + sizeLabel();
}
const resident = new Set<string>();
function unloadOthers(id: string) {
  for (const other of resident) if (other !== id) { vfx.unload(other); resident.delete(other); }
}
const bakedDirections = (p: Entry) => [0, ...Object.keys(p.directions ?? {}).map(Number)];
// Instanced packs bake all eight ground directions (0 = right, 90 = toward the camera) and never mirror.
const castDirection = () => isInstanced(selected) ? ((aim % 360) + 360) % 360 : packDirection(from, to, SQUASH, bakedDirections(selected)).direction;
const fileOf = (id: string, direction: number, mobile: boolean) => {
  const p = packs.find(e => e.id === id);
  return p && isInstanced(p) ? variantOf(p, direction).file! : `${id}${direction ? '@' + direction : ''}${mobile ? '.m' : ''}.vfxb`;
};
const variantOf = (p: Entry, direction: number): Variant => (direction ? p.directions?.[direction] : undefined) ?? p;
// A skill's direction loads run one at a time: with one resident direction, a load landing after a newer cast's would evict
// what it shows. Another skill's load does not wait; leaving a skill cancels its pending loads.
let directionLoad: { id: string; done: Promise<unknown> } | undefined;
function loadSelected(id: string, token: number): Promise<boolean> {
  const previous = directionLoad?.id === id ? directionLoad.done : undefined;
  const next = previous ? previous.then(() => token === request ? loadDirection(id, token) : false) : loadDirection(id, token);
  directionLoad = { id, done: next.catch(() => {}) };
  return next;
}
async function loadDirection(id: string, token: number) {
  const direction = castDirection();
  resident.add(id);
  // Purge the skill's other directions before decoding the new one, so the old and new atlases never sit in memory together.
  for (const other of vfx.directions(id)) if (other !== direction) vfx.unload(id, other);
  if (!vfx.directions(id).includes(direction)) {
    try { await vfx.load(packUrl(id, direction)); }
    catch (error) {
      if (token !== request || activeProduct.tier !== 'free' || id !== selectedId()) return false;
      // Returning to a pack can join the request cancelled when its preview was left.
      if (!(error instanceof Error) || error.message !== `VFX load cancelled: ${id}`) throw error;
      await vfx.load(packUrl(id, direction));
    }
  }
  if (activeProduct.tier !== 'free' || id !== selectedId()) { vfx.unload(id); resident.delete(id); return false; }
  return token === request;
}
let audio: AudioContext | undefined, swordAudio: GainNode | undefined;
function stopSwordAudio() { swordAudio?.disconnect(); swordAudio = undefined; }
async function enableAudio() { audio ??= new AudioContext(); await audio.resume(); }
const colors: Record<string, string> = { kim: '#d6b477', moc: '#9cbe85', thuy: '#83bfd6', hoa: '#ed9674', tho: '#c6a783', phong: '#91c9b8', loi: '#b6a2e0', neutral: '#b1afbf' };
const mobileAsset = () => matchMedia('(max-width:720px)').matches || (devicePixelRatio > 1.5 && innerWidth < 900);
const packUrl = (id: string, direction = 0) => `${packsBase}${fileOf(id, direction, mobileAsset())}`;
const labels: Record<string, string> = { all: 'All', kim: 'Metal', moc: 'Wood', thuy: 'Water', hoa: 'Fire', tho: 'Earth', phong: 'Wind', loi: 'Thunder', neutral: 'Utility' };
const native: Record<string, string> = { kim: 'Kim', moc: 'Mộc', thuy: 'Thủy', hoa: 'Hỏa', tho: 'Thổ', phong: 'Phong', loi: 'Lôi', neutral: 'Tiện ích' };
const icons: Record<string, string> = { kim: '✧', moc: '❋', thuy: '❄', hoa: '♨', tho: '◈', phong: '≋', loi: 'ϟ', neutral: '⌘' };
const catalogView = createCatalogView(products, { colors, labels, native, icons }, product => showProduct(product));
function renderList() { catalogView.renderList(activeProduct); }
function showProduct(product: CatalogProduct, play = true) {
  ++request;
  leaveTramMa();
  current?.stop(); current = undefined; greatsword.stop(); stopSwordAudio(); scene.reset(); loading(false);
  if (product.tier !== 'free' || product.packId !== selected.id) greatsword.destroy();
  previewId = '';
  delete stageEl.dataset.preview;
  queueStageResize();
  activeProduct = product;
  if (product.tier === 'free') {
    selected = packs.find(p => p.id === product.packId)!;
    layoutSelection(); renderSelection();
    if (play) { app.start(); void cast(); }
  } else {
    unloadOthers(''); releaseInstanced(); app.stop(); renderSelection();
  }
}
function renderSelection() {
  catalogView.renderProduct(activeProduct);
  const isTramMa = previewId === tramMaId;
  skillSelect.value = isTramMa ? tramMaId : activeProduct.tier === 'free' && selected.id === swordId ? swordId : '';
  el('integration').hidden = isTramMa || activeProduct.tier === 'premium';
  const actions = document.querySelector<HTMLElement>('.actions')!;
  if (isTramMa) {
    actions.hidden = true;
    el('selected-name').textContent = 'Vạn Kiếm Trảm Ma';
    el('selected-vi').textContent = '';
    el('description').textContent = 'Five-beat staging preview with mastered sound. Download is not available on this preview.';
    el('category').textContent = 'STAGING PREVIEW / KIM / 5 BEATS';
    document.querySelector<HTMLElement>('.product-info')!.hidden = true;
    renderList(); return;
  }
  document.querySelector<HTMLElement>('.product-info')!.hidden = false;
  actions.hidden = activeProduct.tier !== 'free';
  el('selected-name').textContent = activeProduct.name.en;
  el('selected-vi').textContent = activeProduct.name.vi === activeProduct.name.en ? '' : activeProduct.name.vi;
  el('description').textContent = activeProduct.description;
  const hash = activeProduct.tier === 'free' ? '#' + selected.id : '#product/' + activeProduct.id;
  const legacyFreeHash = activeProduct.tier === 'free' && location.hash.startsWith('#' + selected.id + '/');
  if (location.hash !== hash) history[legacyFreeHash ? 'replaceState' : 'pushState'](null, '', hash);
  if (activeProduct.tier === 'premium') {
    el('category').textContent = 'PREMIUM / COLLECTION';
    el('snippet').textContent = '';
    for (const tier of ['desktop', 'mobile']) el('download-' + tier).removeAttribute('href');
    renderList(); return;
  }
  const id = selectedId(), direction = castDirection(), variant = variantOf(selected, direction);
  el('category').textContent = `LIVE PREVIEW / ${labels[selected.element].toUpperCase()} · ${native[selected.element].toUpperCase()} / ${selected.category.toUpperCase()}`;
  el('integration').querySelector('.section-heading span')!.textContent = isInstanced(selected) ? 'Factory Instanced LVFX · v3' : 'npm i @lenhonbp/pixijs-vfx-runtime';
  el('snippet').textContent = isInstanced(selected)
    ? 'Factory Instanced LVFX (v3). The current npm release does not load this format. Use the linked source runtime.'
    : selected.directions
    ? `// Load the bake nearest the cast's ground direction (0, ±45, ±90; left casts mirror)\nconst { direction } = packDirection(caster, target, groundSquash);\nawait vfx.load(\`packs/free/${id}\${direction ? '@' + direction : ''}.vfxb\`);\nvfx.play('${id}', { from: caster, to: target, groundSquash });`
    : `const vfx = await VfxPlayer.create(app, { packs: ['packs/free/${id}.vfxb'] });\nvfx.play('${id}', { from: caster, to: target });`;
  for (const [tier, mobile, bytes] of [['desktop', false, variant.desktopBytes ?? variant.bytes], ['mobile', true, variant.mobileBytes]] as const) {
    const link = el<HTMLAnchorElement>('download-' + tier), file = fileOf(id, direction, mobile);
    link.href = assetUrl(file); link.download = file.split('/').pop()!; link.hidden = mobile && isInstanced(selected);
    link.title = `Download ${file}`; link.querySelector('span')!.textContent = bytes ? '· ' + formatBytes(bytes) : '';
  }
  const kit = el('download-kit');
  const kitBytes = bakedDirections(selected).reduce((n, d) => { const v = variantOf(selected, d); return n + (v.desktopBytes ?? v.bytes) + (v.mobileBytes ?? 0); }, 0)
    + instancedExtras(selected).reduce((n, f) => n + f.bytes, 0);
  kit.dataset.label = `Download kit (.zip) <span>· ${formatBytes(kitBytes)}</span>`;
  if (!kit.dataset.timer) kit.innerHTML = kit.dataset.label;
  renderList();
}
async function cast() {
  if (previewId === tramMaId) return castTramMa();
  if (activeProduct.tier !== 'free') return;
  const token = ++request, id = selectedId();
  current?.stop(); current = undefined; stopInstanced(); stopSwordAudio(); scene.reset(); loading(true); unloadOthers(id);
  if (isInstanced(selected)) {
    if (el<HTMLInputElement>('sound').checked) await enableAudio().catch(() => {});
    if (token === request) return selected.id === swordId ? greatsword.start(castDirection()) : castInstanced(token);
    return;
  }
  releaseInstanced();
  try {
    if (el<HTMLInputElement>('sound').checked) await enableAudio();
    if (token !== request) return;
    if (!await loadSelected(id, token) || token !== request) return;
    loading(false);
    const manifest = vfx.getManifest(id)!;
    const {timeline,hits} = timelineOf(manifest.cues, selected.category, id);
    if (id === 'kim-golden-edge' && hits.length === 2 && timeline.release === 1367 && hits[0] === 1533 && hits[1] === 1900) {
      timeline.move = 'dao'; timeline.dao = { first:hits[0], second:hits[1] };
    }
    scene.prepare(timeline); // the caster moves on the pack's own windup / release cues
    const torso = manifest.fit_body_contact === true;
    current = vfx.play(id, { from, to, ...(torso ? { fitDistance: true, contactTo: { x: to.x, y: to.y - 61 } } : {}), groundSquash: SQUASH, parent: world, layers: impactLayers, loop: el<HTMLInputElement>('loop').checked });
    el('status').textContent = 'Playing · ' + sizeLabel();
    await current.finished;
    if (token === request) { stopSwordAudio(); scene.reset(); el('status').textContent = 'Ready · ' + sizeLabel(); }
  } catch (error) {
    if (token === request) { loading(false); scene.reset(); el('status').textContent = 'Could not play. Replay to retry.'; console.warn(error); }
  }
}
vfx.on('cue', (cue: CueEvent) => {
  const element = packs.find(p => p.id === cue.packId)?.element ?? 'neutral';
  scene.cue(cue, Number.parseInt((colors[element] ?? colors.neutral).slice(1), 16));
  if (cue.type !== 'sound' || !el<HTMLInputElement>('sound').checked || !audio) return;
  if (cue.handle.manifest.fit_body_contact) {
    if (!swordAudio) { swordAudio = audio.createGain(); swordAudio.connect(audio.destination); }
    playSwordSound(audio, cue.id, audio.currentTime, swordAudio);
    return;
  }
  const oscillator = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
  oscillator.type = cue.id === 'impact' ? 'triangle' : 'sine'; oscillator.frequency.setValueAtTime(cue.id === 'impact' ? 100 : cue.id === 'release' ? 420 : 260, now);
  oscillator.frequency.exponentialRampToValueAtTime(55, now + 0.18); gain.gain.setValueAtTime(0.04, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  oscillator.connect(gain).connect(audio.destination); oscillator.start(); oscillator.stop(now + 0.23); oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
});
// Instanced packs: rows draw in two slots around the actors (flag bit 2 of each row); the stem is one mastered file started on the cast clock.
const fxUnder = new Container(), fxOver = new Container();
{ const actors = [scene.caster, scene.dummy].map(a => world.children.indexOf(a as Container)).filter(i => i >= 0); world.addChildAt(fxUnder, actors.length ? Math.min(...actors) : world.children.length); world.addChild(fxOver); }
const VIEWPORT = { x: 500, y: 290, scale: Math.max(1000 / 960, 580 / 540) };
let instancedPack: { url: string; pack: InstancedPack } | undefined, instancedLoad: { url: string; task: Promise<InstancedPack> } | undefined;
let instancedRun: { playback: InstancedPlayback; t0: number; ms: number; token: number; tint: number; cues: { t: number; event: CueEvent; fired: boolean }[]; source?: AudioBufferSourceNode; rig?: SwordStage } | undefined;
const stems = new Map<string, Promise<AudioBuffer>>();
const instancedExtras = (p: Entry): HostedFile[] => isInstanced(p) ? [...(p.extras ?? []), ...(p.audio ? [{ file: p.audio.metadata, bytes: 0, sha256: '' }, ...p.audio.stems, ...(p.audio.foley ? [p.audio.foley] : [])] : [])].filter(f => f.bytes || f.file.endsWith('.json')) : [];
async function fetchVerified(url: string, expected: { bytes: number; sha256?: string }): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== expected.bytes) throw Error(`Size mismatch: ${url}`);
  if (expected.sha256 && crypto.subtle) {
    const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== expected.sha256) throw Error(`Checksum mismatch: ${url}`);
  }
  return buffer;
}
// One direction stays resident (its atlas is ~17 MB of VRAM); a newer direction replaces it once decoded.
function loadInstanced(p: Entry, direction: number): Promise<InstancedPack> {
  const variant = variantOf(p, direction), url = instancedUrl(p, variant.file!);
  if (instancedPack?.url === url) return Promise.resolve(instancedPack.pack);
  if (instancedLoad?.url === url) return instancedLoad.task;
  const task = fetchVerified(url, variant).then(buffer => InstancedPack.fromBuffer(buffer)).then(pack => {
    if (instancedLoad?.task !== task) { pack.destroy(); throw Error(`VFX load cancelled: ${p.id}`); }
    if (instancedRun) stopInstanced();
    instancedPack?.pack.destroy(); instancedPack = { url, pack }; instancedLoad = undefined;
    return pack;
  });
  instancedLoad = { url, task }; task.catch(() => { if (instancedLoad?.task === task) instancedLoad = undefined; });
  return task;
}
function loadStem(p: Entry, context: AudioContext): Promise<AudioBuffer> | undefined {
  const probe = document.createElement('audio'), stem = p.audio?.stems.find(s => probe.canPlayType(s.mime!) !== '');
  if (!stem) return undefined;
  const url = instancedUrl(p, stem.file);
  let task = stems.get(url);
  if (!task) { task = fetchVerified(url, stem).then(buffer => context.decodeAudioData(buffer)); stems.set(url, task); task.catch(() => { if (stems.get(url) === task) stems.delete(url); }); }
  return task;
}
function stopInstanced() {
  if (!instancedRun) return;
  try { instancedRun.source?.stop(); } catch {}
  instancedRun.source?.disconnect(); instancedRun.playback.destroy(); instancedRun = undefined;
}
function releaseInstanced() {
  stopInstanced(); instancedLoad = undefined;
  instancedPack?.pack.destroy(); instancedPack = undefined;
}
async function castInstanced(token: number, direction = castDirection()) {
  const p = selected;
  try {
    if (tramMaDisposal) await tramMaDisposal;
    if (token !== request) return;
    const context = el<HTMLInputElement>('sound').checked ? audio : undefined;
    const [pack, stem] = await Promise.all([loadInstanced(p, direction), context ? loadStem(p, context)?.catch(error => { console.warn(error); return undefined; }) : undefined]);
    if (token !== request) return;
    loading(false); stopInstanced();
    const cues = (p.cues ?? []).map(cue => ({ t: cue.t, fired: false, event: { ...cue, packId: p.id } as unknown as CueEvent }));
    const { timeline } = timelineOf(cues.map(c => c.event), p.category, p.id);
    const rig = p.id === 'cu-kiem' ? swordStageOf(pack) : undefined;
    if (rig) {
      timeline.move = 'sword-domain';
      const stand = swordStagePose();
      sampleSwordStage(stand, rig, 0, 0, false);
      scene.setSwordStand(stand);
    }
    scene.prepare(timeline);
    const playback = new InstancedPlayback(pack, { caster: from, target: to, under: fxUnder, over: fxOver, viewport: VIEWPORT, hitStopMs: p.hitStopMs ?? 0, shake: el<HTMLInputElement>('shake').checked ? 1 : 0 });
    let source: AudioBufferSourceNode | undefined, lead = 0;
    if (stem && context && el<HTMLInputElement>('sound').checked) {
      if (!swordAudio) { swordAudio = context.createGain(); swordAudio.connect(context.destination); }
      source = context.createBufferSource(); source.buffer = stem; source.connect(swordAudio);
      // The picture follows the audio clock: both start one short scheduling lead from now, the picture offset by the output latency.
      lead = 0.04; source.start(context.currentTime + lead); lead += context.outputLatency || context.baseLatency || 0;
    }
    instancedRun = { playback, t0: performance.now() + lead * 1000, ms: 0, token, tint: Number.parseInt((colors[p.element] ?? colors.neutral).slice(1), 16), cues, source, rig };
    playback.update(0);
    el('status').textContent = 'Playing · ' + sizeLabel();
  } catch (error) {
    if (token === request) { loading(false); scene.reset(); el('status').textContent = 'Could not play. Replay to retry.'; console.warn(error); }
  }
}
function tickInstanced(): number | undefined {
  const run = instancedRun;
  if (!run) return undefined;
  const ms = run.ms = Math.max(0, performance.now() - run.t0);
  for (let i = 0; i < run.cues.length; i++) { const cue = run.cues[i]; if (!cue.fired && cue.t <= ms) { cue.fired = true; scene.cue(cue.event, run.tint); } }
  if (run.playback.update(ms)) return ms;
  stopInstanced();
  if (run.token !== request) return undefined;
  if (el<HTMLInputElement>('loop').checked) void cast();
  else { stopSwordAudio(); scene.reset(); el('status').textContent = 'Ready · ' + sizeLabel(); }
  return undefined;
}
function instancedReadme(p: Entry): string {
  const dirs = bakedDirections(p);
  return [
    `# ${p.name.en} (${p.name.vi})`, '', `Instanced LVFX pack from the VFX Store. Live preview: ${location.origin}${location.pathname}#${p.id}`, '',
    `- \`${fileOf(p.id, 0, false)}\` … \`${fileOf(p.id, dirs[dirs.length - 1], false)}\`: one LVFX container (format \`lenhon-vfx-instanced\`) per ground direction ${dirs.join(', ')} degrees (0 = right, 90 = toward the camera); each holds its manifest, texture sheets and LVQT v2 track`,
    '- `*.vfx.json`: the same manifests, readable', `- \`${p.audio?.metadata}\`: audio clock and cues; the stem is one mastered file: start it once with the cast, do not also play per-beat cues`,
    ...(p.audio?.stems ?? []).map(s => `- \`${s.file}\`: ${s.mime}`), ...(p.audio?.foley ? [`- \`${p.audio.foley.file}\`: the descent foley source used in the mix (not played separately)`] : []),
    '- `SHA256SUMS`, `pack.json`, `bake-provenance.json`: integrity and provenance', '',
    'Compatibility: Factory Instanced LVFX (v3). The current npm release does not load this format. The showcase uses the source runtime:',
    'https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/runtime', '',
    'Docs: https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/docs/pack-format.md', 'Support: lenhon.vfx@gmail.com', '',
  ].join('\n');
}
class GreatswordPreview implements PreviewSkill {
  async init(heading: number) {
    const token = request, pack = await loadInstanced(selected, heading);
    if (token !== request) return;
    const rig = swordStageOf(pack);
    if (rig) { const stand = swordStagePose(); sampleSwordStage(stand, rig, 0, 0, false); scene.setSwordStand(stand); }
  }
  start(heading: number) { return castInstanced(request, heading); }
  stop() { stopInstanced(); }
  destroy() { releaseInstanced(); }
}
const greatsword = new GreatswordPreview();

function leaveTramMa() {
  scene.poseTramMaReceiver(-1, -1, Infinity, Infinity);
  if (!tramMa) return;
  const old = tramMa;
  tramMa = undefined;
  tramMaDisposal = old.destroy().catch(error => { console.warn(error); });
}
async function castTramMa() {
  const token = ++request;
  tramMaPlayingHud = false;
  tramMa?.stop();
  loading(false);
  stageEl.setAttribute('aria-busy', 'true');
  el('status').textContent = 'Loading · Vạn Kiếm Trảm Ma';
  try {
    const soundRequested = el<HTMLInputElement>('sound').checked;
    if (soundRequested) void enableAudio().catch(() => {});
    const { TramMaPreview } = await import('./tram-ma-preview');
    await tramMaDisposal;
    if (token !== request || previewId !== tramMaId) return;
    const skill = tramMa ??= new TramMaPreview({ world, under: fxUnder, over: fxOver, caster: from, impact: to,
      dummy: scene.dummy, loop: loopControl, shake: shakeControl });
    scene.prepare(tramMaTimeline);
    await skill.start((aim + 360) % 360, soundRequested ? audio : undefined);
    if (token !== request) return;
    loading(false);
    tramMaPlayingHud = true;
    el('status').textContent = 'Playing · Vạn Kiếm Trảm Ma' + (soundRequested && !skill.soundPlaying ? ' · Sound unavailable' : '');
  } catch (error) {
    if (token !== request) return;
    loading(false); leaveTramMa();
    el('status').textContent = 'Could not play. Replay to retry.';
    console.warn(error);
  }
}
function chooseTramMa() {
  const product = products.find(p => p.tier === 'free' && p.packId === swordId);
  if (!product) return;
  ++request;
  current?.stop(); current = undefined;
  greatsword.destroy(); stems.clear(); unloadOthers(''); stopSwordAudio();
  activeProduct = product;
  selected = packs.find(p => p.id === swordId)!;
  previewId = tramMaId;
  stageEl.dataset.preview = tramMaId;
  queueStageResize();
  if (location.hash !== '#' + tramMaId) history.pushState(null, '', '#' + tramMaId);
  layoutSelection(); renderSelection(); app.start();
  return castTramMa();
}
function focusTramMaStage() {
  const viewer = document.querySelector<HTMLElement>('.viewer')!;
  const chrome = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lh-eco-height')) || 0;
  window.scrollTo({ top: window.scrollY + viewer.getBoundingClientRect().top - chrome - 4, behavior: 'instant' });
}
const tramMaTimeline = { move: 'open' as const, windup: 0, release: 1400 };
skillSelect.onchange = () => {
  if (skillSelect.value === tramMaId) { void chooseTramMa(); return; }
  const product = products.find(p => p.tier === 'free' && p.packId === swordId);
  if (product) showProduct(product);
};

const swordPose = swordStagePose();
const handAnchor = { x: 0, y: 0 };
const casterPoseScratch = { x: 0, y: 0, lift: 0, visible: true, facing: 0 };
const targetPoseScratch = { ...casterPoseScratch };
const holdHud = el('preview-hold');
let holdPublished = false, tramMaPlayingHud = false;
const previewStatus = el('status');
function publishHold(frozen: boolean) {
  if (frozen === holdPublished) return;
  holdPublished = frozen;
  holdHud.textContent = frozen ? 'Hit-stop active' : 'Hit-stop off';
}
// One app ticker owns preview dispatch. Skill modules never register a ticker or RAF.
function tickPreview(ticker: Ticker) {
  const now = performance.now();
  if (previewId === tramMaId) {
    const elapsed = tramMa?.tick(now) ?? -1, frozen = tramMa?.frozen ?? false;
    moveTramMaCamera(elapsed);
    publishHold(frozen);
    if (tramMaPlayingHud && tramMa && !tramMa.active) {
      tramMaPlayingHud = false; previewStatus.textContent = 'Ready · Tap Replay';
    }
    scene.animate(frozen ? 0 : ticker.deltaMS, undefined, undefined, elapsed < 0 ? undefined : elapsed, undefined, undefined,
      tramMa && tramMa.directionDeg >= 0 ? (frozen ? tramMa.contactMs : tramMa.cameraMs) : undefined, tramMa?.directionDeg);
    scene.poseTramMaReceiver(tramMa?.directionDeg ?? -1, tramMa?.cameraMs ?? -1,
      tramMa?.contactMs ?? Infinity, tramMa?.releaseMs ?? Infinity);
    return;
  }
  moveCamera(ticker.deltaMS, instancedRun && Math.max(0, now - instancedRun.t0));
  const instancedMs = tickInstanced();
  const run = instancedRun;
  publishHold(!!run && run.playback.hitStopMs > 0 && run.ms >= run.playback.contactMs && run.ms < run.playback.contactMs + run.playback.hitStopMs);
  let authored = instancedMs;
  if (run?.rig && authored !== undefined) {
    const { contactMs, hitStopMs, frame } = run.playback;
    authored -= Math.min(hitStopMs, Math.max(0, authored - contactMs));
    sampleSwordStage(swordPose, run.rig, frame, authored, shakeControl.checked);
  }
  scene.animate(ticker.deltaMS, current?.pose('caster', casterPoseScratch), current?.pose('target', targetPoseScratch), current?.elapsedMs ?? authored,
    current?.anchor('hand_r', 'caster', handAnchor), run?.rig ? swordPose : undefined);
}
app.ticker.add(tickPreview);

const fpsHud = el('preview-fps'), memoryHud = el('preview-memory');
const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
let lastHeap = memory?.usedJSHeapSize;
const hudTimer = window.setInterval(() => {
  fpsHud.textContent = Math.round(app.ticker.FPS) + ' FPS';
  const heap = memory?.usedJSHeapSize;
  if (heap !== undefined && lastHeap !== undefined) {
    const next = Math.round((heap - lastHeap) / Math.max(1, app.ticker.FPS / 4));
    memoryHud.textContent = 'Heap Δ ' + next + ' B/frame';
  }
  lastHeap = heap;
}, 250);
for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href="#van-kiem-tram-ma"]'))) {
  link.addEventListener('click', event => {
    event.preventDefault();
    void chooseTramMa();
    focusTramMaStage();
  });
}
window.addEventListener('hashchange', () => {
  if (location.hash === '#' + tramMaId) { focusTramMaStage(); void chooseTramMa(); }
  else if (readHash()) showProduct(activeProduct);
});
el('replay').onclick = () => void cast();
el('stage').onclick = event => {
  if ((event.target as HTMLElement).closest('.aim-toolbar, .stage-toolbar')) return;
  // A click on the floor aims at the nearest of the eight stations (measured on the ground, not on the screen); near the centre it replays.
  const box = el('stage').getBoundingClientRect(), k = 1000 / box.width;
  const point = app.stage.toLocal({ x: (event.clientX - box.left) * k, y: (event.clientY - box.top) * k });
  const dx = point.x - CENTRE.x, dy = (point.y - CENTRE.y) / SQUASH;
  if (Math.hypot(dx, dy) < 60) return void cast();
  const step = Math.round(Math.atan2(dy, dx) * 180 / Math.PI / 45) * 45;
  aimAt(step === -180 ? 180 : step || 0);
};
const aims: [number, string][] = [[-135, 'up-left'], [-90, 'up'], [-45, 'up-right'], [180, 'left'], [0, 'right'], [135, 'down-left'], [90, 'down'], [45, 'down-right']];
function aimAt(deg: number) {
  if (aim === deg) return void cast();
  aim = deg; layoutSelection(); renderAim(); renderSelection(); void cast();
}
function renderAim() {
  el('aim').replaceChildren(...aims.map(([deg, name]) => {
    const button = document.createElement('button'); button.type = 'button'; button.innerHTML = arrowIcon(deg); button.title = `Cast ${name}`;
    button.setAttribute('aria-label', `Cast ${name}`); button.setAttribute('aria-pressed', String(deg === aim));
    button.onclick = () => aimAt(deg);
    return button;
  }));
}
renderAim();
el('loop').onchange = () => void cast();
el('sound').onchange = () => { if (previewId === tramMaId) { void castTramMa(); return; } if (el<HTMLInputElement>('sound').checked) void enableAudio().catch(() => {}); else stopSwordAudio(); };
el('shake').onchange = () => { vfx.shakeEnabled = el<HTMLInputElement>('shake').checked; if (instancedRun) instancedRun.playback.shake = vfx.shakeEnabled ? 1 : 0; };
el('search').oninput = renderList;
el('browse').onclick = () => {
  el('library').querySelector('aside')!.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start',
  });
  el('catalog-heading').focus({ preventScroll: true });
};
function flash(id: string, text: string) {
  const button = el(id); button.dataset.label ??= button.innerHTML;
  button.textContent = text; clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(setTimeout(() => { button.innerHTML = button.dataset.label!; delete button.dataset.timer; }, 1600));
}
async function copy(id: string, text: string) {
  try { await navigator.clipboard.writeText(text); flash(id, 'Copied ✓'); } catch { flash(id, 'Copy failed'); }
}
const assetUrl = (file: string) => isInstanced(selected) ? instancedUrl(selected, file) : new URL(`${packsBase}${file}`, location.href).href;
el('copy').onclick = () => { if (activeProduct.tier === 'free') void copy('copy', el('snippet').textContent!); };
el('copy-url').onclick = () => { if (activeProduct.tier === 'free') void copy('copy-url', assetUrl(fileOf(selectedId(), castDirection(), false))); };
el('download-kit').onclick = async () => {
  if (activeProduct.tier !== 'free') return;
  const pack = selected, id = pack.id, button = el<HTMLButtonElement>('download-kit');
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  try {
    const names = isInstanced(pack) ? [...bakedDirections(pack).map(d => fileOf(id, d, false)), ...instancedExtras(pack).map(f => f.file)]
      : bakedDirections(pack).flatMap(d => [fileOf(id, d, false), fileOf(id, d, true)]);
    const files = await Promise.all(names.map(async name => {
      const res = await fetch(assetUrl(name)); if (!res.ok) throw Error(`${name}: HTTP ${res.status}`);
      return { name: `${id}/${name}`, data: new Uint8Array(await res.arrayBuffer()) };
    }));
    const readme = isInstanced(pack) ? instancedReadme(pack) : [
      `# ${pack.name.en} (${pack.name.vi})`, '', `Free VFX Store pack (MIT). Live preview: ${location.origin}${location.pathname}#${id}`, '',
      `- \`${id}.vfxb\`: desktop`, `- \`${id}.m.vfxb\`: phones and small screens`,
      ...(pack.directions ? [`- \`${id}@<direction>.vfxb\` / \`.m.vfxb\`: the same skill baked toward ${Object.keys(pack.directions).join(', ')} degrees on the ground (0 = right, 90 = toward the camera); left-facing casts mirror these`] : []), '',
      '```sh', 'npm install @lenhonbp/pixijs-vfx-runtime', '```', '',
      'Serve both files with your game (here: next to the page) and load the one that fits the device:', '',
      '```ts',
      ...(pack.directions ? [
        "import { VfxPlayer, packDirection } from '@lenhonbp/pixijs-vfx-runtime';", '',
        "const tier = matchMedia('(max-width: 720px)').matches ? '.m' : '';",
        'const vfx = await VfxPlayer.create(app);',
        '// groundSquash: ground y / screen y of your camera (0.5 for 2:1 isometric)',
        'const { direction } = packDirection(caster, target, groundSquash);',
        `await vfx.load(\`./${id}\${direction ? '@' + direction : ''}\${tier}.vfxb\`);`,
        `vfx.play('${id}', { from: caster, to: target, groundSquash });`,
      ] : [
        "import { VfxPlayer } from '@lenhonbp/pixijs-vfx-runtime';", '',
        `const pack = matchMedia('(max-width: 720px)').matches ? './${id}.m.vfxb' : './${id}.vfxb';`,
        'const vfx = await VfxPlayer.create(app, { packs: [pack] });', `vfx.play('${id}', { from: caster, to: target });`,
      ]), '```', '',
      'Docs: https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/runtime/README.md', 'Support: lenhon.vfx@gmail.com', '',
    ].join('\n');
    files.push({ name: `${id}/README.md`, data: new TextEncoder().encode(readme) });
    const url = URL.createObjectURL(zip(files)), link = document.createElement('a');
    link.href = url; link.download = `vfx-store-${id}.zip`; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    flash('download-kit', 'Downloaded ✓');
  } catch (error) { console.warn(error); flash('download-kit', 'Download failed · retry'); }
  finally { button.removeAttribute('aria-busy'); }
};
// Inspection backdrops are drawn inside the canvas so additive layers composite onto them as they would in a game.
// Each is a 40 px tile repeated well past the world, so a camera pulled back for a tall effect never runs off its edge.
const paints: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
  dark: ctx => { ctx.fillStyle = '#0e1118'; ctx.fillRect(0, 0, 40, 40); },
  light: ctx => { ctx.fillStyle = '#eef0f4'; ctx.fillRect(0, 0, 40, 40); },
  checker: ctx => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 40, 40); ctx.fillStyle = '#d6d9e0'; ctx.fillRect(0, 0, 20, 20); ctx.fillRect(20, 20, 20, 20); }
};
const backdrops: Record<string, TilingSprite> = {};
function backdrop(mode: string) {
  if (!backdrops[mode]) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; paints[mode](canvas.getContext('2d')!);
    const sprite = backdrops[mode] = new TilingSprite({ texture: Texture.from(canvas), width: 4000, height: 3600 });
    sprite.position.set(-1500, -1500); world.addChildAt(sprite, 0);
  }
  return backdrops[mode];
}
const backgrounds = ['stage', 'dark', 'light', 'checker'];
function setBackground(mode: string) {
  if (!backgrounds.includes(mode)) mode = 'stage';
  el('stage').dataset.bg = mode; scene.backdrop.visible = mode === 'stage'; scene.compass.visible = mode === 'stage' || mode === 'dark';
  for (const key of Object.keys(paints)) if (key === mode || backdrops[key]) backdrop(key).visible = key === mode;
  document.querySelectorAll<HTMLButtonElement>('.stage-toolbar button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.bg === mode)));
  try { localStorage.setItem('lenhon-vfx-bg', mode); } catch {}
}
document.querySelector<HTMLElement>('.stage-toolbar')!.onclick = event => {
  event.stopPropagation();
  const mode = (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.bg;
  if (mode) setBackground(mode);
};
let savedBackground: string | null = null;
try { savedBackground = localStorage.getItem('lenhon-vfx-bg'); } catch {}
setBackground(savedBackground ?? 'stage');
// Eight-way keyboard aiming: arrow keys (hold two for a diagonal) or the numpad, while the stage is hovered or focused so the page still scrolls elsewhere.
const heldArrows = new Set<string>();
const numpadAims: Record<string, number> = { Numpad7: -135, Numpad8: -90, Numpad9: -45, Numpad4: 180, Numpad6: 0, Numpad1: 135, Numpad2: 90, Numpad3: 45 };
window.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) return;
  if (!el('stage').matches(':hover') && !el('stage').contains(document.activeElement)) return;
  if (event.code in numpadAims) { event.preventDefault(); if (!event.repeat) aimAt(numpadAims[event.code]); return; }
  if (!event.code.startsWith('Arrow')) return;
  event.preventDefault(); heldArrows.add(event.code);
  if (event.repeat) return;
  const x = +heldArrows.has('ArrowRight') - +heldArrows.has('ArrowLeft'), y = +heldArrows.has('ArrowDown') - +heldArrows.has('ArrowUp');
  if (x || y) aimAt(Math.round(Math.atan2(y, x) * 180 / Math.PI));
});
window.addEventListener('keyup', event => heldArrows.delete(event.code));
window.addEventListener('blur', () => heldArrows.clear());
window.addEventListener('keydown', event => { if (event.code === 'Space' && !['INPUT', 'BUTTON', 'TEXTAREA', 'A', 'SELECT', 'VIDEO'].includes((event.target as HTMLElement).tagName)) { event.preventDefault(); void cast(); } });
if (!initialTramMa) renderSelection();
if (initialTramMa) {
  requestAnimationFrame(() => { focusTramMaStage(); void chooseTramMa(); });
}
else if (activeProduct.tier === 'free' && isInstanced(selected)) {
  loading(true);
  const token = request;
  (selected.id === swordId ? greatsword.init(castDirection()) : loadInstanced(selected, castDirection())).then(() => {
    if (token !== request) return;
    loading(false); el('status').textContent = 'Ready · ' + sizeLabel();
  },
    () => { if (token === request) { loading(false); el('status').textContent = 'Pack download failed. Tap Replay to retry.'; } });
} else if (activeProduct.tier === 'free') {
  loading(true);
  const initialId = selectedId(), initialToken = ++request;
  try {
    if (await loadSelected(initialId, initialToken) && initialToken === request) { loading(false); el('status').textContent = 'Ready · ' + sizeLabel(); }
  } catch {
    if (initialToken === request) { loading(false); el('status').textContent = 'Pack download failed. Tap Replay to retry.'; }
  }
} else app.stop();
(window as any).__showcase = { vfx, app, packs: packs.filter(p => !isInstanced(p)), instancedPacks, products, from, to, world, scene, animate: scene.animate, cast, setBackground, preview: () => ({ id: previewId || selected.id, heading: tramMa?.directionDeg ?? (aim + 360) % 360,
  frame: tramMa?.frame ?? instancedRun?.playback.frame, originMs: tramMa?.originMs, sound: tramMa?.soundPlaying ?? false, frozen: tramMa?.frozen ?? false }), get current() { return current; }, instanced: () => instancedRun && { id: instancedRun.playback.pack.manifest.id, direction: instancedRun.playback.pack.manifest.direction, frame: instancedRun.playback.frame, ms: instancedRun.ms, sprites: [...fxUnder.children, ...fxOver.children].filter(c => c.visible).length, audio: !!instancedRun.source }, audioState: () => audio?.state, select(id: string) {
  const product = products.find(p => p.id === id);
  if (!product) throw new Error('Unknown catalog product: ' + id);
  showProduct(product, false);
} };
// On phones the preview dock is pinned to the top of the screen: the backdrop choice sits at the right of its header row (never over the
// canvas), and the page keeps the dock's height so anchors and keyboard focus never end up underneath it. On a desktop the backdrop choice
// and the playback controls share the tools row under the stage.
const phone = matchMedia('(max-width:720px)');
const backdropGroup = document.querySelector<HTMLElement>('.background-group')!;
const controlsRow = document.querySelector<HTMLElement>('.controls')!;
function placePreviewControls() {
  if (phone.matches) { document.querySelector('.arena-header')!.append(backdropGroup); document.querySelector('.stage-wrap')!.after(controlsRow); }
  else { const tools = document.querySelector('.stage-tools')!; tools.append(backdropGroup, controlsRow); }
}
placePreviewControls(); phone.addEventListener('change', placePreviewControls);
const dock = document.querySelector<HTMLElement>('.dock')!;
let dockFrame = 0, lastDockHeight = -1;
const updateDockHeight = () => {
  if (dockFrame) return;
  dockFrame = requestAnimationFrame(() => {
    dockFrame = 0;
    const next = phone.matches ? Math.round(dock.getBoundingClientRect().height) : 0;
    if (next === lastDockHeight) return;
    lastDockHeight = next;
    document.documentElement.style.setProperty('--dock-h', next + 'px');
  });
};
const dockResize = new ResizeObserver(updateDockHeight);
dockResize.observe(dock); phone.addEventListener('change', updateDockHeight);
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  ++request; window.clearInterval(hudTimer); app.ticker.remove(tickPreview); leaveTramMa(); greatsword.destroy();
  resize.disconnect(); dockResize.disconnect();
  cancelAnimationFrame(resizeFrame); cancelAnimationFrame(dockFrame);
  phone.removeEventListener('change', updateDockHeight); phone.removeEventListener('change', placePreviewControls);
  vfx.destroy(); stopSwordAudio(); void audio?.close(); app.destroy(true, { children: true });
}, { once: true });
