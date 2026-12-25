#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/make-share-pictures.mjs [ID ...]: what a shared link shows, 1200 x 630: showcase/pictures/ID.jpg for every effect and showcase/public/og-preview.jpg for
// the home page. The still pictures (scripts/make-pictures.mjs) with the studio's mark, drawn in Chromium (playwright; CHROMIUM names another one).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { logo, readClips } from '../showcase/build.mjs';

const HERE = resolve(import.meta.dirname, '../showcase'), only = process.argv.slice(2), clips = readClips(), plan = JSON.parse(readFileSync(join(HERE, 'pictures.json'), 'utf8'));
const data = (path, type) => `data:${type};base64,${readFileSync(join(HERE, path)).toString('base64')}`, W = 1200, H = 630;
const font = (name, path) => `@font-face { font-family: ${name}; font-weight: 100 900; src: url(${data(path, 'font/woff2')}); }`;
const style = `${font('Inter', '../brand/fonts/inter-latin-wght-normal.woff2')} ${font('InterVi', '../brand/fonts/inter-vietnamese-wght-normal.woff2')} ${font('Wordmark', 'src/wordmark.woff2')}
  * { margin: 0; box-sizing: border-box; } body { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; background: #0c0f13; color: #ece9e2; font-family: Inter, InterVi; }
  .logo { position: absolute; left: 64px; top: 60px; display: flex; align-items: center; gap: 18px; font: 600 28px/1 Wordmark; letter-spacing: -0.025em; } .logo svg { width: 40px; height: 40px; } .logo b { color: #d6b477; font-weight: 600; }
  .words { position: absolute; left: 64px; bottom: 58px; } h1 { font-size: 56px; line-height: 1.1; letter-spacing: -0.03em; font-weight: 560; } p { margin-top: 14px; color: #c3c5c5; font-size: 26px; }
  .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgb(12 15 19 / 0.8), transparent 46%), linear-gradient(transparent 55%, rgb(12 15 19 / 0.85)); }
  .four { position: absolute; right: 0; top: 0; display: grid; grid-template-columns: 315px 315px; } .four img { display: block; width: 315px; height: 315px; }`;
const html = body => `<!doctype html><meta charset="utf-8"><style>${style}</style>${body}<div class="logo">${logo()}</div>`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: process.env.CHROMIUM ? ['--no-sandbox', '--headless=old', '--disable-gpu'] : [] }), page = await browser.newPage({ viewport: { width: W, height: H } });
const shoot = async (body, path) => { await page.setContent(html(body)); await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())])); await page.screenshot({ path: join(HERE, path), type: 'jpeg', quality: 84 }); };

for (const c of clips) {
  if (only.length && !only.includes(c.id)) continue;
  // As high as the square of the shelf, but never less than 1000 wide, with the effect a little right of the middle, clear of the words.
  const { left, top, side } = plan[c.id], w = Math.min(1440, Math.max(1000, side * W / H)), h = w * H / W, k = W / w, x = Math.min(1440 - w, Math.max(0, left + side / 2 - w * 0.62)), y = Math.min(1080 - h, Math.max(0, top + side / 2 - h / 2));
  await shoot(`<img src="${data(`pictures/${c.id}.webp`, 'image/webp')}" style="position:absolute;width:${1440 * k}px;left:${-x * k}px;top:${-y * k}px"><div class="shade"></div><div class="words"><h1>${c.name.en}</h1><p>${c.name.vi}</p></div>`, `pictures/${c.id}.jpg`);
}
if (!only.length) await shoot(`<div class="four">${['heavenly-palms', 'raging-tide', 'hundred-venom-coil', 'white-lotus'].map(id => `<img src="${data(`pictures/${id}-tile.webp`, 'image/webp')}">`).join('')}</div><div class="words"><h1>${clips.length} wuxia<br>skill effects<br>for 2.5D games</h1><p>Le Nhon Studio</p></div>`, 'public/og-preview.jpg');
await browser.close();
