// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// Run on the production build: npm run build:showcase && npm run check:preview
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices, webkit } from 'playwright';

const dist = fileURLToPath(new URL('../dist/', import.meta.url)).replace(/\/$/, '');
const files = await readdir(dist, { recursive: true });
assert.deepEqual(files.filter(p => p.endsWith('.html')), ['index.html']);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = resolve(dist, pathname === '/' ? 'index.html' : '.' + pathname);
  try {
    if (!file.startsWith(dist + sep)) throw Error('outside build');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const catalog = JSON.parse(await readFile(new URL('../src/instanced-catalog.json', import.meta.url)));
const sword = catalog.packs.find(p => p.id === 'cu-kiem');
const release = sword.base + '/' + sword.release + '/';
const localPacks = process.env.PREVIEW_PACK_DIR;
let browser;
try {
  const useWebKit = process.env.PREVIEW_WEBKIT === '1';
  browser = useWebKit ? await webkit.launch() : await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  for (const viewport of [{ width: 1280, height: 820 }, { width: 375, height: 750 }]) {
    const phone = viewport.width < 720;
    const page = await browser.newPage({ ...(useWebKit && phone ? devices['iPhone 13 Mini'] : {}), viewport, isMobile: phone, hasTouch: phone });
    await page.addInitScript(() => {
      const prototype = AudioContext.prototype, resume = prototype.resume;
      prototype.resume = function () { window.testAudio = this; return resume.call(this); };
    });
    if (localPacks) await page.route(release + '*.vfxb', async route => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      return route.fulfill({ path: resolve(localPacks, file), headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/#van-kiem-tram-ma');
    await page.waitForFunction(() => window.__showcase?.preview().frame > 0);
    if (phone) {
      const canvas = await page.locator('#stage canvas').boundingBox();
      assert.ok(canvas.y >= 0 && canvas.y + canvas.height <= viewport.height, 'deep link lands at the visible arena');
      assert.ok(Math.abs(canvas.width / canvas.height - 4 / 3) < 0.015, 'phone Trảm Ma is genuinely framed in 4:3');
    }
    await page.evaluate(() => { window.testCanvas = window.__showcase.app.canvas; window.testTickers = window.__showcase.app.ticker.count; });
    const selector = page.locator('#skill-selector');
    const labels = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'];
    for (let i = 0; i < 8; i++) {
      if (i) await selector.selectOption('van-kiem-tram-ma');
      if (phone) await page.evaluate(() => scrollTo(0, document.querySelector('.library').getBoundingClientRect().top + scrollY - 65));
      const direction = page.getByRole('button', { name: 'Cast ' + labels[i], exact: true });
      try { await direction.click({ timeout: 15000 }); }
      catch (error) { throw Error(JSON.stringify(await direction.boundingBox()) + ' · ' + await page.evaluate(() => [scrollX, scrollY, innerWidth, innerHeight]), { cause: error }); }
      await page.waitForFunction(deg => {
        const p = window.__showcase.preview();
        return p.id === 'van-kiem-tram-ma' && p.heading === deg && p.frame > 0 && document.querySelector('#status').textContent.startsWith('Playing');
      }, i * 45);
      // Advance the one real stage ticker and WebGL renderer at exact cast times.
      const sample = ms => page.evaluate(ms => {
        const s = window.__showcase, origin = s.preview().originMs, ticker = s.app.ticker;
        ticker.stop();
        const original = performance.now;
        try {
          performance.now = () => origin + ms;
          ticker.update(ticker.lastTime + 1000 / 60);
          s.app.render();
          const rear = s.world.getChildByLabel('tram-ma-coil-rear', true);
          const front = s.world.getChildByLabel('tram-ma-coil-front', true);
          const dust = s.world.getChildByLabel('tram-ma-ground', true).getChildByLabel('tram-ma-dust', true);
          const c = s.app.stage;
          const frame = [c.pivot.x, c.pivot.y, c.scale.x, c.scale.y];
          return { ...s.preview(), framePose: frame, rear: rear.alpha, front: front.alpha, dust: dust.alpha,
            locked: rear.x === front.x && rear.y === front.y,
            coil: [rear.texture.frame.x, rear.texture.frame.y] };
        } finally { performance.now = original; }
      }, ms);
      const wind = await sample(780);
      {
        await sample(900);
        const airborne = () => page.evaluate(() => {
          const { scene, from } = window.__showcase;
          return { lift: from.y - scene.caster.y, hand: scene.rig.hand(), shadowY: scene.casterShadow.y - from.y };
        });
        const spread = await airborne();
        assert.ok(spread.lift > 32 && spread.shadowY === 3, JSON.stringify(spread));
        const charge = await page.evaluate(() => {
          const { world, scene } = window.__showcase;
          const root = world.getChildByLabel('tram-ma-qi-transfer', true);
          return { order: [world.getChildIndex(root.parent), world.getChildIndex(scene.caster)],
            motes: root.children.filter(s => s.alpha > 0).length,
            column: !!world.getChildByLabel('tram-ma-charge-column', true) };
        });
        assert.ok(charge.order[0] < charge.order[1] && charge.motes > 0 && !charge.column, JSON.stringify(charge));
        await sample(1220);
        const orbit = await page.evaluate(() => {
          const { world, scene, app } = window.__showcase;
          const rear = world.getChildByLabel('tram-ma-summon-rear', true);
          const front = world.getChildByLabel('tram-ma-summon-front-0', true).parent;
          const order = [world.getChildIndex(rear.parent), world.getChildIndex(scene.caster),
            world.getChildIndex(front.parent.parent)];
          let duplicate = 0, back = 0, fore = 0, clipped = 0;
          for (let j = 0; j < 16; j++) {
            const a = rear.children[j], b = world.getChildByLabel('tram-ma-summon-front-' + j, true);
            if (a.alpha > 0) back++;
            if (b.alpha > 0) fore++;
            if (a.alpha > 0 && b.alpha > 0) duplicate++;
            const bounds = (a.alpha > 0 ? a : b).getBounds();
            if (bounds.minX < -1 || bounds.minY < -1 || bounds.maxX > app.screen.width + 1 || bounds.maxY > app.screen.height + 1) clipped++;
          }
          return { order, duplicate, back, fore, clipped };
        });
        assert.ok(orbit.order[0] < orbit.order[1] && orbit.order[1] < orbit.order[2], 'orbit brackets the caster');
        assert.ok(orbit.back > 0 && orbit.fore > 0 && orbit.back + orbit.fore === 16, JSON.stringify(orbit));
        assert.equal(orbit.duplicate, 0, 'no double stamped blade');
        assert.equal(orbit.clipped, 0, 'all 16 blades fit while charging');
        await sample(1740);
        const guide = await airborne();
        assert.ok(guide.lift > 36 && (i !== 1 || guide.hand.x > spread.hand.x + 16), 'the live caster moves both arms forward before fusion');
      }
      const rise = await sample(2420);
      assert.ok(wind.framePose[2] > rise.framePose[2], 'windup is tighter than the apex');
      assert.equal(wind.framePose[2], wind.framePose[3], 'no vertical stretching');
      const descent = await sample(3090);
      const afterPose = await sample(3170);
      assert.ok(descent.rear > 0 && descent.front > 0 && descent.locked && descent.dust === 0, JSON.stringify(descent));
      assert.notDeepEqual(afterPose.coil, descent.coil, 'coil animates during descent');
      {
        const effects = () => page.evaluate(() => {
          const { world, app, scene } = window.__showcase;
          const mist = [0, 1, 2].map(i => world.getChildByLabel('tram-ma-apex-mist-' + i, true));
          const arcs = Array.from({ length: 6 }, (_, i) => world.getChildByLabel('tram-ma-storm-arc-' + i, true));
          const core = world.getChildByLabel('tram-ma-contact-core', true);
          const main = scene.dummy.filters?.some(f => f.enabled) ?? false;
          const sides = [0, 1].map(i => world.getChildByLabel('tram-ma-side-body-' + i, true).filters?.some(f => f.enabled) ?? false);
          const receiver = world.getChildByLabel('tram-ma-main-receiver', true);
          const pose = receiver.getLocalBounds();
          return { veil: world.getChildByLabel('tram-ma-storm-veil', true).alpha, mist: mist.map(s => s.alpha), cloudY: mist.map(s => s.y), arcs: arcs.map(s => s.alpha), core: core.alpha, main, sides, pose: [pose.minY, pose.maxY],
            clipped: mist.filter(s => s.alpha > .01).some(s => {
              const b = s.getBounds(); return b.minX < -1 || b.minY < -1 || b.maxX > app.screen.width + 1 || b.maxY > app.screen.height + 1;
            }) };
        });
        // Replay before sampling earlier beats; the climax player only advances.
        await page.locator('#replay').click();
        await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Playing'));
        await sample(2120);
        const haze = await effects();
        assert.ok(haze.veil > .04 && haze.mist.every(a => a === 0), 'diffuse haze arrives before the cloud core');
        const early = await sample(2430);
        assert.ok((await effects()).arcs.slice(0, 2).every(a => a > .48) && early.front === 0 && early.rear === 0,
          'both storm lips feed a local arc before the coil can attach');
        await sample(2760);
        const forming = await effects();
        assert.ok(forming.mist[0] > .5 && forming.mist[0] > forming.mist[2] * 1.3, JSON.stringify(forming));
        assert.equal(forming.clipped, false);
        await sample(3330);
        const beforeLip = await effects();
        assert.deepEqual(beforeLip.cloudY, forming.cloudY, 'the rim is still closed during the almost static wind-up');
        await sample(3565);
        const torn = await effects();
        assert.ok(torn.mist.some(a => a > .2), 'the cloud opens and remains visible during descent');
        assert.equal(torn.cloudY[0], forming.cloudY[0], 'the anchored bank does not follow the sword');
        assert.ok(torn.cloudY[1] > forming.cloudY[1] + 24, 'visible blade motion opens the lower rim');
        await sample(3750);
        const tail = await effects();
        assert.ok(tail.mist[0] === 0 && tail.veil > 0, 'the core dissolves before the residual haze');
        await sample(3920);
        const clear = await effects();
        assert.ok(clear.mist.every(a => a === 0) && clear.veil === 0, 'cloud clears before the impact');
        await sample(3932);
        const pre = await effects();
        assert.ok(!pre.main && pre.core === 0 && pre.sides.every(a => !a), JSON.stringify(pre));
        for (const ms of [3934, 3967, 4000]) {
          const frame = await sample(ms);
          const contact = await effects();
          assert.ok(frame.frozen && contact.main && contact.core > 0 && contact.sides.every(a => !a), JSON.stringify(contact));
          assert.ok(contact.pose[0] > pre.pose[0] + (i === 7 ? 5 : 10), 'receiver visibly bends at first contact');
        }
        const hold = await sample(4022);
        const settled = await effects();
        assert.ok(hold.frozen && !settled.main && settled.core === 0, JSON.stringify(settled));
        await sample(4058);
        assert.deepEqual((await effects()).pose, settled.pose, 'pose is locked until release');
        await sample(4690);
        assert.ok((await effects()).pose[0] < settled.pose[0] - 10, 'receiver rises after the backstep');
        // The following shared checks start at pre-contact, so reset history.
        await page.locator('#replay').click();
        await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Playing'));
      }
      const beforeContact = await sample(3900);
      assert.equal(await page.evaluate(() => window.__showcase.scene.state.casterLift), 0, 'caster lands before contact');
      const pose = await sample(3990);
      const laterFreeze = await sample(4050);
      assert.deepEqual(pose.framePose, laterFreeze.framePose, 'pan and zoom are locked during hit-stop');
      assert.deepEqual(pose.framePose, beforeContact.framePose, 'camera settles before the sword reaches the ground');
      assert.ok(pose.framePose[2] > rise.framePose[2], 'impact reframes tighter than the apex');
      assert.ok(pose.frozen && pose.frame >= 119 && pose.frame <= 122, JSON.stringify(pose));
      assert.equal(await page.locator('#preview-hold').textContent(), 'Hit-stop active');
      const measureLayers = () => page.evaluate(() => {
        const { world, app } = window.__showcase;
        const boxes = [];
        function visit(node) {
          if (!node.visible || node.alpha <= 0.004) return;
          if (node.texture) {
            const b = node.getBounds();
            boxes.push([b.minX, b.minY, b.maxX, b.maxY]);
          }
          for (const child of node.children ?? []) visit(child);
        }
        for (const id of ['tram-ma-ground', 'tram-ma-air']) visit(world.getChildByLabel(id, true));
        return { boxes, width: app.screen.width, height: app.screen.height };
      });
      const fit = async (phase) => {
        const box = await measureLayers();
        assert.ok(box.boxes.length > 0, phase + ' has live VFX sprites');
        assert.ok(box.boxes.every(([l,t,r,b]) => l >= -1 && t >= -1 && r <= box.width + 1 && b <= box.height + 1),
          phase + ' sprites fit at ' + i * 45 + '° / ' + viewport.width + 'px: '
          + JSON.stringify(box.boxes.filter(([l,t,r,b]) => l < -1 || t < -1 || r > box.width + 1 || b > box.height + 1)));
      };
      await fit('contact');
      const release = await sample(4270);
      assert.ok(release.dust > 0 && release.rear === 0 && release.front === 0, JSON.stringify(release));
      await sample(4420);
      await fit('expanding shockwave');
      {
        const front = await page.evaluate(() => {
          const { world } = window.__showcase;
          const pockets = Array.from({ length: 18 }, (_, i) => world.getChildByLabel('tram-ma-wave-front-' + i, true));
          return { ring: world.getChildByLabel('tram-ma-wave', true).alpha,
            pockets: pockets.filter(p => p.alpha > .05).length,
            ratio: pockets[0].parent.scale.y, fissure: !!world.getChildByLabel('tram-ma-fissure', true) };
        });
        assert.ok(front.ring === 0 && front.pockets === 18 && Math.abs(front.ratio - .57735) < 1e-6 && !front.fissure, JSON.stringify(front));
      }
      if (process.env.PREVIEW_IMPACT_AUDIT === '1' && phone) {
        await page.locator('#replay').click();
        await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Playing'));
        const audit = await page.evaluate(() => {
          const s = window.__showcase, origin = s.preview().originMs, ticker = s.app.ticker;
          ticker.stop();
          const world = s.world, nodes = world.children.slice();
          const under = world.getChildByLabel('tram-ma-ground', true);
          const sky = world.getChildByLabel('tram-ma-air', true);
          const side0 = world.getChildByLabel('tram-ma-side-0'), side1 = world.getChildByLabel('tram-ma-side-1');
          const actors = [s.scene.caster, s.scene.dummy, side0, side1];
          const body0 = side0.getChildByLabel('tram-ma-side-body-0'), body1 = side1.getChildByLabel('tram-ma-side-body-1');
          const profile = { frames: 0, rasterFrames: 0, opaque: 0, overprint: 0, misplaced: [], flashes: [[], [], []] };
          const boundary = 3933.333333333333 + 150, end = 6016.666666666667;
          const oldClock = performance.now;
          const sampleAt = t => { performance.now = () => origin + t; ticker.update(ticker.lastTime + 1000 / 60); };
          const style = { target: world, frame: Object.assign(s.app.screen.clone(), { x: 0, y: -32, width: 1000, height: 670 }), resolution: 0.4, clearColor: [0, 0, 0, 0] };
          const renderPixels = () => s.app.renderer.extract.pixels(style).pixels;
          const contributes = node => {
            if (!node.visible || node.alpha <= .004) return false;
            return !!node.texture || node.children.some(contributes);
          };
          try {
            // Rewind the same pooled cast for one monotone 60 Hz pass.
            let t = 0;
            sampleAt(0);
            for (let f = 0; f < 361; f++) {
              t = f * 1000 / 60;
              sampleAt(t);
              profile.frames++;
              for (const a of actors) if (world.children.indexOf(under.parent) >= world.children.indexOf(a)) profile.misplaced.push([f, a.label, 'ground ordered over actor']);
              if (t > boundary + 1 && t < end && contributes(sky)) profile.misplaced.push([f, 'active sky art after release']);
              const bodies = [s.scene.dummy, body0, body1];
              for (let i = 0; i < bodies.length; i++) if (bodies[i].filters?.some(filter => filter.enabled)) profile.flashes[i].push(f);
              if (![238, 246, 249, 253, 258, 265, 273, 287, 308].includes(f)) continue;
              const full = renderPixels();
              under.visible = false;
              const withoutGround = renderPixels();
              under.visible = true;
              const visible = nodes.map(n => n.visible);
              nodes.forEach(n => { if (!actors.includes(n)) n.visible = false; });
              side0.children[0].visible = side1.children[0].visible = false;
              const mask = renderPixels();
              side0.children[0].visible = side1.children[0].visible = true;
              nodes.forEach((n,i) => { n.visible = visible[i]; });
              profile.rasterFrames++;
              for (let p = 0; p < mask.length; p += 4) {
                if (mask[p + 3] !== 255) continue;
                profile.opaque++;
                if (Math.abs(full[p] - withoutGround[p]) > 1 || Math.abs(full[p+1] - withoutGround[p+1]) > 1 || Math.abs(full[p+2] - withoutGround[p+2]) > 1)
                  profile.overprint++;
              }
            }
          } finally { performance.now = oldClock; }
          return profile;
        });
        assert.equal(audit.frames, 361);
        assert.equal(audit.rasterFrames, 9);
        assert.ok(audit.opaque > 400, 'silhouette mask must contain real body pixels');
        assert.deepEqual(audit.misplaced, [], JSON.stringify(audit.misplaced.slice(0, 8)));
        assert.equal(audit.overprint, 0, 'ground-only toggling changes no opaque body pixel');
        assert.ok(audit.flashes[0].length >= 2 && audit.flashes[1].length >= 2 && audit.flashes[2].length >= 2, JSON.stringify(audit.flashes));
        assert.ok(audit.flashes[1][0] > 245 && audit.flashes[2][0] > 245, 'side actor flashes follow the released wave');
        console.log('  Occlusion · ' + i * 45 + '°: ' + JSON.stringify(audit));
      }
      await selector.selectOption('cu-kiem');
      const snapshot = await page.waitForFunction(deg => {
        const s = window.__showcase, cast = s.instanced();
        if (cast?.direction !== deg || Math.abs(s.app.screen.height - 580) >= 2) return null;
        return { id: cast.id, canvas: s.app.canvas === window.testCanvas, ticker: s.app.ticker.count, originalTicker: window.testTickers,
          stale: Boolean(s.world.getChildByLabel('tram-ma-ground', true) || s.world.getChildByLabel('tram-ma-air', true)),
          filters: s.scene.dummy.filters?.length ?? 0, canvasCount: document.querySelectorAll('#stage canvas').length };
      }, i * 45);
      const state = await snapshot.jsonValue();
      await snapshot.dispose();
      console.log('  ' + viewport.width + ' px · ' + i * 45 + '°');
      assert.deepEqual(state, { id: sword.assetId, canvas: true, ticker: state.originalTicker, originalTicker: state.originalTicker, stale: false, filters: 0, canvasCount: 1 });
    }
    await selector.selectOption('van-kiem-tram-ma');
    await page.waitForFunction(() => window.__showcase.preview().frame > 0);
    await page.locator('#sound').check();
    await page.waitForFunction(() => window.__showcase.preview().sound && window.__showcase.audioState() === 'running');
    await page.evaluate(() => window.testAudio.suspend());
    await page.waitForFunction(() => !window.__showcase.preview().sound && window.__showcase.preview().frame > 10);
    await page.locator('#sound').uncheck();
    await page.route('**/tram-ma-vang-nhe-*.wav', route => route.abort());
    // A cold load makes the audio failure observable, rather than reusing the already decoded stem.
    await page.reload();
    await page.waitForFunction(() => window.__showcase?.preview().frame > 0);
    if (!(await page.locator('#sound').isChecked())) await page.locator('#sound').check();
    else await page.locator('#replay').click();
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Sound unavailable')
      && window.__showcase.preview().frame > 10);
    await page.unroute('**/tram-ma-vang-nhe-*.wav');
    await page.locator('#sound').uncheck();
    await page.waitForFunction(() => window.__showcase.preview().frame > 0 && !window.__showcase.preview().sound);
    assert.deepEqual(errors, []);
    assert.equal(new URL(page.url()).pathname, '/');
    console.log('PASS 8 headings, 16 casts at ' + viewport.width + ' px · single canvas, zero stale layers or filters');
    if (phone) {
      // The preview is usable even on a network that blocks both the legacy
      // index CDN and the local index: staging assets and Cự Kiếm metadata are independent.
      await page.route('**/index.json', route => route.abort());
      await page.goto(base + '/#van-kiem-tram-ma');
      await page.waitForFunction(() => window.__showcase?.preview().frame > 10);
      assert.equal(await page.locator('#skill-selector').inputValue(), 'van-kiem-tram-ma');
      assert.deepEqual(errors, []);
    }
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
