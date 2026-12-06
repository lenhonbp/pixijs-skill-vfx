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
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind,...args){
      const ctx=get.call(this,kind,...args);
      if((kind==='webgl2'||kind==='webgl')&&ctx) window.__qaLossGL=ctx;
      return ctx;
    };
  });
  await page.goto(origin);
  await page.waitForFunction(() => !document.querySelector('#all-headings').disabled);
  await page.locator('#duration').selectOption('15');
  await page.locator('#all-headings').click();
  await page.waitForFunction(() => document.querySelector('#state').textContent.includes('2/8'),undefined,{timeout:40000});
  await page.evaluate(() => {
    const ext=window.__qaLossGL?.getExtension('WEBGL_lose_context');
    if(!ext)throw new Error('WEBGL_lose_context unavailable');
    ext.loseContext();
  });
  await page.waitForFunction(() => document.querySelector('#state').textContent.includes('mất ngữ cảnh WebGL'));
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const result=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(result.valid,false);
  assert.deepEqual(result.directions.map(x=>x.headingDeg),[0]);
  assert.equal(result.directions[0].valid,true);
  assert.equal(result.interruption.headingDeg,45);
  assert.ok(['warmup','setup'].includes(result.interruption.phase));
  for(const selector of ['#replay','#measure','#all-headings'])assert.equal(await page.locator(selector).isDisabled(),true);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({contextLoss:result.interruption,completed:result.directions.map(x=>x.headingDeg),valid:result.valid}));
  await page.close();
} finally { await browser?.close(); await new Promise(r=>server.close(r)); }
