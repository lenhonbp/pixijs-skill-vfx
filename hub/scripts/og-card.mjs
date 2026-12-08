// Renders public/og.jpg, the 1200 × 630 link preview for both pages: name, role and studio, one line, and the two public projects.
// No counts on it (they change with every release and a cached preview would go stale). Run after changing the copy or images:
//   node hub/scripts/og-card.mjs            (from the repository root, Playwright is a root devDependency)
// CHROMIUM_PATH points Playwright at a browser of another version if its own is not installed.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const here = p => new URL(p, import.meta.url);
const b64 = p => readFileSync(here(p)).toString('base64');
const font = (family, file) => `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64(file)}) format("woff2");font-weight:100 900}`;
const mark = '<svg viewBox="0 0 36 36" width="34" height="34"><path d="M5 8 11 4l14 16.5V8l6-4v28h-6L11 15.5V26h7l4.75 6H5Z" fill="#d6b477"/></svg>';
const tile = (img, name, host) => `<figure><img src="data:image/webp;base64,${b64(img)}"><figcaption><b>${name}</b><span>${host}</span></figcaption></figure>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${font('Inter', '../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')}
${font('JetBrains Mono', '../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2')}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#0d1117;color:#e6edf3;font-family:Inter,sans-serif;
  background-image:radial-gradient(46rem 26rem at 8% -10%,#d6b47726,transparent 70%),radial-gradient(40rem 24rem at 100% 0%,#7cc7d618,transparent 70%)}
main{position:absolute;inset:0;padding:64px 72px;display:grid;grid-template-columns:1fr 430px;gap:56px;align-items:center}
.brand{display:flex;align-items:center;gap:12px;font:600 22px "JetBrains Mono",monospace;letter-spacing:-.01em}
.brand i{font-style:normal;color:#d6b477}
h1{margin-top:40px;font-size:66px;line-height:1;font-weight:650;letter-spacing:-.035em;white-space:nowrap}
.role{margin-top:18px;font:500 17px/1.5 "JetBrains Mono",monospace;letter-spacing:.05em;text-transform:uppercase;color:#d6b477}
.role span{display:block;color:#9198a1}
.line{margin-top:26px;max-width:560px;font-size:27px;line-height:1.35;color:#9198a1;font-weight:450}
aside{display:grid;gap:18px}
figure{border:1px solid #30363d;border-radius:14px;overflow:hidden;background:#12151c}
figure img{display:block;width:100%;height:196px;object-fit:cover;background:#0a0d12}
figcaption{display:flex;justify-content:space-between;align-items:baseline;padding:11px 16px;border-top:1px solid #21262d}
figcaption b{font-size:19px;font-weight:600}
figcaption span{font:15px "JetBrains Mono",monospace;color:#7d8590}
</style></head><body><main>
<section><p class="brand">${mark}<span>lenhon<i>.dev</i></span></p>
<h1>Le Thanh Nhon</h1><p class="role">Technical Founder &amp; Lead Architect<span>Le Nhon Studio</span></p>
<p class="line">Isometric art and real-time VFX for the open web and mobile.</p></section>
<aside>${tile('../public/media/props-street.webp', 'Iso Props', 'props.lenhon.dev')}${tile('../public/media/vfx-fire-dragon.webp', 'VFX Store', 'vfx.lenhon.dev')}</aside>
</main></body></html>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
writeFileSync(here('../public/og.jpg'), await page.screenshot({ type: 'jpeg', quality: 88 }));
await browser.close();
console.log('Wrote hub/public/og.jpg');
