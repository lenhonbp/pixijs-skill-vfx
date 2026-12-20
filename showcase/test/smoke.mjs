// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function showcaseSmoke({ page, browser, url }) {
  assert.equal(await page.title(), 'VFX Store • Game-Ready PixiJS Skill Effects');
  const meta = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('meta[property], meta[name]')].map(m => [m.getAttribute('property') ?? m.name, m.content])));
  for (const key of ['description', 'og:title', 'og:description', 'og:image', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) assert.ok(meta[key], key);
  assert.equal(meta['twitter:card'], 'summary_large_image');
  const assets = await page.evaluate(() => ['link[rel=icon]', 'link[rel=apple-touch-icon]'].map(s => document.querySelector(s).href));
  for (const asset of [...assets, new URL('og-preview.jpg', page.url()).href]) {
    const res = await page.request.get(asset);
    assert.equal(res.status(), 200, asset); assert.match(res.headers()['content-type'], /^image\//, asset);
  }
  // one public address for partners and support: contact@lenhon.dev, never a personal mailbox
  assert.equal(/@gmail\.com/i.test(await page.content()), false);
  assert.ok(await page.locator('footer a[href="mailto:contact@lenhon.dev"]').count());
  assert.ok(await page.locator('footer a[href$="/issues"]').count());
  const footerText = await page.locator('footer').innerText();
  assert.ok(footerText.includes('© 2026 Le Nhon Studio') && !footerText.includes('lenhonbp'), `the footer credits Le Nhon Studio: ${footerText}`);

  await page.setViewportSize({ width: 1440, height: 900 });
  const split = await page.evaluate(async () => {
    scrollTo({ top: document.getElementById('library').getBoundingClientRect().top + scrollY, behavior: 'instant' });
    await new Promise(requestAnimationFrame);
    const list = document.querySelector('aside').getBoundingClientRect(), actions = document.querySelector('.actions').getBoundingClientRect();
    scrollTo({ top: 0, behavior: 'instant' });
    return { listTop: list.top, listBottom: list.bottom, actionsTop: actions.top, actionsBottom: actions.bottom, vh: innerHeight };
  });
  assert.ok(split.listTop >= -1 && split.listBottom <= split.vh + 1 && split.actionsTop >= 0 && split.actionsBottom <= split.vh + 1, `skill list and preview actions fit a 1440×900 screen: ${JSON.stringify(split)}`);
  const columns = await page.evaluate(() => {
    const bottom = s => Math.round(document.querySelector(s).getBoundingClientRect().bottom);
    return { library: bottom('#library'), aside: bottom('aside'), viewer: bottom('.viewer'), inspector: bottom('.inspector'), stage: bottom('.stage-wrap') };
  });
  for (const key of ['aside', 'viewer', 'inspector']) assert.ok(columns.library - columns[key] <= 2, `${key} reaches the bottom of the workspace at 1440×900: ${JSON.stringify(columns)}`);
  assert.ok(columns.viewer - columns.stage < 60, `the stage ground fills the centre column: ${JSON.stringify(columns)}`);

  const elementOrder = [['kim', 'Metal'], ['moc', 'Wood'], ['thuy', 'Water'], ['hoa', 'Fire'], ['tho', 'Earth'], ['phong', 'Wind'], ['loi', 'Thunder'], ['am', 'Shadow'], ['quang', 'Light']];
  const productionPacks = [
    ...JSON.parse(readFileSync(new URL('../src/instanced-catalog.json', import.meta.url), 'utf8')).packs,
    ...JSON.parse(readFileSync(new URL('../src/next-gen-catalog.json', import.meta.url), 'utf8')).packs,
    ...JSON.parse(readFileSync(new URL('../src/staged-catalog.json', import.meta.url), 'utf8')).packs,
  ];
  const productionElements = new Set(productionPacks.map(p => p.element));
  const expectedProductionGroups = elementOrder.filter(([code]) => productionElements.has(code)).map(([, label]) => label);
  assert.deepEqual(await page.locator('.group').evaluateAll(g => g.map(e => e.textContent.split(' · ')[0])), expectedProductionGroups, 'renders only active production skill groups');
  assert.equal(await page.locator('#legacy-toggle').count(), 0, 'legacy archive toggle is removed');
  assert.equal(await page.locator('#download-kit').count(), 0, 'download kit (.zip) button is removed');
  assert.equal(await page.locator('a[href$=".zip"], a[download$=".zip"]').count(), 0, 'no .zip download links exist');
  assert.doesNotMatch(await page.locator('body').innerText(), /Legacy archive|Download kit|\.zip/i, 'rendered showcase omits legacy archive and download kit (.zip) labels');

  for (const mode of ['checker', 'light', 'dark', 'stage']) {
    await page.click(`.stage-toolbar [data-bg=${mode}]`);
    assert.equal(await page.locator('#stage').getAttribute('data-bg'), mode);
    assert.equal(await page.evaluate(() => window.__showcase.scene.backdrop.visible), mode === 'stage');
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('lenhon-vfx-bg')), 'stage');

  // Eight-way aiming: the toolbar, a click on the floor and the keyboard each pick one of the eight ground directions.
  const pressed = () => page.locator('#aim button[aria-pressed=true]').getAttribute('aria-label');
  assert.equal(await page.locator('#aim button').count(), 8);
  await page.click('#aim button[aria-label="Cast up-left"]');
  assert.equal(await pressed(), 'Cast up-left');
  const arena = await page.locator('#stage').boundingBox();
  for (const [dx, dy, name] of [[200, 0, 'right'], [0, 115, 'down'], [-141, 82, 'down-left'], [-200, 0, 'left'], [0, -115, 'up'], [141, -82, 'up-right'], [-141, -82, 'up-left'], [141, 82, 'down-right']]) {
    await page.mouse.click(arena.x + arena.width * (480 + dx) / 1000, arena.y + arena.height * (350 + dy) / 580);
    assert.equal(await pressed(), `Cast ${name}`, `a click on the floor aims ${name}`);
  }
  await page.evaluate(() => document.activeElement.blur());
  const hover = async () => { const now = await page.locator('#stage').boundingBox(); await page.mouse.move(now.x + now.width / 2, now.y + now.height / 2); };
  await hover();
  await page.keyboard.down('ArrowUp'); await page.keyboard.down('ArrowRight');
  assert.equal(await pressed(), 'Cast up-right', 'two held arrows make a diagonal');
  await page.keyboard.up('ArrowUp'); await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Numpad1');
  assert.equal(await pressed(), 'Cast down-left', 'the numpad aims too');
  await page.mouse.move(5, 5); await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('ArrowLeft');
  assert.equal(await pressed(), 'Cast down-left', 'arrow keys do nothing away from the stage, so the page still scrolls');
  await hover();
  await page.keyboard.press('Numpad6');
  assert.equal(await pressed(), 'Cast right');
  await page.mouse.move(5, 5);

  await page.evaluate(() => {
    const { scene, from, to } = window.__showcase;
    scene.reset();
    const p = { x: 35, y: 7, lift: 30, visible: false, facing: -1 };
    scene.cue({ type: 'hit' }, 0xff9966); scene.animate(50, p, p); scene.animate(50, p, p);
    if (scene.caster.alpha !== 0 || scene.dummy.alpha !== 0 || scene.dummy.scale.x >= 0) throw Error('Visibility/facing ignored');
    if (Math.abs(scene.caster.x - (from.x + 35)) > 0.01 || Math.abs(scene.caster.y - (from.y + 7 - 30)) > 0.01) throw Error('Caster ignored its pose');
    if (Math.abs(scene.dummy.y - (to.y + 7 - 30)) > 0.01 || scene.dummy.scale.y >= 1 || scene.floorFlash.alpha <= 0) throw Error('Target pose lost hit reaction');
    scene.reset();
    if (scene.caster.alpha !== 1 || scene.dummy.alpha !== 1 || scene.dummy.x !== to.x || scene.caster.x !== from.x) throw Error('Empty pose did not restore home');
    const idle = scene.rig.hand().x;
    if (!(idle > 5)) throw Error('Ready stance is not facing the target');
    const at = age => { scene.animate(0, null, null, age); return scene.rig.hand().x; };
    for (const timing of [{ windup: 0, release: 433 }, { windup: 0, release: 100 }, { windup: 0, release: 0 }]) {
      scene.prepare({ move: 'thrust', ...timing });
      const wound = at(Math.max(0, timing.release - 1)), thrown = at(timing.release + 100), settled = at(timing.release + 90 + 430 + 50);
      if (!(wound < idle - 5)) throw Error('Windup did not cock the arm back');
      if (!(thrown > idle + 15)) throw Error('Release did not throw the arm forward');
      if (Math.abs(settled - idle) > 0.01) throw Error('Caster did not settle back to the ready stance');
      const again = at(timing.release + 100); at(0); at(timing.release + 40);
      if (at(timing.release + 100) !== again || again !== thrown) throw Error('Pose depends on how the time was reached');
      if (scene.caster.x !== from.x || scene.caster.y !== from.y) throw Error('Cast moved the feet off the anchor');
    }
    scene.prepare({ move: 'thrust', windup: 0, release: 100 });
    const pose = facing => ({ x: 0, y: 0, lift: 0, visible: true, facing });
    const handAt = (p, age) => { scene.animate(0, p, null, age); return scene.rig.hand().x; };
    if (!(handAt(null, 400) > 5) || !(handAt(pose(1), 400) > 5)) throw Error('A right cast does not face right');
    if (!(handAt(pose(-1), 400) < -5)) throw Error('Turn-around bit did not face the caster away on a right cast');
    if (!(handAt(pose(-1), 0) > 5)) throw Error('A reset pose turned the caster around');
    const keep = { x: to.x, y: to.y };
    to.x = from.x - 360; to.y = from.y;
    if (!(handAt(null, 400) < -5) || !(handAt(pose(-1), 400) < -5)) throw Error('A mirrored left cast turned the caster away from the target');
    if (!(handAt(pose(1), 400) > 5)) throw Error('Turn-around bit did not face the caster away on a left cast');
    to.x = keep.x; to.y = keep.y;
    scene.reset();
    for (const deg of [0, 45, 90, 135, 180, -135, -90, -45]) {
      const a = deg * Math.PI / 180, ax = 26 * Math.cos(a) - 4 * Math.sin(a), ay = (26 * Math.sin(a) + 4 * Math.cos(a)) / Math.sqrt(3) - 62;
      scene.rig.setFacing(deg);
      scene.rig.update(from.x, from.y, 0, 250, 250, ax, ay);
      const hand = scene.rig.hand();
      if (Math.hypot(hand.x - ax, hand.y - ay) > 1.5) throw Error('Right hand missed the pack anchor facing ' + deg + ': ' + JSON.stringify([hand, ax, ay]));
      if (scene.rig.faceShown() !== (deg !== -135 && deg !== -90 && deg !== -45)) throw Error('Face visibility is wrong facing ' + deg);
    }
    scene.reset();
    if (scene.state.casterMs > 0) throw Error('Idle is not the ready stance');
    const look = (timeline, ms) => { scene.prepare({ windup: 0, release: 400, ...timeline }); scene.animate(0, null, null, ms); return { ...scene.rig.expression }; };
    const fierce = look({ move: 'thrust', mood: 'fierce' }, 500), glare = look({ move: 'thrust', mood: 'fierce' }, 399);
    if (!(fierce.tilt > 0.6 && fierce.open > 0.6 && fierce.smile < 0 && fierce.eyes < 0.6)) throw Error('Fierce release is not a shout: ' + JSON.stringify(fierce));
    if (!(glare.tilt > 0.4 && glare.open < 0.05 && glare.eyes < 0.8)) throw Error('Fierce windup is not a glare: ' + JSON.stringify(glare));
    const wide = look({ move: 'slam', mood: 'roar' }, 399), roar = look({ move: 'slam', mood: 'roar' }, 500);
    if (!(wide.eyes > 1.1 && roar.eyes < 0.4 && roar.open > 0.9 && roar.tilt > 0.7)) throw Error('Roar does not go from wide eyes to a squeezed-shut shout: ' + JSON.stringify([wide, roar]));
    const joy = look({ move: 'open' }, 500);
    if (!(joy.happy === 1 && joy.smile > 0.9 && joy.open > 0.3 && joy.tilt < 0)) throw Error('Buff release is not a laugh: ' + JSON.stringify(joy));
    const smirk = look({ move: 'point', mood: 'smirk' }, 500), sneer = look({ move: 'point', mood: 'sneer' }, 500), focus = look({ move: 'thrust', mood: 'focus' }, 500);
    if (!(smirk.smile > 0.6 && sneer.smile > 0.3 && sneer.smile < smirk.smile && sneer.eyes < smirk.eyes && focus.open < 0.4 && Math.abs(focus.smile) < 0.2)) throw Error('Smirk, sneer and focus are not told apart: ' + JSON.stringify([smirk, sneer, focus]));
    const calm = look({ move: 'thrust', mood: 'fierce' }, 400 + 90 + 180 + 430 + 20);
    if (!(Math.abs(calm.tilt) < 1e-6 && Math.abs(calm.smile - 0.12) < 1e-6 && calm.eyes === 1 && calm.open === 0 && calm.happy === 0)) throw Error('The face did not settle back to calm: ' + JSON.stringify(calm));
    const again = look({ move: 'thrust', mood: 'fierce' }, 500); look({ move: 'thrust', mood: 'fierce' }, 0); look({ move: 'thrust', mood: 'fierce' }, 450);
    if (JSON.stringify(look({ move: 'thrust', mood: 'fierce' }, 500)) !== JSON.stringify(again) || JSON.stringify(again) !== JSON.stringify(fierce)) throw Error('The face depends on how the time was reached');
    scene.reset();
  });
  console.log('Showcase stick caster: PASS (ready stance, windup, release throw, settle, pose from time alone, turn-around and left casts, hand on the pack anchor in eight facings, face, feet anchor)');

  const linkPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [];
  linkPage.on('pageerror', e => errors.push(e.message));
  try {
    await linkPage.goto(url + '/collection/#van-kiem-tram-ma');
    await linkPage.waitForFunction(() => window.__showcase);
    assert.deepEqual([new URL(linkPage.url()).pathname, new URL(linkPage.url()).hash], ['/collection/van-kiem-tram-ma/', ''], 'a #effect link is rewritten to the effect path');
    assert.equal(await linkPage.evaluate(() => history.length), 2);
    assert.equal(await linkPage.locator('#selected-vi').textContent(), 'Vạn Kiếm Trảm Ma');
    assert.match(await linkPage.locator('#description').textContent(), /.+/);
    assert.equal(await linkPage.locator('[data-tier]').count(), 0);
    assert.equal(await linkPage.locator('.skill').count(), productionPacks.length);
    await linkPage.locator('.skill[data-product-id="han-bang-kiem-tran"]').click();
    await linkPage.waitForFunction(() => location.pathname === '/collection/han-bang-kiem-tran/' && document.getElementById('status').textContent.startsWith('Playing'));
    assert.equal(await linkPage.evaluate(() => document.getElementById('selected-vi').lang), 'vi');
    await linkPage.goBack();
    await linkPage.waitForFunction(() => location.pathname === '/collection/van-kiem-tram-ma/' && document.getElementById('status').textContent.startsWith('Playing'));
    assert.equal(await linkPage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
  } finally { await linkPage.close(); }

  // Each active effect has its own prerendered page, and retired legacy routes return 404.
  const pathPage = await browser.newPage();
  const pathErrors = [];
  pathPage.on('pageerror', e => pathErrors.push(e.message));
  try {
    const homeHtml = await (await pathPage.request.get(url + '/collection/')).text();
    assert.doesNotMatch(homeHtml, /Legacy archive|Download kit|download-kit|legacy-toggle|\.zip/i, 'built root HTML omits legacy archive and download kit (.zip)');
    const raw = await pathPage.request.get(url + '/collection/van-kiem-tram-ma/'), html = await raw.text();
    assert.equal(raw.status(), 200);
    assert.doesNotMatch(html, /Legacy archive|Download kit|download-kit|legacy-toggle|\.zip/i, 'prerendered effect HTML omits legacy archive and download kit (.zip)');
    assert.match(html, /<title>.*Myriad Swords.* • VFX Store<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/vfx\.lenhon\.dev\/van-kiem-tram-ma\/">/);
    assert.match(html, /<meta property="og:title" content=".*Myriad Swords.* • VFX Store">/);
    assert.equal((html.match(/(?:href|src)="\.\.\/assets\//g) ?? []).length > 0 && !/(?:href|src)="\.\/assets\//.test(html), true, 'asset links are relative to the app root');
    const sitemap = await (await pathPage.request.get(url + '/collection/sitemap.xml')).text();
    for (const effect of productionPacks) assert.ok(sitemap.includes(`<loc>https://vfx.lenhon.dev/${effect.id}/</loc>`), `${effect.id} is in the sitemap`);
    assert.ok(!sitemap.includes('/hoa-fireball/'), 'retired legacy effects are absent from sitemap');
    assert.match(await (await pathPage.request.get(url + '/collection/robots.txt')).text(), /Sitemap: https:\/\/vfx\.lenhon\.dev\/sitemap\.xml/);
    assert.equal((await pathPage.request.get(url + '/collection/no-such-effect/')).status(), 404);
    assert.equal((await pathPage.request.get(url + '/collection/hoa-fireball/')).status(), 404, 'retired legacy route returns 404');
    assert.equal((await pathPage.request.get(url + '/collection/thuy-frost-nova/')).status(), 404, 'retired legacy route returns 404');

    await pathPage.goto(url + '/collection/van-kiem-tram-ma/');
    await pathPage.waitForFunction(() => window.__showcase && /^(Ready|Playing)/.test(document.getElementById('status').textContent));
    assert.deepEqual(await pathPage.evaluate(() => [location.pathname, document.getElementById('selected-name').textContent, history.length]), ['/collection/van-kiem-tram-ma/', 'Myriad Swords', 2], 'the effect path is not rewritten or pushed');
    assert.deepEqual(pathErrors, []);
    await pathPage.locator('.skill[data-product-id="han-bang-kiem-tran"]').click();
    await pathPage.waitForFunction(() => location.pathname === '/collection/han-bang-kiem-tran/');
    assert.equal(await pathPage.locator('.brand').getAttribute('href'), '/collection/');
    await pathPage.goBack();
    await pathPage.waitForFunction(() => location.pathname === '/collection/van-kiem-tram-ma/');
    await pathPage.goto(url + '/collection/'); await pathPage.waitForFunction(() => window.__showcase);
    assert.equal(await pathPage.title(), 'VFX Store • Game-Ready PixiJS Skill Effects');
  } finally { await pathPage.close(); }
  console.log('Showcase links: PASS (10 active prerendered pages, retired legacy routes 404, sitemap/robots, hash routing, history, no legacy toggle)');
}
