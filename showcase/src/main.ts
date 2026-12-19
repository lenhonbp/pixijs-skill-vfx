// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import 'pixi.js/unsafe-eval'; // lets the page's CSP keep script-src 'self' (see vite.config.ts)
import { Application, Container, Texture, TilingSprite } from 'pixi.js';
import { GroundDissolveFilter, ISO_GROUND_SQUASH, InstancedPack, InstancedPlayback, V23_LAYER_SLOT_BIT, VfxPlayer, deriveContactsManifest, packDirection } from '../../runtime/src/index';
import type { CueEvent, FourPhaseLifecycleSpec, FourPhasePlaybackEngine, Playback } from '../../runtime/src/index';
import { mountVfxLabInspector, type LabSpeed } from './vfx-lab-inspector';
import '../../brand/fonts.css'; // latin + vietnamese only: the full @fontsource sets would add ~85 KB to the first load (budget in runtime/test/smoke.mjs)
import '../../brand/tokens.css';
import './style.css';
import { footer } from '../../brand/chrome.mjs';
import { createStage } from './stage';
import { sampleSwordStage, swordStageOf, swordStagePose, type SwordStage } from './sword-stage';
import { playSwordSound } from './sword-sound';
import { timelineOf } from './stick';
import { productDefinitions, resolveCatalog, splitSeal } from './catalog';
import type { CatalogProduct, ProductDefinition } from './catalog';
import instancedCatalog from './instanced-catalog.json';
import nextGenCatalog from './next-gen-catalog.json';
import stagedCatalog from './staged-catalog.json';
import type { TramMaPreview } from './tram-ma-preview';
import type { V23SpecPreview } from './v23-spec-preview';
import { sampleTramMaCamera } from './tram-ma-camera';
import { createCatalogView } from './catalog-view';
import { zip } from './zip';
import { effectDescription, effectPath, effectTitle, SITE } from './seo.mjs';
import { mountSheet } from './sheet';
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

interface Variant { bytes: number; desktopBytes?: number; mobileBytes?: number; file?: string; sha256?: string; offset?: number; rgba8Bytes?: number; frameCount?: number; desktopScales?: Record<string, number> }
interface HostedFile { file: string; bytes: number; sha256: string; mime?: string }
interface Entry extends Variant {
  id: string; name: { en: string; vi: string }; element: string; category: string; directions?: Record<string, Variant>;
  // Instanced packs (showcase/src/instanced-catalog.json): one container per ground direction in an immutable CDN release.
  format?: string; base?: string; release?: string; url?: string; bundleBytes?: number; contactMs?: number; hitStopMs?: number; audioSyncOffsetMs?: number; cues?: { t: number; type: string; id?: string }[];
  lifecycle?: FourPhaseLifecycleSpec;
  proceduralRibbon?: { kind: 'dragon-trajectory'; segments?: number; maxHalfWidth?: number; trailSpanFrames?: number; emberCount?: number };
  audio?: { metadata: string; stems: HostedFile[]; foley?: HostedFile }; extras?: HostedFile[];
  // How far the effect rises above the target's feet over the cast ([ms, px] keyframes, measured on the eight bakes), how far it reaches
  // below them, and how far it rises above the caster's feet at any time.
  // Staged V23 SkillSpec v2 preview path relative to fx/.
  spec?: string;
  stageRange?: number;
  sound?: { file: string; bytes: number; sha256: string };
  camera?: { above: number[][]; below: number; casterAbove: number };
}
const instancedPacks = instancedCatalog.packs as Entry[];
const isInstanced = (p: Entry) => p.format === 'lenhon-vfx-instanced';
// Next-Gen 8-direction bundles (showcase/src/next-gen-catalog.json): single R2 LVFX bundle with Range-addressable instanced headings + 4-phase lifecycle.
const nextGenPacks = nextGenCatalog.packs as Entry[];
const isNextGen = (p: Entry) => p.format === 'lenhon-nextgen-direction-bundle';
const isInstancedLike = (p: Entry) => isInstanced(p) || isNextGen(p);
// Staged previews (showcase/src/staged-catalog.json): a runtime-composed skill played from same-origin fx/ assets, with no download.
const stagedPacks = stagedCatalog.packs as Entry[];
const isStaged = (p: Entry) => p.format === 'lenhon-vfx-staged-preview';
const isV23Spec = (p: Entry) => isStaged(p) && typeof p.spec === 'string' && p.spec.length > 0;
const instancedUrl = (p: Entry, file: string) => isNextGen(p) ? p.url! : `${p.base!.replace(/\/+$/, '')}/${p.release}/${file}`;
// The app root is the folder that holds assets/ and packs/. An effect's own page (`<id>/index.html`) loads the same bundle from one
// level down, so the root is taken from where the bundle lives, not from the page's URL.
const here = import.meta.url;
const root = new URL('../', here);
const rootPath = root.pathname;
// The page's icons are relative links. Once the address bar moves to an effect's path the browser would resolve them against it and
// get a 404, so they are pinned to the address they resolve to now (the property reads back the resolved URL).
document.head.querySelectorAll<HTMLLinkElement>('link[rel=icon], link[rel=apple-touch-icon]').forEach(link => link.setAttribute('href', link.href));
/** The effect named by the path under the app root (`/thuy-frost-nova/` -> `thuy-frost-nova`), if any. */
const pathEffectId = () => location.pathname.startsWith(rootPath) ? location.pathname.slice(rootPath.length).replace(/\/+$/, '') : '';
// Free packs are same-origin by default. Set VITE_PACKS_URL (e.g. a CDN/R2 public URL) at build time to serve them elsewhere; the host must send CORS headers for this origin.
const packsBase = new URL(((import.meta.env.VITE_PACKS_URL as string | undefined)?.trim() || 'packs/free').replace(/\/+$/, '') + '/', root).href;
function arrowIcon(degrees: number, size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14m-6-6 6 6-6 6" transform="rotate(${degrees} 12 12)"/></svg>`;
}
// The headline number is the default visible production-standard catalog count, never a typed-in figure.
const productionDefinitions: ProductDefinition[] = [
  ...instancedCatalog.products as ProductDefinition[],
  ...nextGenCatalog.products as ProductDefinition[],
  ...stagedCatalog.products as ProductDefinition[],
];
const legacyCount = productDefinitions.filter(product => product.tier === 'free').length;
const freeCount = productionDefinitions.filter(product => product.tier === 'free').length;
document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<a class="skip-link" href="#library">Skip to the effect library</a>
<header class="site-header">
  <a class="brand" href="${rootPath}" aria-label="VFX Store home">
    <svg class="brand-mark" viewBox="0 0 32 32" width="32" height="32" fill="none" aria-hidden="true"><path d="M16 4.7 27.89 13.34 23.35 27.31H8.65L4.11 13.34Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M16 4.7 23.35 27.31 4.11 13.34H27.89L8.65 27.31Z" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round" opacity=".4"/><circle cx="16" cy="4.7" r="2" fill="#ed9674"/><circle cx="27.89" cy="13.34" r="2" fill="#c6a783"/><circle cx="23.35" cy="27.31" r="2" fill="#d6b477"/><circle cx="8.65" cy="27.31" r="2" fill="#83bfd6"/><circle cx="4.11" cy="13.34" r="2" fill="#9cbe85"/></svg>
    <span>VFX <b>Store</b></span><small>Effect library</small>
  </a>
  <nav aria-label="Main navigation"><a href="#catalog-heading">Browse effects</a><a href="https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/runtime">Runtime docs</a><a href="https://github.com/lenhonbp/pixijs-skill-vfx">GitHub <span aria-hidden="true">${arrowIcon(-45, 12)}</span></a></nav>
