// Copyright (c) 2026 Le Nhon Studio — MIT
// The built page in a browser, called by runtime/test/smoke.mjs. The test browser may have no H.264, so whether a film runs is not asked here; films are
// checked by site.test.mjs. The download takes a pack from the public release, so it needs the network: it shows that the page's own security policy, the
// host and the packs fit together.
import assert from 'node:assert/strict';

/** @param {{ page: import('playwright').Page, url: string, errors?: string[] }} on */
export async function siteSmoke({ page, url, errors = [] }) {
  const tile = page.locator('.tiles a'), shown = () => page.locator('.tiles li:not([hidden])').count(), film = page.locator('#film'), name = page.locator('#now');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no film starts by itself
  await page.goto(`${url}/`); const all = await tile.count(); assert.ok(all > 0); assert.equal(await shown(), all); assert.equal(await film.getAttribute('src'), null);
  const first = await tile.nth(0).getAttribute('data-id'), last = await tile.nth(all - 1).getAttribute('data-id'), home = await name.innerText();
  await tile.nth(all - 1).click(); assert.equal(new URL(page.url()).pathname, `/${last}/`); assert.equal(await name.innerText(), await tile.nth(all - 1).innerText()); assert.equal(await tile.nth(all - 1).getAttribute('aria-current'), 'true');
  await page.goBack(); assert.equal(await name.innerText(), home); assert.equal(await tile.nth(0).getAttribute('aria-current'), 'true');
  const combos = await page.evaluate(() => JSON.parse(document.getElementById('clips').textContent).clips.filter(c => c.grade === 'combo').length);
  await page.getByRole('button', { name: 'Combo', exact: true }).click(); assert.equal(await shown(), combos); await page.getByRole('button', { name: 'All', exact: true }).click(); assert.equal(await shown(), all);
  const sound = page.locator('#sound'); assert.equal(await sound.innerText(), 'Sound off'); await sound.click(); assert.equal(await sound.getAttribute('aria-pressed'), 'true'); assert.equal(await film.evaluate(f => f.muted), false);
  if (process.env.VFX_SCREENSHOT) await page.screenshot({ path: process.env.VFX_SCREENSHOT });
  const saved = page.waitForEvent('download', { timeout: 60_000 }); await page.locator('#take').click(); assert.equal((await saved).suggestedFilename(), `${first}.zip`, errors.join(' | '));
  await page.goto(`${url}/licence/`); assert.ok(await page.getByRole('heading', { name: 'You may', exact: true }).isVisible());
  const view = page.viewportSize(); await page.setViewportSize({ width: 375, height: 667 });
  for (const path of ['/', `/${last}/`, '/licence/']) { await page.goto(`${url}${path}`); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${path} must fit a phone`); }
  if (process.env.VFX_MOBILE_SCREENSHOT) { await page.goto(`${url}/`); await page.screenshot({ path: process.env.VFX_MOBILE_SCREENSHOT, fullPage: true }); }
  await page.setViewportSize(view); await page.emulateMedia({ reducedMotion: null });
  console.log(`Showcase: PASS (${all} effects, own pages, back, grades, sound, download, licence, phone width)`);
}
