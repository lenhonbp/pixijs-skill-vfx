// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function showcaseSmoke({ page, browser, url, collection }) {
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
  // From 1360px the list, the stage column and the inspector are one screen tall: no empty band under the stage.
  const columns = await page.evaluate(() => {
    const bottom = s => Math.round(document.querySelector(s).getBoundingClientRect().bottom);
    return { library: bottom('#library'), aside: bottom('aside'), viewer: bottom('.viewer'), inspector: bottom('.inspector'), stage: bottom('.stage-wrap') };
  });
  for (const key of ['aside', 'viewer', 'inspector']) assert.ok(columns.library - columns[key] <= 2, `${key} reaches the bottom of the workspace at 1440×900: ${JSON.stringify(columns)}`);
  assert.ok(columns.viewer - columns.stage < 60, `the stage ground fills the centre column: ${JSON.stringify(columns)}`);
  const elementOrder = [['kim', 'Metal'], ['moc', 'Wood'], ['thuy', 'Water'], ['hoa', 'Fire'], ['tho', 'Earth'], ['phong', 'Wind'], ['loi', 'Thunder'], ['am', 'Shadow'], ['quang', 'Light']];
  const productionElements = new Set([
    ...JSON.parse(readFileSync(new URL('../src/instanced-catalog.json', import.meta.url), 'utf8')).packs,
    ...JSON.parse(readFileSync(new URL('../src/next-gen-catalog.json', import.meta.url), 'utf8')).packs,
    ...JSON.parse(readFileSync(new URL('../src/staged-catalog.json', import.meta.url), 'utf8')).packs,
  ].map(p => p.element));
  const expectedProductionGroups = elementOrder.filter(([code]) => productionElements.has(code)).map(([, label]) => label);
  assert.deepEqual(await page.locator('.group').evaluateAll(g => g.map(e => e.textContent.split(' · ')[0])), expectedProductionGroups, 'default view renders only production-standard skill groups');
  // The spec list is read from the playback manifest: shown for a baked pack, hidden for an instanced or staged preview.
  const specRows = () => page.locator('#product-spec').evaluate(dl => ({ hidden: dl.hidden, rows: [...dl.children].map(r => [r.children[0].textContent, r.children[1].textContent]) }));
  assert.equal((await specRows()).hidden, true, 'the default effect is an instanced pack: no spec list');
  await page.locator('#legacy-toggle').click();
  await page.waitForFunction(() => document.getElementById('legacy-toggle')?.getAttribute('aria-pressed') === 'true');
  assert.deepEqual(await page.locator('.group').evaluateAll(g => g.slice(0, 5).map(e => e.textContent.split(' · ')[0])), ['Metal', 'Wood', 'Water', 'Fire', 'Earth']);
  await page.locator('.skill').filter({ hasText: 'Golden Edge' }).click();
  const spec = await specRows(), index = JSON.parse(readFileSync(new URL('../public/packs/free/index.json', import.meta.url), 'utf8')).find(p => p.id === 'kim-golden-edge');
  assert.equal(spec.hidden, false);
  assert.deepEqual(spec.rows.map(r => r[0]), ['Frames', 'Layers', 'Baked directions', 'Desktop pack', 'Mobile pack']);
  assert.equal(spec.rows[0][1], String(index.frameCount), 'frames come from the manifest');
  assert.equal(spec.rows[1][1], String(Object.keys(index.desktopScales).length));
  assert.equal(spec.rows[2][1], String(1 + Object.keys(index.directions ?? {}).length));
  assert.match(spec.rows[3][1], /^\d+(\.\d+)? (MB|KB)$/);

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
  // Ground distances are squashed by 1/√3 on screen, so the screen offsets below are 200 ground units from the centre.
  for (const [dx, dy, name] of [[200, 0, 'right'], [0, 115, 'down'], [-141, 82, 'down-left'], [-200, 0, 'left'], [0, -115, 'up'], [141, -82, 'up-right'], [-141, -82, 'up-left'], [141, 82, 'down-right']]) {
    await page.mouse.click(arena.x + arena.width * (480 + dx) / 1000, arena.y + arena.height * (350 + dy) / 580);
    assert.equal(await pressed(), `Cast ${name}`, `a click on the floor aims ${name}`);
  }
  await page.evaluate(() => document.activeElement.blur());
  const hover = async () => { const now = await page.locator('#stage').boundingBox(); await page.mouse.move(now.x + now.width / 2, now.y + now.height / 2); }; // the page may have scrolled since the clicks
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

  // Cycling every aim of a heavy directional skill keeps one direction resident: texture memory stays at a flat ceiling.
  const aims = ['right', 'up-right', 'up', 'up-left', 'left', 'down-left', 'down', 'down-right'];
  for (const skill of ['loi-thunder-domain', 'phong-whirlwind']) {
    await page.evaluate(skill => window.__showcase.select(skill), skill);
    const firstBytes = new Map(); let ceiling = 0;
    for (let lap = 0; lap < 2; lap++) for (const name of aims) {
      await page.click(`#aim button[aria-label="Cast ${name}"]`);
      await page.waitForFunction(skill => { const v = window.__showcase.vfx; return v.directions(skill).length === 1 && v.stats().active >= 1; }, skill);
      const { direction, packs, textureBytes } = await page.evaluate(skill => ({ direction: window.__showcase.vfx.directions(skill)[0], ...window.__showcase.vfx.stats() }), skill);
      assert.equal(packs, 1, `${skill} ${name}: ${packs} packs resident`);
      if (!lap && !firstBytes.has(direction)) { firstBytes.set(direction, textureBytes); ceiling = Math.max(ceiling, textureBytes); }
      assert.equal(textureBytes, firstBytes.get(direction), `${skill} ${name}: texture memory drifted to ${textureBytes} B`);
      assert.ok(textureBytes <= ceiling, `${skill} ${name}: ${textureBytes} B over the ${ceiling} B ceiling`);
    }
    assert.equal(firstBytes.size, 5, `${skill} aims reached ${[...firstBytes.keys()]}`);
  }
  // A quick re-aim while the first direction is still loading ends on the newer aim, still playing.
  await page.evaluate(() => { document.querySelector('#aim button[aria-label="Cast up"]').click(); document.querySelector('#aim button[aria-label="Cast up-right"]').click(); });
  await page.waitForFunction(() => { const v = window.__showcase.vfx; return v.stats().active >= 1 && v.stats().packs === 1; });
  await page.waitForTimeout(800);
  assert.deepEqual(await page.evaluate(() => [window.__showcase.vfx.directions('phong-whirlwind'), window.__showcase.vfx.stats().active, window.__showcase.vfx.stats().packs]), [[-45], 1, 1]);
  await page.click('#aim button[aria-label="Cast right"]');
  console.log('Showcase direction residency: PASS (thunder-domain and whirlwind cycle all 8 aims twice with one resident direction and a flat texture ceiling)');

  await page.evaluate(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied.push(t); } } }); });
  await page.click('#copy-url'); await page.click('#copy');
  const copied = await page.evaluate(() => window.__copied), id = await page.evaluate(() => location.pathname.replace(/\/$/, '').split('/').pop());
  assert.equal(copied[0], `${url}/collection/packs/free/${id}.vfxb`, 'the asset URL is rooted at the app, not at the effect path');
  assert.equal((await page.request.get(copied[0])).status(), 200);
  assert.match(copied[1], new RegExp(`vfx\\.play\\('${id}'`));

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-kit')]);
  assert.equal(download.suggestedFilename(), `vfx-store-${id}.zip`);
  const zip = await (await import('node:fs/promises')).readFile(await download.path());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const names = zip.toString('latin1');
  for (const name of [`${id}/${id}.vfxb`, `${id}/${id}.m.vfxb`, `${id}/README.md`]) assert.ok(names.includes(name), name);
  const entry = collection.find(p => p.id === id);
  assert.ok(zip.length > (entry.desktopBytes ?? entry.bytes) + entry.mobileBytes);

  await page.evaluate(() => { document.getElementById('loop').checked = false; });
  // Shipped caster tracks that move the caster (Golden Edge V4 plants its feet and ships none; the stage animates its strikes).
  for (const id of ['phong-whirlwind', 'phong-tailwind']) {
    await page.evaluate(id => { const s = window.__showcase; s.select(id); void s.cast(); }, id);
    await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Playing'));
    const motion = await page.evaluate(async () => {
      const s = window.__showcase, h = s.current;
      let displacement = 0, lift = 0, shadowWidth = 90;
      for (let i = 0; i < 150; i++) {
        s.app.ticker.update(s.app.ticker.lastTime + 1000 / 60);
        const p = h.pose('caster');
        if (!p) continue;
        if (Math.abs(s.scene.caster.x - s.from.x - p.x) > 0.01 || Math.abs(s.scene.caster.y - s.from.y - p.y + p.lift) > 1.2) throw Error('Ticker did not apply caster pose');
        if (Math.abs(s.scene.casterShadow.y - s.from.y - p.y - 3) > 0.01) throw Error('Shadow left ground');
        displacement = Math.max(displacement, Math.abs(p.x));
        if (p.lift > lift) { lift = p.lift; shadowWidth = s.scene.casterShadow.width; }
      }
      h.stop(); await h.finished;
      if (Math.abs(s.scene.caster.x - s.from.x) > 0.01 || Math.abs(s.scene.caster.y - s.from.y) > 1.2) throw Error('Stop did not reset actor home');
      return { displacement, lift, shadowWidth, packs: s.vfx.stats().packs };
    });
    assert.equal(motion.packs, 1);
    assert.ok(motion.displacement > 200);
    if (id === 'phong-tailwind') { assert.ok(motion.lift > 5); assert.ok(motion.shadowWidth < 90); }
  }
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
    // The stick-figure caster: the ready stance holds the right hand forward, the thrust cocks it back and throws it past the
    // stance, the pose is the same at the same time however it was reached, and a turn-around bit mirrors it.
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
    // Facing: the runtime's pose.facing is already mirrored for casts to the left, so only a facing that differs from the side the cast
    // already faces turns the caster around (and never on the reset pose a finished playback reports, which has no elapsed time).
    scene.prepare({ move: 'thrust', windup: 0, release: 100 });
    const pose = facing => ({ x: 0, y: 0, lift: 0, visible: true, facing });
    const handAt = (p, age) => { scene.animate(0, p, null, age); return scene.rig.hand().x; };
    if (!(handAt(null, 400) > 5) || !(handAt(pose(1), 400) > 5)) throw Error('A right cast does not face right');
    if (!(handAt(pose(-1), 400) < -5)) throw Error('Turn-around bit did not face the caster away on a right cast');
    if (!(handAt(pose(-1), 0) > 5)) throw Error('A reset pose turned the caster around');
    const keep = { x: to.x, y: to.y };
    to.x = from.x - 360; to.y = from.y; // a cast straight to the left
    if (!(handAt(null, 400) < -5) || !(handAt(pose(-1), 400) < -5)) throw Error('A mirrored left cast turned the caster away from the target');
    if (!(handAt(pose(1), 400) > 5)) throw Error('Turn-around bit did not face the caster away on a left cast');
    to.x = keep.x; to.y = keep.y;
    scene.reset();
    // The pack's hand_r anchor: from the windup on, the right hand goes to it, in every one of the eight facings.
    for (const deg of [0, 45, 90, 135, 180, -135, -90, -45]) {
      // an anchor the figure can reach in that facing: a point 26 forward, 4 to the right and 62 up, as the camera sees it
      const a = deg * Math.PI / 180, ax = 26 * Math.cos(a) - 4 * Math.sin(a), ay = (26 * Math.sin(a) + 4 * Math.cos(a)) / Math.sqrt(3) - 62;
      scene.rig.setFacing(deg);
      scene.rig.update(from.x, from.y, 0, 250, 250, ax, ay);
      const hand = scene.rig.hand();
      if (Math.hypot(hand.x - ax, hand.y - ay) > 1.5) throw Error('Right hand missed the pack anchor facing ' + deg + ': ' + JSON.stringify([hand, ax, ay]));
      // the face follows the head: seen from the front or in profile, hidden from behind
      if (scene.rig.faceShown() !== (deg !== -135 && deg !== -90 && deg !== -45)) throw Error('Face visibility is wrong facing ' + deg);
    }
    scene.reset();
    if (scene.state.casterMs > 0) throw Error('Idle is not the ready stance');
    // The face has a mood per kind of skill: a glare then a shout, a steady channel, eyes up then a roar, a laugh with closed eyes, a smirk, a sneer;
    // each is a function of time alone, and every one returns to the calm face.
    const look = (timeline, ms) => { scene.prepare({ windup: 0, release: 400, ...timeline }); scene.animate(0, null, null, ms); return { ...scene.rig.expression }; };
    const fierce = look({ move: 'thrust', mood: 'fierce' }, 500), glare = look({ move: 'thrust', mood: 'fierce' }, 399);
    if (!(fierce.tilt > 0.6 && fierce.open > 0.6 && fierce.smile < 0 && fierce.eyes < 0.6)) throw Error('Fierce release is not a shout: ' + JSON.stringify(fierce));
    if (!(glare.tilt > 0.4 && glare.open < 0.05 && glare.eyes < 0.8)) throw Error('Fierce windup is not a glare: ' + JSON.stringify(glare));
    const wide = look({ move: 'slam', mood: 'roar' }, 399), roar = look({ move: 'slam', mood: 'roar' }, 500);
    if (!(wide.eyes > 1.1 && roar.eyes < 0.4 && roar.open > 0.9 && roar.tilt > 0.7)) throw Error('Roar does not go from wide eyes to a squeezed-shut shout: ' + JSON.stringify([wide, roar]));
    const joy = look({ move: 'open' }, 500); // the move's own mood when none is named
    if (!(joy.happy === 1 && joy.smile > 0.9 && joy.open > 0.3 && joy.tilt < 0)) throw Error('Buff release is not a laugh: ' + JSON.stringify(joy));
    const smirk = look({ move: 'point', mood: 'smirk' }, 500), sneer = look({ move: 'point', mood: 'sneer' }, 500), focus = look({ move: 'thrust', mood: 'focus' }, 500);
    if (!(smirk.smile > 0.6 && sneer.smile > 0.3 && sneer.smile < smirk.smile && sneer.eyes < smirk.eyes && focus.open < 0.4 && Math.abs(focus.smile) < 0.2)) throw Error('Smirk, sneer and focus are not told apart: ' + JSON.stringify([smirk, sneer, focus]));
    const calm = look({ move: 'thrust', mood: 'fierce' }, 400 + 90 + 180 + 430 + 20);
    if (!(Math.abs(calm.tilt) < 1e-6 && Math.abs(calm.smile - 0.12) < 1e-6 && calm.eyes === 1 && calm.open === 0 && calm.happy === 0)) throw Error('The face did not settle back to calm: ' + JSON.stringify(calm));
    const again = look({ move: 'thrust', mood: 'fierce' }, 500); look({ move: 'thrust', mood: 'fierce' }, 0); look({ move: 'thrust', mood: 'fierce' }, 450);
    if (JSON.stringify(look({ move: 'thrust', mood: 'fierce' }, 500)) !== JSON.stringify(again) || JSON.stringify(again) !== JSON.stringify(fierce)) throw Error('The face depends on how the time was reached');
    scene.reset();
  });
  await page.evaluate(() => {
    const s = window.__showcase; s.app.stop(); s.select('hoa-fireball'); document.getElementById('loop').checked = true; void s.cast();
  });
  await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Playing'));
  await page.evaluate(() => {
    const s = window.__showcase, manifest = s.vfx.getManifest('hoa-fireball'), h = s.current;
    const release = manifest.cues.find(c => c.type === 'sound' && c.id === 'release').t;
    if (s.scene.state.release !== release) throw Error('Release did not use selected pack cue');
    if (s.scene.state.mood !== 'fierce') throw Error('An attack skill does not get the fierce face: ' + s.scene.state.mood);
    let releases = 0;
    const listen = c => { if (c.handle === h && c.type === 'sound' && c.id === 'release') releases++; };
    s.vfx.on('cue', listen);
    for (let i = 0; i < 400; i++) {
      s.app.ticker.update(s.app.ticker.lastTime + 1000 / 60);
      if (s.scene.state.casterMs !== h.elapsedMs) throw Error('Playback clock, hitstop or loop desynchronized the caster');
    }
    if (releases < 2 || releases > 4) throw Error('Loop release did not fire once per cast');
    s.vfx.off('cue', listen); h.stop(); document.getElementById('loop').checked = false;
  });
  await page.evaluate(async () => { await window.__showcase.current.finished; });
  await page.evaluate(() => {
    const s = window.__showcase;
    if (s.scene.state.casterMs > 0) throw Error('Stop did not restore the ready stance');
    const original = s.vfx.getManifest.bind(s.vfx);
    s.vfx.getManifest = id => {
      const manifest = original(id);
      manifest.cues = manifest.cues.filter(c => c.type !== 'sound' || !['release', 'buff', 'debuff'].includes(c.id));
      return manifest;
    };
    s.restoreManifest = () => { s.vfx.getManifest = original; };
    void s.cast();
  });
  await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Playing'));
  await page.evaluate(async () => {
    const s = window.__showcase;
    if (s.scene.state.release !== 250 || s.scene.state.casterMs > 0) throw Error('Missing release fallback or replay reset failed');
    s.current.stop(); await s.current.finished; s.restoreManifest(); delete s.restoreManifest; s.app.start();
  });
  console.log('Showcase stick caster: PASS (ready stance, windup, release throw, settle, pose from time alone, turn-around and left casts, hand on the pack anchor in eight facings, face, feet anchor, release cue, playback clock/hitstop/loop/stop, dash/flight/shadows/flags/hit overlay)');

  const linkPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const requests = [], errors = [];
  linkPage.on('request', r => { if (r.url().endsWith('.vfxb')) requests.push(new URL(r.url()).pathname); });
  linkPage.on('pageerror', e => errors.push(e.message));
  try {
    await linkPage.goto(url + '/collection/#phong-tailwind/evolved');
    await linkPage.waitForFunction(() => window.__showcase);
    assert.deepEqual(requests, ['/collection/packs/free/phong-tailwind.m.vfxb']);
    assert.deepEqual([new URL(linkPage.url()).pathname, new URL(linkPage.url()).hash], ['/collection/phong-tailwind/', ''], 'a legacy #effect link is rewritten to the effect path');
    assert.equal(await linkPage.evaluate(() => history.length), 2); // about:blank + this page: the legacy hash is replaced, not pushed
    assert.match(await linkPage.locator('#snippet').textContent(), /'phong-tailwind'/);
    assert.equal(await linkPage.locator('#selected-vi').textContent(), collection.find(p => p.id === 'phong-tailwind').name.vi);
    assert.match(await linkPage.locator('#description').textContent(), /.+/);
    assert.equal(await linkPage.locator('[data-tier]').count(), 0);
    assert.equal(await linkPage.locator('.skill').count(), collection.length + ['instanced', 'next-gen', 'staged'].reduce((n, name) => n + JSON.parse(readFileSync(new URL(`../src/${name}-catalog.json`, import.meta.url), 'utf8')).packs.length, 0));
    await linkPage.locator('.skill').filter({ hasText: 'Golden Edge' }).click();
    await linkPage.waitForFunction(() => location.pathname === '/collection/kim-golden-edge/' && document.getElementById('status').textContent.startsWith('Playing'));
    assert.equal(await linkPage.evaluate(() => window.__showcase.vfx.stats().packs), 1);
    // The tab title and share metadata follow the selection, and the Vietnamese name is marked lang="vi".
    assert.deepEqual(await linkPage.evaluate(() => [document.title, document.querySelector('meta[property="og:title"]').content, document.querySelector('meta[name=description]').content.includes('Golden Edge'), document.getElementById('selected-vi').lang]),
      ['Golden Edge • VFX Store', 'Golden Edge • VFX Store', true, 'vi']);
    const downloads = await linkPage.evaluate(() => ['desktop', 'mobile'].map(tier => {
      const link = document.getElementById('download-' + tier);
      return { path: new URL(link.href).pathname, file: link.download, label: link.textContent };
    }));
    assert.deepEqual(downloads.map(d => [d.path, d.file]), [
      ['/collection/packs/free/kim-golden-edge.vfxb', 'kim-golden-edge.vfxb'],
      ['/collection/packs/free/kim-golden-edge.m.vfxb', 'kim-golden-edge.m.vfxb'],
    ]);
    assert.ok(downloads.every(d => /· [\d.]+ (KB|MB)$/.test(d.label)));
    for (const d of downloads) assert.equal((await linkPage.request.get(url + d.path)).status(), 200);
    await linkPage.goBack();
    await linkPage.waitForFunction(() => location.pathname === '/collection/phong-tailwind/' && document.getElementById('status').textContent.startsWith('Playing'));
    assert.equal(await linkPage.evaluate(() => window.__showcase.vfx.stats().packs), 1);
    assert.equal(await linkPage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.ok(requests.every(r => r.endsWith('.m.vfxb') && !r.includes('.evolved')));
    assert.deepEqual(errors, []);
  } finally { await linkPage.close(); }

  const fallback = await browser.newPage();
  try {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await fallback.route('**/hoa-fireball.vfxb', async route => { await gate; await route.fulfill({ status: 503, body: 'Unavailable' }); });
    const navigation = fallback.goto(url + '/collection/#hoa-fireball/evolved');
    await fallback.waitForFunction(() => document.getElementById('status')?.classList.contains('is-loading'));
    assert.match(await fallback.locator('#status').textContent(), /Loading · [\d.]+ (KB|MB)/);
    release(); await navigation; await fallback.waitForFunction(() => window.__showcase);
    assert.equal(await fallback.evaluate(() => window.__showcase.scene.rig.root.visible), true);
    assert.equal(new URL(fallback.url()).pathname, '/collection/hoa-fireball/');
    assert.match(await fallback.locator('#status').textContent(), /failed/);
    assert.equal(await fallback.locator('#status').evaluate(el => el.classList.contains('is-loading')), false);
    await fallback.unroute('**/hoa-fireball.vfxb');
    await fallback.locator('#replay').click();
    await fallback.waitForFunction(() => document.getElementById('status').textContent.startsWith('Playing'));
    assert.equal(await fallback.evaluate(() => window.__showcase.vfx.stats().packs), 1);
  } finally { await fallback.close(); }

  // Each effect has its own prerendered page: a crawler that does not run the script reads that effect's title, canonical and share tags,
  // and the page still loads the app from one directory down, selects the effect by its path and fetches its pack from the app root.
  const pathPage = await browser.newPage();
  const pathRequests = [], pathErrors = [];
  pathPage.on('request', r => { if (r.url().endsWith('.vfxb')) pathRequests.push(new URL(r.url()).pathname); });
  pathPage.on('pageerror', e => pathErrors.push(e.message));
  try {
    const raw = await pathPage.request.get(url + '/collection/thuy-frost-nova/'), html = await raw.text();
    assert.equal(raw.status(), 200);
    assert.match(html, /<title>Frost Nova • VFX Store<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/vfx\.lenhon\.dev\/thuy-frost-nova\/">/);
    assert.match(html, /<meta property="og:title" content="Frost Nova • VFX Store">/);
    assert.match(html, /<noscript><h1>Frost Nova \(/);
    assert.equal((html.match(/(?:href|src)="\.\.\/assets\//g) ?? []).length > 0 && !/(?:href|src)="\.\/assets\//.test(html), true, 'asset links are relative to the app root');
    const sitemap = await (await pathPage.request.get(url + '/collection/sitemap.xml')).text();
    for (const effect of collection) assert.ok(sitemap.includes(`<loc>https://vfx.lenhon.dev/${effect.id}/</loc>`), `${effect.id} is in the sitemap`);
    assert.match(await (await pathPage.request.get(url + '/collection/robots.txt')).text(), /Sitemap: https:\/\/vfx\.lenhon\.dev\/sitemap\.xml/);
    assert.equal((await pathPage.request.get(url + '/collection/no-such-effect/')).status(), 404);

    await pathPage.goto(url + '/collection/thuy-frost-nova/');
    await pathPage.waitForFunction(() => window.__showcase && /^Ready/.test(document.getElementById('status').textContent)); // no autoplay under automation
    assert.deepEqual(await pathPage.evaluate(() => [document.title, location.pathname, document.getElementById('selected-name').textContent, history.length]), ['Frost Nova • VFX Store', '/collection/thuy-frost-nova/', 'Frost Nova', 2], 'the effect path is not rewritten or pushed');
    assert.ok(pathRequests.length === 1 && pathRequests[0].startsWith('/collection/packs/free/thuy-frost-nova'), `the pack comes from the app root: ${pathRequests}`);
    assert.deepEqual(pathErrors, []);
    // Choosing another effect from the effect's own page moves to that effect's path, and the home link goes to the app root.
    await pathPage.locator('.skill').filter({ hasText: 'Golden Edge' }).click();
    await pathPage.waitForFunction(() => location.pathname === '/collection/kim-golden-edge/' && document.title === 'Golden Edge • VFX Store');
    assert.equal(await pathPage.locator('.brand').getAttribute('href'), '/collection/');
    await pathPage.goBack();
    await pathPage.waitForFunction(() => location.pathname === '/collection/thuy-frost-nova/' && document.title === 'Frost Nova • VFX Store');
    // The app root keeps the page's own title and description, whichever effect it shows.
    await pathPage.goto(url + '/collection/'); await pathPage.waitForFunction(() => window.__showcase);
    assert.equal(await pathPage.title(), 'VFX Store • Game-Ready PixiJS Skill Effects');
  } finally { await pathPage.close(); }
  console.log('Showcase links: PASS (selected-only mobile load, metadata/snippet/downloads/hash/history, legacy tier links, one resident pack, size indicator, load failure/retry, character sheet failure fallback)');
}