</header>
<main>
  <section class="intro" aria-labelledby="intro-title">
    <div class="intro-copy">
      <h1 id="intro-title">Game-ready VFX <em>for PixiJS</em></h1>
      <p class="lede">Preview 2.5D effects from eight directions. Download a kit and try it in your game.</p>
      <div class="intro-links"><a class="intro-primary" id="preview-link" href="#stage">Try the live preview ${arrowIcon(90, 14)}</a>
      <p class="intro-facts">${freeCount} free effects <span aria-hidden="true">·</span> MIT <span aria-hidden="true">·</span> PixiJS 7 + 8</p></div>
    </div>
  </section>
  <section id="library" class="library" aria-label="Interactive effect library">
    <aside aria-labelledby="catalog-heading">
      <div class="section-heading catalog-heading"><h2 id="catalog-heading" tabindex="-1">Browse effects</h2><span id="catalog-count" aria-live="polite">Loading…</span></div>
      <div id="catalog-access" role="group" aria-label="Product access" hidden></div>
      <label class="sr-only" for="collection-filter" hidden>Collection</label><select id="collection-filter" aria-label="Collection" hidden></select>
      <div class="search-field"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><label class="sr-only" for="search">Search effects and collections</label><input id="search" placeholder="Find an effect…" type="search" autocomplete="off"></div>
      <div id="filters" role="group" aria-label="Element filters"></div>
      <div id="list" class="skill-list" aria-label="Effects"></div>
      <button id="legacy-toggle" class="legacy-toggle" type="button" aria-pressed="false" hidden>Legacy archive</button>
      <p class="catalog-footnote">Every effect in this collection is free.</p>
    </aside>
    <div class="viewer">
      <div class="dock">
      <div class="arena-header"><div class="effect-heading"><p class="eyebrow" id="category">LIVE PREVIEW</p><h2><span id="selected-name">Loading collection…</span><span id="selected-seal" class="seal" hidden></span><span id="product-badge" class="product-badge"></span></h2><p id="selected-vi"></p></div><div class="effect-step" role="group" aria-label="Previous and next effect"><button id="prev-effect" type="button" aria-label="Previous effect" aria-keyshortcuts="[" title="Previous effect ( [ )">${arrowIcon(180, 14)}</button><button id="next-effect" type="button" aria-label="Next effect" aria-keyshortcuts="]" title="Next effect ( ] )">${arrowIcon(0, 14)}</button></div></div>
      <div class="stage-wrap">
        <div id="stage" data-bg="stage" tabindex="0" role="group" aria-label="Effect preview arena"></div>
        <div class="stage-bar"><p class="arena-tip"><span class="tip-mouse">Click</span><span class="tip-touch">Tap</span> the floor to aim and cast<span class="tip-keys"> <span aria-hidden="true">·</span> <kbd>SPACE</kbd> to replay <span aria-hidden="true">·</span> <kbd>ARROWS</kbd> to aim <span aria-hidden="true">·</span> <kbd>[</kbd> <kbd>]</kbd> to switch effect</span></p><span id="status" role="status" aria-live="polite">Loading…</span></div>
        <div id="preview-error" class="preview-error" hidden><p></p><button type="button">Reload preview</button></div>
        <div class="stage-tools"><div class="tool-group direction-group"><span class="tool-label" aria-hidden="true">Direction</span><div class="aim-toolbar" id="aim" role="group" aria-label="Cast direction"></div></div><div class="tool-group background-group"><span class="tool-label" aria-hidden="true">Backdrop</span><div class="stage-toolbar" role="group" aria-label="Preview background"><button type="button" data-bg="stage" title="Painted stage">Stage</button><button type="button" data-bg="dark" title="Dark #0e1118">Dark</button><button type="button" data-bg="light" title="Light">Light</button><button type="button" data-bg="checker" title="Transparent checkerboard: inspect additive glow and alpha">Alpha</button></div></div></div>
      </div>
      <div class="controls"><button id="replay" type="button"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.6 7.8M4 4v6h6"/></svg>Replay</button><label><input id="loop" type="checkbox"> Loop</label><label><input id="sound" type="checkbox"> Sound</label><label><input id="shake" type="checkbox" checked> Shake</label></div>
      </div>
      <div id="vfx-lab-slot"></div>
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
        <dl id="product-spec" class="product-spec" aria-label="Effect specifications" hidden></dl>
        <div class="product-specs"><div><h3 id="product-includes-title">In the download kit</h3><ul id="product-includes"></ul></div><div><h3>Compatibility</h3><ul id="product-compatibility"></ul></div></div>
        <p id="product-license" class="product-license"></p>
      </section>
      <div id="integration" class="integration"><div class="section-heading"><h3>From preview to your game</h3><span>npm i @lenhonbp/pixijs-vfx-runtime</span></div><pre><code id="snippet"></code></pre><div class="downloads" aria-label="Download the selected pack"><a id="download-desktop" download>Desktop pack <span></span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/></svg></a><a id="download-mobile" download>Mobile pack <span></span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/></svg></a></div><p class="integration-note">Individual packs follow the selected cast direction. The complete kit includes every direction.</p><div class="documentation-links"><a href="https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/runtime/README.md">Runtime documentation <span aria-hidden="true">${arrowIcon(-45, 12)}</span></a><a href="https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/skills/lenhon-vfx">Agent skill <span aria-hidden="true">${arrowIcon(-45, 12)}</span></a></div></div>
    </div>
  </section>
  <section id="premium" hidden aria-label="Future collections"><div id="premium-grid" class="premium-grid"></div></section>
  <p class="collection-note">Premium collections are planned for later. <span>This entire collection is free.</span></p>
  ${footer({
    brand: 'VFX', brandAccent: 'Store', copyright: '© 2026 Le Nhon Studio',
    links: [['MIT license', 'https://opensource.org/license/mit'], ['GitHub', 'https://github.com/lenhonbp/pixijs-skill-vfx'], ['Report an issue', 'https://github.com/lenhonbp/pixijs-skill-vfx/issues'], ['Get in touch', 'mailto:contact@lenhon.dev']],
    note: `All ${freeCount} effect packs and the runtime are free under MIT. Character artwork © 2026 Le Nhon Studio is separate and excluded from the MIT license.`,
  })}
