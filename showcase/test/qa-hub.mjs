import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const dist = resolve('showcase/dist'), files = await readdir(dist, { recursive:true });
assert.deepEqual(files.filter(f=>f.endsWith('.html')), ['index.html']);
assert.equal(files.filter(f=>f.endsWith('.wav')).length,1);
assert.ok(!files.some(f=>f.startsWith('packs') || f.endsWith('.vfxb') || f.endsWith('.mp3')));
const mime = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.wav':'audio/wav','.webp':'image/webp'};
const headers = await readFile(resolve(dist,'_headers'),'utf8');
const contentSecurityPolicy = headers.match(/Content-Security-Policy: ([^\n]+)/)?.[1];
assert.ok(contentSecurityPolicy);
const server = createServer(async (req,res)=>{
  try {
    const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file = resolve(dist, pathname==='/' ? 'index.html' : '.'+pathname);
    if (!file.startsWith(dist+sep) || !(await lstat(file)).isFile()) throw Error('invalid file');
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream',
      'Content-Security-Policy':contentSecurityPolicy}).end(await readFile(file));
  } catch { if(!res.headersSent) res.writeHead(404);res.end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:
    ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const settings = {width:375,height:820};
  const page = await browser.newPage({viewport:settings,isMobile:true,hasTouch:true,acceptDownloads:true});
  const errors=[], denied=[], directions = new Set();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
    if(r.status()>=400)denied.push(r.url());
    const d = r.url().match(/heading-(\d{3})\.json$/);
    if(d&&r.ok())directions.add(Number(d[1]));
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  await page.goto(origin);
  await page.waitForFunction(()=>document.querySelector('#replay').disabled===false);
  assert.equal(await page.locator('h2').first().textContent(),'Vạn Kiếm Trảm Ma');
  assert.equal(await page.locator('#heading option').count(),8);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.locator('#replay').click();
  await page.waitForFunction(()=>document.querySelector('#cast').textContent==='Đang phát · Vang Nhẹ');
  for (const n of [0,90,135,180,225,270,315]) {
    await page.locator('#heading').selectOption(String(n));
    await page.waitForFunction(()=>document.querySelector('#cast').textContent==='Đang phát · Vang Nhẹ');
  }
  assert.deepEqual([...directions].sort((a,b)=>a-b),[0,45,90,135,180,225,270,315]);
  await page.locator('#duration').selectOption('15');
  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#state').textContent.startsWith('Đã đo xong.'),undefined,{timeout:42000});
  const [file] = await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const report=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.ok(report.valid && report.durationObservedMs>=15000 && report.sampleCount>0);
  assert.ok(report.visualContactLatenessVsPlaybackClockMs.length>=1 && report.measuresPhysicalAudioOutput===false);
  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#state').textContent.startsWith('Đang đo'));
  await page.locator('#stop').click();
  await page.waitForFunction(()=>document.querySelector('#state').textContent.includes('không hợp lệ'));
  await page.locator('#all-headings').click();
  await page.waitForFunction(() => document.querySelector('#state').textContent.startsWith('Đã đo đủ 8 hướng.'), undefined, {timeout:165000});
  const [allFile] = await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const batch = JSON.parse(await readFile(await allFile.path(),'utf8'));
  assert.ok(batch.valid && batch.mode==='eight-headings');
  assert.deepEqual(batch.directions.map(row=>row.headingDeg),[0,45,90,135,180,225,270,315]);
  assert.ok(batch.directions.every(row=>row.valid && row.durationObservedMs>=6600 &&
    row.sampleCount>0 && row.visualContactLatenessVsPlaybackClockMs.length>=1));
  assert.deepEqual(errors,[]);assert.deepEqual(denied,[]);
  console.log(JSON.stringify({mobile:settings,directions:[...directions],report,interruption:'invalid',batch:batch.directions.map(({headingDeg,sampleCount,durationObservedMs})=>({headingDeg,sampleCount,durationObservedMs}))},null,2));
  await page.close();
} finally { await browser?.close(); await new Promise(r=>server.close(r)); }
