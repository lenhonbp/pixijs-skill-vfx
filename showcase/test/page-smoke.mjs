// Copyright (c) 2026 Le Nhon Studio — MIT
// The built page in a browser, called by runtime/test/smoke.mjs. The test browser has no H.264, so films are checked by site.test.mjs instead.
// The stage takes its packs from the public release, so this part needs the network: it shows that the page's own security policy, the host and the packs fit together.
import assert from 'node:assert/strict';

/** @param {{ page: import('playwright').Page, url: string, errors?: string[] }} on */
export async function siteSmoke({ page, url, errors = [] }) {
  const card = page.locator('.card'), shown = () => page.locator('.grid li:not([hidden])').count();
  await page.goto(`${url}/`); const all = await card.count(); assert.ok(all > 0); assert.equal(await shown(), all);
  const first = await card.nth(0).getAttribute('data-id'), last = await card.nth(all - 1).getAttribute('data-id');
  assert.equal(await page.locator('#film').getAttribute('poster').then(p => p.includes(`/${first}.`)), true);
  await card.nth(all - 1).click(); assert.equal(new URL(page.url()).pathname, `/${last}/`); assert.ok((await page.locator('#film').getAttribute('src')).includes(`/${last}.`));
  await page.goBack(); assert.ok((await page.locator('#film').getAttribute('src')).includes(`/${first}.`));
  const combos = await page.evaluate(() => JSON.parse(document.getElementById('clips').textContent).clips.filter(c => c.grade === 'combo').length);
  await page.getByRole('button', { name: 'Combo', exact: true }).click(); assert.equal(await shown(), combos); await page.getByRole('button', { name: /^All/ }).click();
  await page.locator('#find').fill('no such effect'); assert.equal(await shown(), 0); assert.equal(await page.locator('#none').isVisible(), true); await page.locator('#find').fill('');
  await page.goto(`${url}/${last}/`); assert.equal(await page.locator('#now').innerText(), await card.nth(all - 1).locator('b').innerText());
  if (process.env.VFX_SCREENSHOT) await page.screenshot({ path: process.env.VFX_SCREENSHOT, fullPage: true });
  const view = page.viewportSize(); await page.setViewportSize({ width: 375, height: 812 }); await page.goto(`${url}/`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'the page must fit a phone');
  if (process.env.VFX_MOBILE_SCREENSHOT) await page.screenshot({ path: process.env.VFX_MOBILE_SCREENSHOT, fullPage: true });
  await page.setViewportSize(view);
  for (const n of [0, all - 1]) {
    const id = await card.nth(n).getAttribute('data-id'); await page.goto(`${url}/${id}/`); const floor = page.locator('#floor'), told = async text => { for (let k = 0; k < 300; k++) { if (await page.locator('#told').innerText() === text) return; await page.waitForTimeout(200); } assert.fail(`${id}: the stage says ${await page.locator('#told').innerText()}`); };
    await page.locator('#open').click(); await page.locator('#floor canvas').waitFor(); await told('');
    // Over and over, because a slow machine may take its first picture of a short effect after the end of it.
    const again = page.locator('#again'); await again.click(); assert.equal(await again.getAttribute('aria-pressed'), 'true'); await told('');
    const pictures = []; for (let i = 0; i < 12 && new Set(pictures).size < 3; i++) { pictures.push((await floor.screenshot()).toString('base64')); await page.waitForTimeout(170); }
    assert.ok(new Set(pictures).size > 2, `${id}: ${new Set(pictures).size} different pictures of ${pictures.length} on the stage; ${errors.join(' | ') || 'no error on the page'}`); await again.click();
    const aim = page.locator('#pad button[aria-label="Down right"]'); if (await aim.isEnabled()) { await aim.click(); await page.waitForTimeout(100); await told(''); assert.equal(await aim.getAttribute('aria-pressed'), 'true'); }
    if (process.env.VFX_SCREENSHOT) { await page.waitForTimeout(700); await page.screenshot({ path: process.env.VFX_SCREENSHOT.replace('.png', `-stage-${id}.png`), fullPage: true }); }
    if (!n) { const saved = page.waitForEvent('download', { timeout: 60_000 }); await page.locator('#take').click(); assert.equal((await saved).suggestedFilename(), `${id}.zip`); }
  }
  console.log(`Showcase: PASS (${all} clips, own pages, back, grades, search, phone width, stage, pack download)`);
}
