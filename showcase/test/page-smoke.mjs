// Copyright (c) 2026 Le Nhon Studio — MIT
// The built page in a browser, called by runtime/test/smoke.mjs. The test browser has no H.264, so films are checked by site.test.mjs instead.
import assert from 'node:assert/strict';

/** @param {{ page: import('playwright').Page, url: string }} on */
export async function siteSmoke({ page, url }) {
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
  await page.setViewportSize(view); console.log(`Showcase: PASS (${all} clips, own pages, back, grades, search, phone width)`);
}