</main>`;
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// Queue the responsive inspector module without holding up index and pack requests.
const studioQuery = matchMedia('(min-width: 1360px)');
const actions = document.querySelector<HTMLElement>('.actions')!;
const actionsSlot = document.createComment('actions slot');
actions.before(actionsSlot);
const replayButton = el<HTMLButtonElement>('replay');
const replaySlot = document.createComment('replay slot');
replayButton.before(replaySlot);
let syncLayout = () => {};
const loadStudio = () => import('./studio')
  .then(({ mountStudio }) => mountStudio(el('library'), studioQuery.media, () => syncLayout()))
  .catch(error => console.warn('The wide inspector could not load.', error));
if (studioQuery.matches) void loadStudio(); else studioQuery.addEventListener('change', () => void loadStudio(), { once: true });
mountSheet(document.getElementById('library')!, document.querySelector<HTMLElement>('.stage-bar')!); // phones: details live in a bottom sheet (see sheet.ts)
// Production-standard skills (instanced + next-gen + staged) are bundled in the app and render without fetching the legacy index.
// The legacy 28-pack index is fetched lazily only when a legacy URL is opened or the user opens the legacy archive.
const legacyProductIds = new Set(productDefinitions.filter(p => p.tier === 'free').map(p => p.packId));
const requestedLegacyId = () => {
  const [head] = location.hash.slice(1).split('/');
  if (head === 'product') return undefined;
  return [head, pathEffectId()].find(id => id && legacyProductIds.has(id));
};
const initialLegacyId = requestedLegacyId();
let legacyIndexPromise: Promise<Entry[]> | undefined;
function fetchLegacyIndex(): Promise<Entry[]> {
  legacyIndexPromise ??= fetch(`${packsBase}index.json`).then(response => {
    if (!response.ok) throw Error('Collection index unavailable');
    return response.json() as Promise<Entry[]>;
  });
  legacyIndexPromise.catch(() => { legacyIndexPromise = undefined; });
  return legacyIndexPromise;
}
if (initialLegacyId) {
  void fetchLegacyIndex().then(list => {
    const entry = list.find(p => p.id === initialLegacyId);
    if (!entry) return;
    // Same file the first cast loads (direction 0, desktop or mobile tier); the browser reuses the preloaded response.
    const mobile = matchMedia('(max-width:720px)').matches || (devicePixelRatio > 1.5 && innerWidth < 900);
    const link = document.createElement('link');
    link.rel = 'preload'; link.as = 'fetch'; link.crossOrigin = 'anonymous';
    link.href = new URL(`${packsBase}${entry.id}${mobile ? '.m' : ''}.vfxb`, location.href).href;
    document.head.append(link);
  }).catch(() => {});
}
function focusCatalog(event?: Event) {
  event?.preventDefault();
  const heading = el('catalog-heading');
  heading.scrollIntoView({ block: 'start' });
  heading.focus({ preventScroll: true });
}
document.querySelector('.site-header a[href="#catalog-heading"]')?.addEventListener('click', focusCatalog);

async function startShowcase() {
const app = new Application();
await app.init({ width: 1000, height: 580, backgroundColor: 0x0e1118, antialias: true, resolution: Math.min(devicePixelRatio, 2) * el('stage').clientWidth / 1000, autoDensity: true });
el('stage').prepend(app.canvas);
app.canvas.style.width = app.canvas.style.height = '100%';
const resize = new ResizeObserver(() => {
  const width = el('stage').clientWidth;
  if (!width) return; // A Premium product hides the live stage.
  const resolution = Math.min(devicePixelRatio, 2) * width / 1000;
  if (Math.abs(app.renderer.resolution - resolution) < .001) { compactStage = width < 640; return; }
  app.renderer.resolution = resolution;
  app.renderer.resize(1000, 580);
  app.canvas.style.width = app.canvas.style.height = '100%';
  // On a phone-sized stage the camera moves in a little so the units and effects are larger (applied by the camera, every frame).
  compactStage = width < 640;
});
let compactStage = false;
resize.observe(el('stage'));
const world = new Container(); app.stage.addChild(world);
// Caster and target sit on a 360 px ground ring around the stage centre. The camera squashes ground depth by exactly the ratio the
// packs are baked with (1/√3, pitch 35.264°, yaw 45°), so ground layers play 1:1 and the arena, compass and decals share one projection.
const SQUASH = ISO_GROUND_SQUASH, RANGE = 360, CENTRE = { x: 480, y: 350 };
const from = { x: 0, y: 0 }, to = { x: 0, y: 0 };
// The aim, in degrees as the aim buttons use them (0 right, 45 down-right, ...). A link can open the stage on one of the eight with
// ?aim=<deg>: lenhon.dev does, so its runner button shows the direction its clip of the skill was recorded in. Anything else is 0.
let aim = ((deg: number) => Number.isInteger(deg) && deg % 45 === 0 && deg > -180 && deg <= 180 ? deg : 0)(Number(new URLSearchParams(location.search).get('aim') ?? 0));
const ground = { centre: CENTRE, range: RANGE, squash: SQUASH };
function placeActors() {
  const a = aim * Math.PI / 180, vx = Math.cos(a) * ground.range, vy = Math.sin(a) * ground.range * SQUASH;
  const quantize = ground.range === RANGE ? Math.round : (x: number) => x;
  from.x = quantize(CENTRE.x - vx / 2); from.y = quantize(CENTRE.y - vy / 2);
  to.x = quantize(CENTRE.x + vx / 2); to.y = quantize(CENTRE.y + vy / 2);
}
placeActors();
// Camera: the 1000 × 580 world (phones: 1.22× in on the arena). A skill whose effect climbs higher than that (a catalog `camera` entry)
// pulls the camera back while it plays, just far enough to keep the whole effect and the arena in shot, then eases back in. The camera
// is a pair of edges, eased together, so the frame never crops what the target shot holds. Clicks map through the same transform.
const ARENA_BOTTOM = CENTRE.y + (RANGE / 2 + 62) * SQUASH + 13;
const shotOf = (zoom: number, x: number, y: number) => ({ x, top: y - 290 / zoom, bottom: y + 290 / zoom });
const homeShot = () => compactStage ? shotOf(1.22, CENTRE.x, CENTRE.y - 5 - 10 / 1.22) : shotOf(1, 500, 290);
const camera = homeShot();
function reachAbove(keys: number[][], ms: number) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= ms) i++;
  const [t0, v0] = keys[i], [t1, v1] = keys[Math.min(i + 1, keys.length - 1)];
  return t1 > t0 && ms > t0 ? v0 + (v1 - v0) * Math.min(1, (ms - t0) / (t1 - t0)) : v0;
}
function targetShot(ms: number | undefined) {
  const home = homeShot(), frame = selected && isInstanced(selected) ? selected.camera : undefined;
  if (!frame || ms === undefined) return home;
  // Look a little ahead so the camera is already back when a burst of swords leaves the ground, and a little behind so it holds while
  // the last of it comes down.
  let above = 0;
  for (let t = Math.max(0, ms - 300); t <= ms + 400; t += 50) above = Math.max(above, reachAbove(frame.above, t));
  const top = Math.min(home.top, to.y - above, from.y - frame.casterAbove), bottom = Math.max(ARENA_BOTTOM + 12, to.y + frame.below, from.y + 24);
  return bottom - top <= home.bottom - home.top ? home : { x: home.x, top, bottom };
}
function moveCamera(deltaMs: number, ms: number | undefined) {
  const shot = targetShot(ms), k = 1 - Math.exp(-deltaMs / 160);
  for (const key of ['x', 'top', 'bottom'] as const) camera[key] += Math.abs(shot[key] - camera[key]) < 0.05 ? shot[key] - camera[key] : (shot[key] - camera[key]) * k;
  const zoom = 580 / (camera.bottom - camera.top), y = (camera.top + camera.bottom) / 2;
  app.stage.scale.set(zoom); app.stage.pivot.set(camera.x, y); app.stage.position.set(500, 290);
  const home = homeShot(); scene.backdropEdge.alpha = Math.min(1, Math.max(0, ((camera.bottom - camera.top) / (home.bottom - home.top) - 1) * 5));
  // Screen-anchored layers of an instanced pack (full-frame dims and glows) cover what the camera shows, not the home frame.
  instancedRun?.playback.place({ caster: from, target: to, scale: instancedRun.scale, viewport: { x: camera.x, y, scale: VIEWPORT.scale / zoom } });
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
const packs: Entry[] = [...instancedPacks, ...nextGenPacks, ...stagedPacks];
const FEATURED_PRODUCT_IDS = ['cu-kiem', 'van-kiem-tram-ma'] as const;
const featuredRank = (id: string) => {
  const index = FEATURED_PRODUCT_IDS.indexOf(id as (typeof FEATURED_PRODUCT_IDS)[number]);
  return index === -1 ? FEATURED_PRODUCT_IDS.length : index;
};
const products: CatalogProduct[] = resolveCatalog(packs, productionDefinitions)
  .sort((a, b) => featuredRank(a.id) - featuredRank(b.id));
let legacyLoaded = false;
let legacyLoadTask: Promise<CatalogProduct[]> | undefined;
async function ensureLegacyLoaded(): Promise<CatalogProduct[]> {
  if (legacyLoaded) return products.filter(p => p.legacy);
  legacyLoadTask ??= fetchLegacyIndex().then(legacyEntries => {
    const legacyProducts = resolveCatalog(legacyEntries, productDefinitions).map(p => ({ ...p, legacy: true }));
    packs.push(...legacyEntries);
    products.push(...legacyProducts);
    legacyLoaded = true;
    return legacyProducts;
  });
  try { return await legacyLoadTask; }
  catch (error) { legacyLoadTask = undefined; throw error; }
}
if (initialLegacyId) {
  await ensureLegacyLoaded().catch(error => {
    resize.disconnect();
    app.destroy(true, { children: true });
    throw error;
  });
}
let selected = packs[0]!, current: Playback | undefined, request = 0;
let activeProduct = products.find(p => p.tier === 'free' && p.packId === selected.id)!;
const defaultProduct = activeProduct;
const freeProduct = (id: string) => products.find(p => p.tier === 'free' && p.packId === id);
/** The product the URL names: a premium "#product/<id>", a legacy "#<effect>" link, or the effect's path. Nothing at the app root. */
function locate(): CatalogProduct | undefined {
  const [head, rest] = location.hash.slice(1).split('/');
  if (head === 'product') return products.find(p => p.tier === 'premium' && p.id === rest);
  return (head ? freeProduct(head) : undefined) ?? freeProduct(pathEffectId());
}
/** Where a product lives: free effects have their own path, premium products a hash on the app root. */
const routeOf = (product: CatalogProduct) => product.tier === 'free' ? rootPath + effectPath(product.packId) : `${rootPath}#product/${product.id}`;
function readLocation() {
  const product = locate();
  if (!product) return false;
  activeProduct = product;
  if (product.tier === 'free') selected = packs.find(p => p.id === product.packId)!;
  return true;
}
function layoutSelection() { scene.setSwordStand(undefined); ground.range = selected.stageRange ?? RANGE; placeActors(); scene.layout(); }
if (!readLocation() && location.hash.startsWith('#product/')) history.replaceState(null, '', rootPath); // an unknown premium link falls back to the app root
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
/** Specifications read from the playback manifest (packs/free/index.json), never typed by hand: frames, layers, baked directions and both sizes. */
function showSpec(p: Entry | null, v: Variant) {
  const list = el('product-spec');
  list.hidden = !p;
  if (!p) { list.replaceChildren(); return; }
  const rows: [string, string][] = [['Frames', String(p.frameCount ?? v.frameCount ?? '')], ['Layers', String(Object.keys(p.desktopScales ?? {}).length || '')],
    ['Baked directions', String(bakedDirections(p).length)], ['Desktop pack', formatBytes(v.desktopBytes ?? v.bytes)], ['Mobile pack', v.mobileBytes ? formatBytes(v.mobileBytes) : '']];
  list.replaceChildren(...rows.filter(([, value]) => value).map(([label, value]) => {
    const row = document.createElement('div');
    row.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
    return row;
  }));
}
const bakedDirections = (p: Entry) => [0, ...Object.keys(p.directions ?? {}).map(Number)];
// Instanced packs bake all eight ground directions (0 = right, 90 = toward the camera) and never mirror.
const castDirection = () => isInstancedLike(selected) || isStaged(selected) ? ((aim % 360) + 360) % 360 : packDirection(from, to, SQUASH, bakedDirections(selected)).direction;
const fileOf = (id: string, direction: number, mobile: boolean) => {
  const p = packs.find(e => e.id === id);
  if (p && isNextGen(p)) return `${id}.vfxb`;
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
const catalogView = createCatalogView(products, { colors, labels, native, icons }, product => showProduct(product), {
  count: legacyCount,
  initialOpen: Boolean(initialLegacyId),
  load: ensureLegacyLoaded,
});
function showProduct(product: CatalogProduct, play = true) {
  ++request;
  current?.stop(); current = undefined; stopInstanced(); stopSwordAudio(); scene.reset(); loading(false);
  if (product.tier !== 'free' || product.packId !== tramMaId) leaveTramMa();
  if (product.tier !== 'free' || v23Spec?.id !== product.packId) leaveV23Spec();
  activeProduct = product;
  if (product.tier === 'free') {
    selected = packs.find(p => p.id === product.packId)!;
    layoutSelection(); renderSelection();
    if (play) { app.start(); void cast(); }
  } else {
    unloadOthers(''); releaseInstanced(); app.stop(); renderSelection();
  }
}
// Per-effect tab title, share/search metadata and canonical URL. The app root keeps the static page metadata from index.html;
// an effect's own URL (also the one served as a prerendered page) follows the selection.
const defaultMeta = { title: document.title, description: document.querySelector<HTMLMetaElement>('meta[name=description]')!.content };
function updateDocumentMeta() {
  const routed = !!locate();
  const free = activeProduct.tier === 'free';
  const title = routed ? effectTitle(activeProduct.name.en) : defaultMeta.title;
  const description = !routed ? defaultMeta.description : free ? effectDescription(activeProduct.name.en, activeProduct.name.vi, activeProduct.description) : activeProduct.description;
  const url = new URL(routed ? routeOf(activeProduct) : rootPath, location.origin).href;
  const set = (selector: string, attr: string, value: string) => document.head.querySelector(selector)?.setAttribute(attr, value);
  document.title = title;
  set('meta[name=description]', 'content', description);
  set('meta[property="og:title"]', 'content', title); set('meta[name="twitter:title"]', 'content', title);
  set('meta[property="og:description"]', 'content', description); set('meta[name="twitter:description"]', 'content', description);
  // Only the production origin is canonical; previews and localhost keep the static value.
  if (location.origin === SITE) { set('link[rel=canonical]', 'href', url); set('meta[property="og:url"]', 'content', url); }
}
// Keep the address bar on the selected product. Nothing changes when the URL already names it (arriving by link, Back, Forward) or
// when the default effect is showing at the app root; a legacy "#<effect>" link is replaced by the effect's own path, not pushed.
let firstRender = true;
function syncUrl() {
  const first = firstRender; firstRender = false;
  const located = locate();
  const legacyHash = located?.tier === 'free' && location.hash.length > 1 && !!freeProduct(location.hash.slice(1).split('/')[0]);
  if (located === activeProduct ? legacyHash : (located || activeProduct !== defaultProduct)) {
    history[first || legacyHash ? 'replaceState' : 'pushState'](null, '', routeOf(activeProduct));
  }
}
function renderSelection() {
  catalogView.renderProduct(activeProduct);
  // A seal in the catalog name ("⭐ Giant Sword [A15 Hardware Telemetry Pending]") is shown as a badge after the name, not as bracketed text.
  const shown = splitSeal(activeProduct.name.en), vi = splitSeal(activeProduct.name.vi).name;
  el('selected-name').textContent = shown.name;
  el('selected-seal').textContent = shown.seal; el('selected-seal').hidden = !shown.seal;
  el('selected-vi').textContent = vi === shown.name ? '' : vi;
  el('selected-vi').lang = 'vi';
  el('description').textContent = activeProduct.description;
  syncUrl();
  updateDocumentMeta();
  if (activeProduct.tier === 'premium') {
    el('category').textContent = 'PREMIUM / COLLECTION';
    el('snippet').textContent = '';
    for (const tier of ['desktop', 'mobile']) el('download-' + tier).removeAttribute('href');
    catalogView.updateSelection(activeProduct); return;
  }
  const id = selectedId(), direction = castDirection(), variant = variantOf(selected, direction);
  el('category').textContent = `LIVE PREVIEW / ${labels[selected.element].toUpperCase()} · ${native[selected.element].toUpperCase()} / ${selected.category.toUpperCase()}`;
  const staged = isStaged(selected);
  actions.classList.toggle('preview-only', staged); el('integration').hidden = staged;
  el('product-includes-title').textContent = staged ? 'In this preview' : 'In the download kit';
  showSpec(staged || isInstancedLike(selected) ? null : selected, variant);
  if (staged) {
    const items = isV23Spec(selected)
      ? ['Live preview in all eight directions', 'Schema-driven V23 SkillSpec v2 runtime', 'No download: this skill is preview-only']
      : ['Live preview in all eight directions', 'Mastered sound stem (Sound)', 'No download: this skill is preview-only'];
    el('product-includes').replaceChildren(...items.map(text => Object.assign(document.createElement('li'), { textContent: text })));
    el('product-compatibility').replaceChildren(Object.assign(document.createElement('li'), { textContent: 'PixiJS 8 · source runtime' }));
    catalogView.updateSelection(activeProduct); return;
  }
  el('integration').querySelector('.section-heading span')!.textContent = isNextGen(selected)
    ? `Next-Gen LVFX · 4-Phase (${selected.audioSyncOffsetMs ?? 19.44} ms audio sync)`
    : isInstanced(selected) ? 'Factory Instanced LVFX · v3' : 'npm i @lenhonbp/pixijs-vfx-runtime';
  el('snippet').textContent = isNextGen(selected)
    ? `// Next-Gen 8-direction LVFX bundle + Zero-GC FourPhasePlaybackEngine (audio offset ${selected.audioSyncOffsetMs ?? 19.44} ms)\n// Bundle URL: ${selected.url}`
    : isInstanced(selected)
    ? 'Factory Instanced LVFX (v3). The current npm release does not load this format. Use the linked source runtime.'
    : selected.directions
    ? `// Load the bake nearest the cast's ground direction (0, ±45, ±90; left casts mirror)\nconst { direction } = packDirection(caster, target, groundSquash);\nawait vfx.load(\`packs/free/${id}\${direction ? '@' + direction : ''}.vfxb\`);\nvfx.play('${id}', { from: caster, to: target, groundSquash });`
    : `const vfx = await VfxPlayer.create(app, { packs: ['packs/free/${id}.vfxb'] });\nvfx.play('${id}', { from: caster, to: target });`;
  for (const [tier, mobile, bytes] of [['desktop', false, isNextGen(selected) ? selected.bundleBytes ?? variant.bytes : variant.desktopBytes ?? variant.bytes], ['mobile', true, variant.mobileBytes]] as const) {
    const link = el<HTMLAnchorElement>('download-' + tier), file = fileOf(id, direction, mobile);
    link.href = assetUrl(file); link.download = file.split('/').pop()!; link.hidden = mobile && isInstancedLike(selected);
    link.title = `Download ${file}`; link.querySelector('span')!.textContent = bytes ? '· ' + formatBytes(bytes) : '';
  }
  const kit = el('download-kit');
  const kitBytes = isNextGen(selected)
    ? (selected.bundleBytes ?? variant.bytes)
    : bakedDirections(selected).reduce((n, d) => { const v = variantOf(selected, d); return n + (v.desktopBytes ?? v.bytes) + (v.mobileBytes ?? 0); }, 0)
      + instancedExtras(selected).reduce((n, f) => n + f.bytes, 0);
  kit.dataset.label = `Download kit (.zip) <span>· ${formatBytes(kitBytes)}</span>`;
  if (!kit.dataset.timer) kit.innerHTML = kit.dataset.label;
  catalogView.updateSelection(activeProduct);
}
async function cast() {
  if (activeProduct.tier !== 'free') return;
  const token = ++request, id = selectedId();
  current?.stop(); current = undefined; stopInstanced(); stopSwordAudio(); scene.reset(); loading(true); unloadOthers(id);
  if (isStaged(selected)) { releaseInstanced(); return isV23Spec(selected) ? castV23Spec(token) : castTramMa(token); }
  if (isInstancedLike(selected)) {
    if (el<HTMLInputElement>('sound').checked) await enableAudio().catch(() => {});
    if (token === request) return castInstanced(token);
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
function playCueTone(id?: string) {
  if (!audio) return;
  const oscillator = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
  oscillator.type = id === 'impact' ? 'triangle' : 'sine'; oscillator.frequency.setValueAtTime(id === 'impact' ? 100 : id === 'release' ? 420 : 260, now);
  oscillator.frequency.exponentialRampToValueAtTime(55, now + 0.18); gain.gain.setValueAtTime(0.04, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  oscillator.connect(gain).connect(audio.destination); oscillator.start(); oscillator.stop(now + 0.23); oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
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
  playCueTone(cue.id);
});
// Instanced packs: rows draw in two slots around the actors (flag bit 2 of each row); the stem is one mastered file started on the cast clock.
const fxUnder = new Container(), fxOver = new Container();
{ const actors = [scene.caster, scene.dummy].map(a => world.children.indexOf(a as Container)).filter(i => i >= 0); world.addChildAt(fxUnder, actors.length ? Math.min(...actors) : world.children.length); world.addChild(fxOver); }
const VIEWPORT = { x: 500, y: 290, scale: Math.max(1000 / 960, 580 / 540) };
let instancedPack: { url: string; pack: InstancedPack } | undefined, instancedLoad: { url: string; task: Promise<InstancedPack> } | undefined;
type LifecycleModule = typeof import('../../runtime/src/four-phase-lifecycle');
let lifecycleMod: LifecycleModule | undefined;
const loadLifecycle = () => lifecycleMod ? Promise.resolve(lifecycleMod) : import('../../runtime/src/four-phase-lifecycle').then(m => (lifecycleMod = m));
type DragonTrajectoryModule = typeof import('../../runtime/src/dragon-trajectory');
let dragonTrajectoryMod: DragonTrajectoryModule | undefined;
const loadDragonTrajectory = () => dragonTrajectoryMod ? Promise.resolve(dragonTrajectoryMod) : import('../../runtime/src/dragon-trajectory').then(m => (dragonTrajectoryMod = m));
let instancedRun: { playback: InstancedPlayback; scale?: number; direction: number; t0: number; ms: number; lastMs: number; token: number; cues: { t: number; event: CueEvent; fired: boolean }[]; source?: AudioBufferSourceNode; stem?: AudioBuffer; rig?: SwordStage; lifecycle?: FourPhasePlaybackEngine; dragonRibbon?: import('../../runtime/src/dragon-trajectory').DragonRibbonMesh; headLayer?: number } | undefined;
function alignNextGenActors(pack: InstancedPack) {
  from.x = CENTRE.x - pack.manifest.target.x / 2;
  from.y = CENTRE.y - pack.manifest.target.y / 2;
  to.x = CENTRE.x + pack.manifest.target.x / 2;
  to.y = CENTRE.y + pack.manifest.target.y / 2;
  scene.layout();
}
const stems = new Map<string, Promise<AudioBuffer>>();
const instancedExtras = (p: Entry): HostedFile[] => isInstanced(p) ? [...(p.extras ?? []), ...(p.audio ? [{ file: p.audio.metadata, bytes: 0, sha256: '' }, ...p.audio.stems, ...(p.audio.foley ? [p.audio.foley] : [])] : [])].filter(f => f.bytes || f.file.endsWith('.json')) : [];
async function fetchVerified(url: string, expected: { bytes: number; sha256?: string; offset?: number }): Promise<ArrayBuffer> {
  const init: RequestInit | undefined = expected.offset !== undefined
    ? { headers: { Range: `bytes=${expected.offset}-${expected.offset + expected.bytes - 1}` } }
    : undefined;
  const response = await fetch(url, init);
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  let buffer = await response.arrayBuffer();
  if (expected.offset !== undefined && response.status === 200 && buffer.byteLength > expected.bytes) {
    buffer = buffer.slice(expected.offset, expected.offset + expected.bytes);
  }
  if (buffer.byteLength !== expected.bytes) throw Error(`Size mismatch: ${url}`);
  if (expected.sha256 && crypto.subtle) {
    const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== expected.sha256) throw Error(`Checksum mismatch: ${url}`);
  }
  return buffer;
}
// One direction stays resident (its atlas is ~17-25 MB of VRAM); a newer direction replaces it once decoded.
function loadInstanced(p: Entry, direction: number): Promise<InstancedPack> {
  const variant = variantOf(p, direction);
  const fetchUrl = isNextGen(p) ? p.url! : instancedUrl(p, variant.file!);
  const key = isNextGen(p) ? `${fetchUrl}#${direction}` : fetchUrl;
  if (instancedPack?.url === key) return Promise.resolve(instancedPack.pack);
  if (instancedLoad?.url === key) return instancedLoad.task;
  const task = fetchVerified(fetchUrl, variant).then(buffer => InstancedPack.fromBuffer(buffer)).then(pack => {
    if (instancedLoad?.url !== key) { pack.destroy(); throw Error(`VFX load cancelled: ${p.id}`); }
    if (instancedRun) stopInstanced();
    instancedPack?.pack.destroy(); instancedPack = { url: key, pack }; instancedLoad = undefined;
    return pack;
  });
  instancedLoad = { url: key, task }; task.catch(() => { if (instancedLoad?.task === task) instancedLoad = undefined; });
  return task;
}
function loadStem(p: Entry, context: AudioContext): Promise<AudioBuffer> | undefined {
  const probe = document.createElement('audio'), stem = p.audio?.stems.find(s => probe.canPlayType(s.mime!) !== '');
  if (!stem) return undefined;
  const url = instancedUrl(p, stem.file);
  let task = stems.get(url);
  if (!task) { task = fetchVerified(url, stem).then(buffer => context.decodeAudioData(buffer)); stems.set(url, task); task.catch(() => stems.delete(url)); }
  return task;
}
function stopInstanced() {
  if (!instancedRun) return;
  try { instancedRun.source?.stop(); } catch {}
  instancedRun.source?.disconnect(); instancedRun.dragonRibbon?.destroy(); instancedRun.playback.destroy(); instancedRun = undefined;
}
function releaseInstanced() {
  stopInstanced(); instancedLoad = undefined;
  instancedPack?.pack.destroy(); instancedPack = undefined;
}
async function castInstanced(token: number) {
  const p = selected, direction = castDirection();
  try {
    const context = el<HTMLInputElement>('sound').checked ? audio : undefined;
    const [pack, stem, lc, dt] = await Promise.all([
      loadInstanced(p, direction),
      context ? loadStem(p, context)?.catch(error => { console.warn(error); return undefined; }) : undefined,
      p.lifecycle ? loadLifecycle() : undefined,
      p.proceduralRibbon?.kind === 'dragon-trajectory' ? loadDragonTrajectory() : undefined,
    ]);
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
    if (isNextGen(p)) alignNextGenActors(pack);
    scene.prepare(timeline);
    const runtimeHitStopMs = (pack.manifest.impact?.hitStopBaked || (pack.manifest.impact?.hitStopMs ?? 0) > 0) ? 0 : (p.hitStopMs ?? 0);
    const fixedScale = isNextGen(p) ? 1 : undefined;
    const playback = new InstancedPlayback(pack, { caster: from, target: to, under: fxUnder, over: fxOver, scale: fixedScale, viewport: VIEWPORT, hitStopMs: runtimeHitStopMs, shake: el<HTMLInputElement>('shake').checked ? 1 : 0 });
    const lifecycle = p.lifecycle && lc ? new lc.FourPhasePlaybackEngine(lc.parseFourPhaseLifecycle(p.lifecycle)) : undefined;
    const dragonRibbon = dt && p.proceduralRibbon ? new dt.DragonRibbonMesh({
      segments: p.proceduralRibbon.segments ?? 24,
      maxHalfWidth: p.proceduralRibbon.maxHalfWidth ?? 28,
      trailSpanFrames: p.proceduralRibbon.trailSpanFrames ?? 18,
      emberCount: p.proceduralRibbon.emberCount ?? 48,
    }) : undefined;
    if (dragonRibbon) fxOver.addChild(dragonRibbon.container);
    let source: AudioBufferSourceNode | undefined, lead = 0;
    if (stem && context && el<HTMLInputElement>('sound').checked) {
      if (!swordAudio) { swordAudio = context.createGain(); swordAudio.connect(context.destination); }
      source = context.createBufferSource(); source.buffer = stem; source.connect(swordAudio);
      // The picture follows the audio clock: both start one short scheduling lead from now, the picture offset by the output latency.
      lead = 0.04; source.start(context.currentTime + lead); lead += context.outputLatency || context.baseLatency || 0;
    }
    const headLayer = dragonRibbon ? (pack.manifest.layers?.indexOf('foreground') ?? -1) : -1;
    instancedRun = { playback, scale: fixedScale, direction, t0: performance.now() + lead * 1000, ms: 0, lastMs: 0, token, cues, source, stem, rig, lifecycle, dragonRibbon, headLayer };
    labInspector.controller.setContacts(deriveContactsManifest({
      effectId: p.id,
      durationMs: Math.round((pack.manifest.frameCount ?? 60) * 1000 / (pack.manifest.fps ?? 30)),
      fps: pack.manifest.fps ?? 30,
      cues: p.cues,
      hitStopMs: p.hitStopMs,
    }));
    if (labInspector.controller.paused) labInspector.controller.play();
    if (dragonRibbon) {
      dragonRibbon.update(0, from.x, from.y, to.x, to.y, direction, SQUASH);
      playback.setAnchorOffset(0, 0, 0, true);
      playback.setAnchorMatrix(0, null);
    }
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
  const soundFallback = !run.source && el<HTMLInputElement>('sound').checked && !!audio;
  if (run.lifecycle && lifecycleMod) {
    const dt = Math.max(0, ms - run.lastMs);
    run.lastMs = ms;
    run.lifecycle.f64[lifecycleMod.STATE_F64.DT_REAL_MS] = dt;
    const events = run.lifecycle.step();
    if (soundFallback && (events & lifecycleMod.PhaseEventBit.AUDIO_TRANSIENT_TRIGGER)) playCueTone('impact');
  }
  const tint = Number.parseInt((colors[selected.element] ?? colors.neutral).slice(1), 16);
  for (const cue of run.cues) if (!cue.fired && cue.t <= ms) { cue.fired = true; scene.cue(cue.event, tint); if (soundFallback && cue.event.type === 'sound') playCueTone(cue.event.id); }
  if (run.dragonRibbon) {
    const f = run.lifecycle && lifecycleMod
      ? run.lifecycle.f64[lifecycleMod.STATE_F64.VFX_MS] * 60 / 1000
      : run.playback.frameAt(ms);
    run.dragonRibbon.update(f, from.x, from.y, to.x, to.y, run.direction, SQUASH);
    const hs = run.dragonRibbon.spine.headSample;
    if (f < 65) {
      run.playback.setAnchorOffset(0, hs[4] * 0.65, hs[5] * 0.65, true);
      run.playback.setAnchorMatrix(0, run.dragonRibbon.spine.headTransform, 0, true, run.headLayer);
    } else {
      run.playback.setAnchorOffset(0, 0, 0, true);
      run.playback.setAnchorMatrix(0, null);
    }
  }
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
    `# ${p.name.en} (${p.name.vi})`, '', `Instanced LVFX pack from the VFX Store. Live preview: ${location.origin}${rootPath}${effectPath(p.id)}`, '',
    `- \`${fileOf(p.id, 0, false)}\` … \`${fileOf(p.id, dirs[dirs.length - 1], false)}\`: one LVFX container (format \`lenhon-vfx-instanced\`) per ground direction ${dirs.join(', ')} degrees (0 = right, 90 = toward the camera); each holds its manifest, texture sheets and LVQT v2 track`,
    '- `*.vfx.json`: the same manifests, readable', `- \`${p.audio?.metadata}\`: audio clock and cues; the stem is one mastered file: start it once with the cast, do not also play per-beat cues`,
    ...(p.audio?.stems ?? []).map(s => `- \`${s.file}\`: ${s.mime}`), ...(p.audio?.foley ? [`- \`${p.audio.foley.file}\`: the descent foley source used in the mix (not played separately)`] : []),
    '- `SHA256SUMS`, `pack.json`, `bake-provenance.json`: integrity and provenance', '',
    'Compatibility: Factory Instanced LVFX (v3). The current npm release does not load this format. The showcase uses the source runtime:',
    'https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/runtime', '',
    'Docs: https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/docs/pack-format.md', 'Support: contact@lenhon.dev', '',
  ].join('\n');
}
function nextGenReadme(p: Entry): string {
  const dirs = bakedDirections(p);
  const file = fileOf(p.id, 0, false);
  return [
    `# ${p.name.en} (${p.name.vi})`, '', `Next-Gen LVFX direction bundle from the VFX Store. Live preview: ${location.origin}${rootPath}${effectPath(p.id)}`, '',
    `- \`${file}\`: one \`lenhon-nextgen-direction-bundle\` container holding ${dirs.length} embedded \`lenhon-vfx-instanced\` (v3) direction slices (${dirs.join(', ')} degrees; 0 = right, 90 = toward the camera)`,
    `- 4-phase lifecycle: cast → approach → impact (${p.contactMs ?? 0} ms, ${p.hitStopMs ?? 0} ms hit-stop) → aftermath; audio sync offset ${p.audioSyncOffsetMs ?? 19.44} ms`, '',
    'Compatibility: Next-Gen Direction Bundle wrapping Factory Instanced LVFX (v3). Load a heading slice by byte range and decode it with `InstancedPack.fromBuffer(...)` + `FourPhasePlaybackEngine` from the source runtime:',
    'https://github.com/lenhonbp/pixijs-skill-vfx/tree/main/runtime', '',
    'Docs: https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/docs/pack-format.md', 'Support: contact@lenhon.dev', '',
  ].join('\n');
}
let tramMa: TramMaPreview | undefined, tramMaDisposal: Promise<void> | undefined, tramMaPlaying = false;
const tramMaId = 'van-kiem-tram-ma', tramMaTimeline = { move: 'open' as const, windup: 0, release: 1400 };
const tramMaShot = { x: CENTRE.x, top: 0, bottom: 580 };
function moveTramMaCamera(elapsed: number) {
  const fx = tramMa!, shot = tramMaShot;
  sampleTramMaCamera(shot, from, to, 1000 / 580, elapsed >= 0 ? elapsed : fx.cameraMs, fx.launchMs ?? tramMaTimeline.release, fx.contactMs ?? 4000, fx.releaseMs ?? 4150);
  camera.x = shot.x; camera.top = shot.top; camera.bottom = shot.bottom; // switching away eases back to the home shot from here
  app.stage.scale.set(580 / (shot.bottom - shot.top)); app.stage.pivot.set(shot.x, (shot.top + shot.bottom) / 2); app.stage.position.set(500, 290);
  scene.backdropEdge.alpha = Math.min(1, Math.max(0, ((shot.bottom - shot.top) / 580 - 1) * 5));
}
function leaveTramMa() {
  scene.poseTramMaReceiver(-1, -1, Infinity, Infinity);
  tramMaPlaying = false;
  if (!tramMa) return;
  const old = tramMa; tramMa = undefined;
  tramMaDisposal = old.destroy().catch(error => { console.warn(error); });
}
async function tramMaInstance() {
  const { TramMaPreview } = await import('./tram-ma-preview');
  await tramMaDisposal;
  return tramMa ??= new TramMaPreview({ world, under: fxUnder, over: fxOver, caster: from, impact: to, dummy: scene.dummy, loop: el<HTMLInputElement>('loop'), shake: el<HTMLInputElement>('shake') });
}
async function castTramMa(token: number) {
  tramMaPlaying = false; tramMa?.stop();
  try {
    const sound = el<HTMLInputElement>('sound').checked;
    if (sound) await enableAudio().catch(() => {});
    const skill = await tramMaInstance();
    if (token !== request || !isStaged(selected)) return;
    scene.prepare(tramMaTimeline);
    await skill.start(castDirection(), sound ? audio : undefined);
    if (token !== request) return;
    loading(false); tramMaPlaying = true;
    el('status').textContent = 'Playing · ' + sizeLabel() + (sound && !skill.soundPlaying ? ' · Sound unavailable' : '');
  } catch (error) {
    if (token !== request) return;
    loading(false); leaveTramMa(); scene.reset();
    el('status').textContent = 'Could not play. Replay to retry.'; console.warn(error);
  }
}
// Schema-driven V23 SkillSpec v2 staged previews: lazy-loaded only when a spec-backed staged entry is chosen.
let v23Spec: V23SpecPreview | undefined, v23Disposal: Promise<void> | undefined, v23Playing = false;
function moveV23Camera(fx: V23SpecPreview) {
  const home = homeShot();
  const baseZoom = 580 / (home.bottom - home.top);
  const zoom = baseZoom * (fx.active ? fx.cameraZoom : 1);
  const cx = home.x + (fx.active ? fx.cameraShakeX : 0);
  const cy = (home.top + home.bottom) / 2 + (fx.active ? fx.cameraShakeY : 0);
  camera.x = cx; camera.top = cy - 290 / zoom; camera.bottom = cy + 290 / zoom;
  app.stage.scale.set(zoom); app.stage.pivot.set(cx, cy); app.stage.position.set(500, 290);
  scene.backdropEdge.alpha = Math.min(1, Math.max(0, ((camera.bottom - camera.top) / (home.bottom - home.top) - 1) * 5));
}
function leaveV23Spec() {
  v23Playing = false;
  if (!v23Spec) return;
  const old = v23Spec; v23Spec = undefined;
  v23Disposal = old.destroy().catch(error => { console.warn(error); });
}
async function v23Instance(entry: Entry) {
  const { V23SpecPreview } = await import('./v23-spec-preview');
  await v23Disposal;
  if (v23Spec && v23Spec.id !== entry.id) { leaveV23Spec(); await v23Disposal; }
  return v23Spec ??= new V23SpecPreview({ world, under: fxUnder, over: fxOver, caster: from, impact: to, dummy: scene.dummy, loop: el<HTMLInputElement>('loop'), shake: el<HTMLInputElement>('shake') }, entry.id, entry.spec!);
}
async function castV23Spec(token: number) {
  v23Playing = false; v23Spec?.stop();
  try {
    const sound = el<HTMLInputElement>('sound').checked && !!selected.sound;
    if (sound) await enableAudio().catch(() => {});
    const skill = await v23Instance(selected);
    if (token !== request || !isV23Spec(selected)) return;
    scene.prepare({ move: 'open', windup: 0, release: skill.descentStartMs });
    await skill.start(castDirection(), sound ? audio : undefined);
    if (token !== request) return;
    loading(false); v23Playing = true;
    skill.setSpeed(labInspector.controller.speed);
    skill.setLayerMask(labInspector.controller.layerMask);
    labInspector.controller.setContacts(skill.getContactsManifest());
    if (labInspector.controller.paused) labInspector.controller.play();
    el('status').textContent = 'Playing · ' + sizeLabel() + (sound && !skill.soundPlaying ? ' · Sound unavailable' : '');
  } catch (error) {
    if (token !== request) return;
    loading(false); leaveV23Spec(); scene.reset();
    el('status').textContent = 'Could not play. Replay to retry.'; console.warn(error);
  }
}
const swordPose = swordStagePose();
const handAnchor = { x: 0, y: 0 }; // the pack's hand_r anchor, reused every frame: the caster's right hand goes there at the release
let labSpeed: LabSpeed = 1;
const labInspector = mountVfxLabInspector(
  document.getElementById('vfx-lab-slot')!,
  {
    onTickerModeChange(running) {
      if (running) {
        if (v23Spec && isV23Spec(selected)) {
          v23Spec.resume();
          v23Playing = true;
        }
        if (instancedRun) {
          let totalLead = 0;
          if (!instancedRun.source && instancedRun.stem && audio && audio.state === 'running' && el<HTMLInputElement>('sound').checked) {
            const offsetSec = instancedRun.ms / 1000;
            if (offsetSec < instancedRun.stem.duration) {
              if (!swordAudio) { swordAudio = audio.createGain(); swordAudio.connect(audio.destination); }
              const src = audio.createBufferSource();
              src.buffer = instancedRun.stem;
              src.connect(swordAudio);
              const lead = 0.04;
              src.start(audio.currentTime + lead, offsetSec);
              totalLead = lead + (audio.outputLatency || audio.baseLatency || 0);
              instancedRun.source = src;
            }
          }
          instancedRun.t0 = performance.now() - instancedRun.ms + totalLead * 1000;
        }
        app.ticker.start();
      } else {
        v23Spec?.pause();
        if (instancedRun?.source) {
          try { instancedRun.source.stop(); } catch {}
          instancedRun.source.disconnect();
          instancedRun.source = undefined;
        }
        app.ticker.stop();
      }
    },
    onDirtyRender() {
      app.render();
    },
    onSeek(normalizedT, timeMs) {
      if (v23Spec && isV23Spec(selected)) {
        const ms = v23Spec.renderAt(normalizedT);
        moveV23Camera(v23Spec);
        scene.animate(0, undefined, undefined, ms);
      } else if (instancedRun) {
        instancedRun.ms = timeMs;
        instancedRun.playback.update(timeMs);
        moveCamera(0, timeMs);
        scene.animate(0, undefined, undefined, timeMs);
      }
    },
    onSpeedChange(speed) {
      labSpeed = speed;
      v23Spec?.setSpeed(speed);
    },
    onLayerMaskChange(mask) {
      v23Spec?.setLayerMask(mask);
      fxGround.visible = (mask & V23_LAYER_SLOT_BIT.GROUND_DECAL) !== 0;
      fxBody.visible = (mask & V23_LAYER_SLOT_BIT.BODY_RESIDUAL) !== 0;
      if (!v23Spec || !isV23Spec(selected)) {
        fxUnder.visible = (mask & (V23_LAYER_SLOT_BIT.GROUND_DECAL | V23_LAYER_SLOT_BIT.REAR_VFX)) !== 0;
        fxOver.visible = (mask & (V23_LAYER_SLOT_BIT.FRONT_VFX | V23_LAYER_SLOT_BIT.DEBRIS_OVERLAY)) !== 0;
      }
    },
  },
  el('stage'),
);
app.ticker.add((ticker: any) => {
  if (v23Spec && isV23Spec(selected)) {
    const elapsed = v23Spec.tick(performance.now()), frozen = v23Spec.frozen;
    moveV23Camera(v23Spec);
    if (elapsed >= 0) labInspector.controller.syncLiveProgress(elapsed);
    if (v23Playing && !v23Spec.active) { v23Playing = false; el('status').textContent = 'Ready · ' + sizeLabel(); }
    scene.animate(frozen ? 0 : ticker.deltaMS * labSpeed, undefined, undefined, elapsed < 0 ? undefined : elapsed);
    return;
  }
  if (tramMa && isStaged(selected)) {
    const elapsed = tramMa.tick(performance.now()), frozen = tramMa.frozen;
    moveTramMaCamera(elapsed);
    if (tramMaPlaying && !tramMa.active) { tramMaPlaying = false; el('status').textContent = 'Ready · ' + sizeLabel(); }
    scene.animate(frozen ? 0 : ticker.deltaMS, undefined, undefined, elapsed < 0 ? undefined : elapsed, undefined, undefined,
      tramMa.directionDeg >= 0 ? (frozen ? tramMa.contactMs : tramMa.cameraMs) : undefined, tramMa.directionDeg);
    scene.poseTramMaReceiver(tramMa.directionDeg, tramMa.cameraMs, tramMa.contactMs ?? Infinity, tramMa.releaseMs ?? Infinity);
    return;
  }
  moveCamera(ticker.deltaMS, instancedRun && Math.max(0, performance.now() - instancedRun.t0));
  const instancedMs = tickInstanced();
  const run = instancedRun;
  let authored = instancedMs;
  if (run?.rig && authored !== undefined) {
    const { contactMs, hitStopMs, frame } = run.playback;
    authored -= Math.min(hitStopMs, Math.max(0, authored - contactMs));
    sampleSwordStage(swordPose, run.rig, frame, authored, el<HTMLInputElement>('shake').checked);
  }
  scene.animate(ticker.deltaMS, current?.pose('caster'), current?.pose('target'), current?.elapsedMs ?? authored, current?.anchor('hand_r', 'caster', handAnchor), run?.rig ? swordPose : undefined);
});
// Back/Forward and in-page "#…" links: show whatever the URL names now (the default effect at the app root).
const followUrl = () => {
  const next = locate();
  if (!next && requestedLegacyId()) {
    void ensureLegacyLoaded().then(legacy => {
      catalogView.addLegacyProducts(legacy, true);
      const resolved = locate() ?? defaultProduct;
      if (resolved !== activeProduct) showProduct(resolved);
    }).catch(error => console.warn(error));
    return;
  }
  const target = next ?? defaultProduct;
  if (target !== activeProduct) showProduct(target);
};
window.addEventListener('popstate', followUrl);
window.addEventListener('hashchange', followUrl);
el('replay').onclick = () => void cast();
el('preview-link').onclick = () => void cast();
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
const aimButtons = aims.map(([deg, name]) => {
  const button = document.createElement('button'); button.type = 'button'; button.innerHTML = arrowIcon(deg); button.title = `Cast ${name}`;
  button.setAttribute('aria-label', `Cast ${name}`);
  button.onclick = () => aimAt(deg);
  return button;
});
el('aim').append(...aimButtons);
function renderAim() {
  aimButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(aims[i][0] === aim)));
}
renderAim();
el('loop').onchange = () => void cast();
el('sound').onchange = () => { if (isStaged(selected)) { if (selected.sound) void cast(); return; } if (el<HTMLInputElement>('sound').checked) void enableAudio().catch(() => {}); else stopSwordAudio(); };
el('shake').onchange = () => { vfx.shakeEnabled = el<HTMLInputElement>('shake').checked; if (instancedRun) instancedRun.playback.shake = vfx.shakeEnabled ? 1 : 0; };
function flash(id: string, text: string) {
  const button = el(id); button.dataset.label ??= button.innerHTML;
  button.textContent = text; clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(setTimeout(() => { button.innerHTML = button.dataset.label!; delete button.dataset.timer; }, 1600));
}
async function copy(id: string, text: string) {
  try { await navigator.clipboard.writeText(text); flash(id, 'Copied ✓'); } catch { flash(id, 'Copy failed'); }
}
const assetUrl = (file: string) => isNextGen(selected) ? selected.url! : isInstanced(selected) ? instancedUrl(selected, file) : new URL(`${packsBase}${file}`, location.href).href;
el('copy').onclick = () => { if (activeProduct.tier === 'free' && !isStaged(selected)) void copy('copy', el('snippet').textContent!); };
el('copy-url').onclick = () => { if (activeProduct.tier === 'free' && !isStaged(selected)) void copy('copy-url', assetUrl(fileOf(selectedId(), castDirection(), false))); };
el('download-kit').onclick = async () => {
  if (activeProduct.tier !== 'free' || isStaged(selected)) return;
  const pack = selected, id = pack.id, button = el<HTMLButtonElement>('download-kit');
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  try {
    const names = isNextGen(pack) ? [fileOf(id, 0, false)]
      : isInstanced(pack) ? [...bakedDirections(pack).map(d => fileOf(id, d, false)), ...instancedExtras(pack).map(f => f.file)]
      : bakedDirections(pack).flatMap(d => [fileOf(id, d, false), fileOf(id, d, true)]);
    const files = await Promise.all(names.map(async name => {
      const res = await fetch(assetUrl(name)); if (!res.ok) throw Error(`${name}: HTTP ${res.status}`);
      return { name: `${id}/${name}`, data: new Uint8Array(await res.arrayBuffer()) };
    }));
    const readme = isNextGen(pack) ? nextGenReadme(pack) : isInstanced(pack) ? instancedReadme(pack) : [
      `# ${pack.name.en} (${pack.name.vi})`, '', `Free VFX Store pack (MIT). Live preview: ${location.origin}${rootPath}${effectPath(id)}`, '',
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
      'Docs: https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/runtime/README.md', 'Support: contact@lenhon.dev', '',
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
// Previous/next effect through the list as currently filtered (the DOM order is what the user sees), wrapping at the ends.
function stepEffect(delta: number) {
  const ids = Array.from(document.querySelectorAll<HTMLElement>('#list [data-product-id]'), node => node.dataset.productId!);
  if (!ids.length) return;
  const at = ids.indexOf(activeProduct.id);
  const slot = at < 0 ? (delta < 0 ? ids.length - 1 : 0) : (at + delta + ids.length) % ids.length;
  const next = products.find(p => p.id === ids[slot]);
  if (!next) return;
  showProduct(next);
  document.querySelector('#list .selected')?.scrollIntoView({ block: 'nearest' });
}
el('prev-effect').onclick = () => stepEffect(-1);
el('next-effect').onclick = () => stepEffect(1);
window.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || (event.key !== '[' && event.key !== ']')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) return;
  if (!event.shiftKey && labInspector.controller.contactCount > 0) return;
  event.preventDefault(); stepEffect(event.key === ']' ? 1 : -1);
});
renderSelection();
if (activeProduct.tier === 'free' && isStaged(selected)) {
  loading(true);
  const initialToken = ++request;
  try {
    if (isV23Spec(selected)) {
      const skill = await v23Instance(selected);
      await skill.init(castDirection());
      labInspector.controller.setContacts(skill.getContactsManifest());
    } else {
      const skill = await tramMaInstance();
      await skill.init(castDirection());
    }
    if (initialToken === request) { loading(false); el('status').textContent = 'Ready · ' + sizeLabel(); }
  } catch (error) {
    if (initialToken === request) { loading(false); el('status').textContent = 'Preview download failed. Tap Replay to retry.'; console.warn(error); }
  }
} else if (activeProduct.tier === 'free' && isInstancedLike(selected)) {
  loading(true);
  const initialToken = ++request;
  try {
    const pack = await loadInstanced(selected, castDirection());
    if (initialToken === request) {
      labInspector.controller.setContacts(deriveContactsManifest({
        effectId: selected.id,
        durationMs: Math.round((pack.manifest.frameCount ?? 60) * 1000 / (pack.manifest.fps ?? 30)),
        fps: pack.manifest.fps ?? 30,
        cues: selected.cues,
        hitStopMs: selected.hitStopMs,
      }));
      if (isNextGen(selected)) alignNextGenActors(pack);
      if (selected.id === 'cu-kiem') {
        const rig = swordStageOf(pack);
        if (rig) { const stand = swordStagePose(); sampleSwordStage(stand, rig, 0, 0, false); scene.setSwordStand(stand); }
      }
      loading(false); el('status').textContent = 'Ready · ' + sizeLabel();
    }
  } catch {
    if (initialToken === request) { loading(false); el('status').textContent = 'Pack download failed. Tap Replay to retry.'; }
  }
} else if (activeProduct.tier === 'free') {
  loading(true);
  const initialId = selectedId(), initialToken = ++request;
  try {
    if (await loadSelected(initialId, initialToken) && initialToken === request) { loading(false); el('status').textContent = 'Ready · ' + sizeLabel(); }
  } catch {
    if (initialToken === request) { loading(false); el('status').textContent = 'Pack download failed. Tap Replay to retry.'; }
  }
} else app.stop();
(window as any).__showcase = { vfx, app, lab: labInspector.controller, get packs() { return packs.filter(p => !isInstancedLike(p) && !isStaged(p)); }, instancedPacks, nextGenPacks, stagedPacks, products, loadLegacy: async (reveal = true) => {
  const legacy = await ensureLegacyLoaded();
  catalogView.addLegacyProducts(legacy, reveal);
  return legacy;
}, from, to, world, scene, animate: scene.animate, cast, setBackground, get current() { return current; }, instanced: () => instancedRun && { id: instancedRun.playback.pack.manifest.id, direction: instancedRun.playback.pack.manifest.direction, frame: instancedRun.playback.frame, ms: instancedRun.ms, phase: lifecycleMod ? instancedRun.lifecycle?.i32[lifecycleMod.STATE_I32.PHASE] : undefined, sprites: [...fxUnder.children, ...fxOver.children].filter(c => c.visible).length, audio: !!instancedRun.source }, audioState: () => audio?.state, preview: () => (v23Spec && isV23Spec(selected))
  ? { id: v23Spec.id, heading: v23Spec.directionDeg, frame: v23Spec.frame, active: v23Spec.active, frozen: v23Spec.frozen, sound: v23Spec.soundPlaying }
  : tramMa && { id: tramMaId, heading: tramMa.directionDeg, frame: tramMa.frame, active: tramMa.active, frozen: tramMa.frozen, sound: tramMa.soundPlaying }, select(id: string) {
  const product = products.find(p => p.id === id);
  if (!product) throw new Error('Unknown catalog product: ' + id);
  showProduct(product, false);
} };
// Move the same controls between layouts. The backdrop and replay slots travel with the inspector's adopted rows,
// while the action slot stays in the viewer. This preserves bindings and restores order after resizing.
const phone = matchMedia('(max-width:720px)');
const backdropGroup = document.querySelector<HTMLElement>('.background-group')!;
const backdropSlot = document.createComment('backdrop slot');
backdropGroup.before(backdropSlot);
function placePreviewControls() {
  if (phone.matches) document.querySelector('.arena-header')!.append(backdropGroup);
  else backdropSlot.after(backdropGroup);
  const wide = el('library').classList.contains('studio');
  if (wide || phone.matches || studioQuery.matches) {
    replaySlot.after(replayButton);
    if (!wide) actionsSlot.after(actions);
  } else {
    actions.prepend(replayButton);
    document.querySelector('.arena-header')!.after(actions);
  }
}
syncLayout = placePreviewControls;
placePreviewControls();
phone.addEventListener('change', placePreviewControls);
studioQuery.addEventListener('change', placePreviewControls);
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  labInspector.destroy(); leaveV23Spec(); leaveTramMa(); releaseInstanced(); resize.disconnect(); vfx.destroy(); stopSwordAudio(); void audio?.close(); app.destroy(true, { children: true });
}, { once: true });
}
void startShowcase().catch(error => {
  const notice = el('preview-error');
  notice.querySelector('p')!.textContent = 'The preview could not start. Reload to retry. If it still fails, check your connection and WebGL support.';
  notice.querySelector('button')!.onclick = () => location.reload();
  notice.hidden = false;
  el('status').textContent = 'Preview unavailable';
  el('catalog-count').textContent = 'Catalog unavailable';
  el('selected-name').textContent = 'Preview unavailable';
  el('selected-seal').hidden = true;
  el('category').textContent = '';
  for (const selector of ['.stage-tools', '.controls', '.actions', '#open-details', '.effect-step', '.search-field', '#preview-link', '#stage']) {
    document.querySelector<HTMLElement>(selector)?.setAttribute('hidden', '');
  }
  console.warn(error);
});
