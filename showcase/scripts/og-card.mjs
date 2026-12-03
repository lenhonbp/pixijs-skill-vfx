// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// Renders showcase/public/og-preview.jpg, the 1200×630 card link previews show for vfx.lenhon.dev: one frame of an effect on
// the live stage (caster, effect and training dummy) beside the page's own headline, in the brand fonts and colours.
// The card states no effect count, so a release that adds effects cannot make it stale (the meta descriptions carry the count,
// filled in at build time). Playwright's fake clock is paused and stepped 1/30 s at a time, so the frame is the same on every run
// no matter how slowly software WebGL renders.
//
//   npm run build:showcase && npx vite preview --config showcase/vite.config.ts --port 4173
//   node showcase/scripts/og-card.mjs http://localhost:4173 [effect id = hoa-fireball] [frame = 25]
// CHROMIUM_PATH points at an existing Chromium when `npx playwright install chromium` is not an option.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const [base, id = 'hoa-fireball', frame = '25'] = process.argv.slice(2);
if (!base) throw new Error('usage: og-card.mjs <showcase url> [effect id] [frame]');
const file = p => new URL(`../../${p}`, import.meta.url);
const dataUrl = (p, type) => `data:${type};base64,${readFileSync(file(p)).toString('base64')}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// 1. The frame: the stage canvas at 2× after `frame` thirtieths of a second of the cast.
const stage = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
const page = await stage.newPage();
await page.clock.install({ time: new Date('2026-12-03T00:00:00Z') });
await page.goto(`${base.replace(/\/+$/, '')}/#${id}`);
const status = () => page.locator('#status').textContent();
for (let i = 0; i < 600 && !(await status())?.startsWith('Ready'); i++) { await page.clock.runFor(50); await page.waitForTimeout(25); }
if (!(await status())?.startsWith('Ready')) throw new Error(`${id} never became ready: ${await status()}`);
await page.locator('#shake').uncheck();
await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1500));
await page.clock.runFor(100);
await page.evaluate(() => { void window.__showcase.cast(); }); // not awaited: the cast only ends while the clock runs
for (let n = 0; n < Number(frame); n++) await page.clock.runFor(1000 / 30);
const shot = await page.screenshot({ type: 'png', clip: await page.locator('#stage canvas').first().boundingBox() });
await stage.close();

// 2. The card. The frame is 1060×614 CSS px of stage, scaled so the caster (30.5% across it) and the dummy (66%) stand at
// x ≈ 660 and 1085, right of the headline, with the stage fading into the ink under the text.
const mark = '<svg viewBox="0 0 32 32" width="40" height="40" fill="none" aria-hidden="true"><path d="M16 4.7 27.89 13.34 23.35 27.31H8.65L4.11 13.34Z" stroke="#d6b477" stroke-width="1.3" stroke-linejoin="round"/><path d="M16 4.7 23.35 27.31 4.11 13.34H27.89L8.65 27.31Z" stroke="#d6b477" stroke-width="0.9" stroke-linejoin="round" opacity=".4"/><circle cx="16" cy="4.7" r="2" fill="#ed9674"/><circle cx="27.89" cy="13.34" r="2" fill="#c6a783"/><circle cx="23.35" cy="27.31" r="2" fill="#d6b477"/><circle cx="8.65" cy="27.31" r="2" fill="#83bfd6"/><circle cx="4.11" cy="13.34" r="2" fill="#9cbe85"/></svg>';
const html = `<!doctype html><html><head><style>
@font-face { font-family: Inter; font-weight: 100 900; src: url(${dataUrl('brand/fonts/inter-latin-wght-normal.woff2', 'font/woff2')}) format('woff2'); }
@font-face { font-family: Mono; font-weight: 100 800; src: url(${dataUrl('brand/fonts/jetbrains-mono-latin-wght-normal.woff2', 'font/woff2')}) format('woff2'); }
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #0d1117; }
body { position: relative; font-family: Inter; color: #e6edf3; -webkit-font-smoothing: antialiased; font-feature-settings: "cv11", "ss01", "ss03"; }
.shot { position: absolute; left: 296px; top: -66px; width: 1194px; }
.fade { position: absolute; inset: 0; background: linear-gradient(90deg, #0d1117 0 31%, #0d1117cc 41%, #0d111700 54%), linear-gradient(0deg, #0d1117 0, #0d111700 22%); }
.copy { position: absolute; left: 72px; top: 0; bottom: 0; width: 560px; display: flex; flex-direction: column; justify-content: center; }
.brand { display: flex; align-items: center; gap: 14px; margin-bottom: 54px; font: 600 26px/1 Mono; letter-spacing: -0.01em; }
.brand b { font-weight: 600; color: #d6b477; }
.eyebrow { margin: 0 0 18px; color: #d6b477; font: 600 15px/1.6 Inter; letter-spacing: 2.4px; }
.eyebrow span { margin: 0 10px; color: #7d8590; }
h1 { margin: 0 0 24px; font-size: 68px; line-height: 1.04; letter-spacing: -0.035em; font-weight: 600; }
h1 em { display: block; color: #d6b477; font-style: normal; }
p.lede { margin: 0; color: #9198a1; font-size: 23px; line-height: 1.45; }
.url { position: absolute; left: 72px; bottom: 46px; color: #7d8590; font: 500 17px/1 Mono; }
</style></head><body>
<img class="shot" src="data:image/png;base64,${shot.toString('base64')}" alt="">
<div class="fade"></div>
<div class="copy">
  <div class="brand">${mark}<span>VFX <b>Store</b></span></div>
  <p class="eyebrow">THE FREE COLLECTION<span>/</span>PIXIJS 7 + 8</p>
  <h1>A little magic.<em>A lot of impact.</em></h1>
  <p class="lede">Free, game-ready 2.5D skill effects.<br>Preview every angle. MIT licensed.</p>
</div>
<div class="url">vfx.lenhon.dev</div>
</body></html>`;
const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await card.setContent(html, { waitUntil: 'load' });
await card.evaluate(() => document.fonts.ready);
writeFileSync(file('showcase/public/og-preview.jpg'), await card.screenshot({ type: 'jpeg', quality: 88 }));
await browser.close();
console.log(`showcase/public/og-preview.jpg: ${id}, frame ${frame}`);
