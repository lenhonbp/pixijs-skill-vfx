// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const dist = fileURLToPath(new URL('../dist/', import.meta.url)).replace(/\/$/, '');
const staged = 'fx/van-kiem-tram-ma';
const waves = (await readdir(resolve(dist, staged))).filter(name => /^tram-ma-vang-nhe-[a-f0-9]{12}\.wav$/.test(name));
assert.equal(waves.length, 1);
const bytes = await readFile(resolve(dist, staged, waves[0]));
assert.ok(waves[0].includes(createHash('sha256').update(bytes).digest('hex').slice(0,12)));
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webp':'image/webp', '.wav':'audio/wav' };
const server = createServer(async (req, res)=>{
  const url = new URL(req.url, 'http://localhost');
  const file = resolve(dist, url.pathname==='/' ? 'index.html' : '.'+url.pathname);
  try{
    if(!file.startsWith(dist+sep))throw new Error('outside build');
    res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream'}).end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,
   args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const w of [1280,375]){
  const page=await browser.newPage({viewport:{width:w,height:820},isMobile:w===375,hasTouch:w===375});
  const faults=[], fetches=[];
  page.on('pageerror',err=>faults.push(err.message));
  page.on('response',r=>{if(r.url().includes('/tram-ma-vang-nhe-'))fetches.push([r.status(),r.url()]);});
  await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  await page.addInitScript(()=>{
   const p=AudioBufferSourceNode.prototype, call=p.start, stop=p.stop;
   window.audioStarts=[];
   window.audioStops=0;
   p.start=function(at,...args){window.audioStarts.push({at,frames:this.buffer.length,
     rate:this.buffer.sampleRate,loop:this.loop,end:this.loopEnd});return call.call(this,at,...args);};
   p.stop=function(...args){window.audioStops++;return stop.apply(this,args);};
   const a=AudioContext.prototype, resume=a.resume;
   a.resume=function(){window.__testContext=this;return resume.call(this);};
  });
  await page.goto(origin+'/#van-kiem-tram-ma');
  await page.waitForFunction(()=>window.__showcase?.preview().frame>0);
  await page.locator('#loop').evaluate(e=>{e.checked=true;});
  await page.locator('#sound').evaluate(e=>{e.checked=true;});
  const labels=['right','down-right','down','down-left','left','up-left','up','up-right'];
  const rows=[];
  for(let n=0;n<8;n++){
   const prior=await page.evaluate(()=>window.audioStarts.length);
   await page.getByRole('button',{name:'Cast '+labels[n],exact:true}).click({force:true});
   await page.waitForFunction(({heading,prior})=>{
    const p=window.__showcase.preview();
    return p.heading===heading&&p.sound&&window.audioStarts.length===prior+1;
   },{heading:n*45,prior});
   const row=await page.evaluate(()=>{
    const s=window.__showcase, t=s.app.ticker, context=window.__testContext;
    const a=window.audioStarts.at(-1);
    const d=context.outputLatency||context.baseLatency||0;
    const sample=ms=>{
     Object.defineProperty(context,'currentTime',{value:a.at+d+ms/1000,configurable:true});
     t.update(t.lastTime+1000/60);
     return {frame:s.preview().frame,frozen:s.preview().frozen};
    };
    t.stop();
    try{
     return {heading:s.preview().heading,...a, checks:[3930,3935,4065,4068,5985,6610].map(sample)};
    }finally{delete context.currentTime;t.start();}
   });
   assert.ok(row.loop && row.frames===Math.round(row.rate*6.6) && Math.abs(row.end-6.6)<1e-8);
   assert.deepEqual(row.checks.map(x=>x.frozen),[false,true,true,false,false,false]);
   assert.ok(row.checks[4].frame>=179 && row.checks[5].frame<4);
   rows.push(row);
  }
  assert.deepEqual(faults,[]);
  assert.equal(fetches.length,1,'audio decoded once per preview instance');
  assert.equal(fetches[0][0],200);
  assert.ok(await page.evaluate(()=>window.audioStops)>=7);
  console.log(JSON.stringify({viewport:w,rows,fetches:fetches.length},null,2));
  await page.close();
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
