import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
const root=resolve('showcase/dist'), fixtures=process.env.CU_QA_ASSETS && resolve(process.env.CU_QA_ASSETS);
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.wav':'audio/wav','.webp':'image/webp'};
const srv=createServer(async (req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const file=resolve(root,path==='/'?'index.html':'.'+path);
 try{
  if(!file.startsWith(root+sep))throw Error('invalid path');
  const bytes=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream',
   'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'}).end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
let b;
try{
 b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const origin='http://127.0.0.1:'+srv.address().port;
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1'});
 assert.ok(fixtures,'Set CU_QA_ASSETS to the immutable signed fixture directory');
 const errors=[];
 p.on('pageerror',e=>errors.push(String(e)));
 if(fixtures)await p.route('**/*',async route=>{
  const url = new URL(route.request().url());
  if(url.origin===origin)return route.continue();
  const relevant=url.pathname.match(/\/(audio\/)?([^/]+)$/);
  if(relevant && /\.vfxb$|\.wav$|\.json$/.test(relevant[2])){
   const path=resolve(fixtures,(relevant[1]??'')+relevant[2]);
   return route.fulfill({path,headers:{'Access-Control-Allow-Origin':'*','Content-Type':mime[extname(path)]??'application/octet-stream'}});
  }
  return route.abort();
 });
 await p.goto(origin);
 await p.waitForFunction(()=>!document.querySelector('#skill').disabled);
 assert.equal(await p.evaluate(()=>crossOriginIsolated),true);
 await p.locator('#replay').click();
 await p.waitForFunction(()=>document.querySelector('#sync').dataset.gate==='pass');
 assert.match(await p.locator('#vram-gate').textContent(),/23\.99|24\.00/);
 assert.match(await p.locator('#allocation').textContent(),/Chưa xác minh/);
 for(const ms of [50,95,150]){
  await p.locator('#hold-preset').selectOption(String(ms));
  await p.locator('#replay').click();
  await p.waitForFunction(value=>document.querySelector('#hold').textContent.startsWith(value+' ms')&&
   document.querySelector('#hold').dataset.gate==='pass',ms,{timeout:20000});
  assert.match(await p.locator('#sync').textContent(),/không phát âm/);
 }
 await p.locator('#skill').selectOption('cu-kiem');
 await p.waitForFunction(()=>!document.querySelector('#replay').disabled && document.querySelector('#skill-name').textContent==='Cự Kiếm');
 await p.locator('#replay').click();
 await p.waitForFunction(()=>document.querySelector('#cast').textContent==='Đang phát · Cự Kiếm',{},{timeout:25000});
 assert.match(await p.locator('#vram-gate').textContent(),/16\.32/);
 assert.match(await p.locator('#cue-time').textContent(),/4\.000.*4\.120/);
 await p.waitForFunction(()=>document.querySelector('#sync').dataset.gate==='pass');
 await p.locator('#skill').selectOption('van-kiem-tram-ma');
 await p.waitForFunction(()=>!document.querySelector('#replay').disabled&&document.querySelector('#skill-name').textContent==='Vạn Kiếm Trảm Ma');
 await p.locator('#replay').click();
 await p.waitForFunction(()=>document.querySelector('#cast').textContent==='Đang phát · Vang Nhẹ');
 assert.equal(await p.locator('canvas').count(),1);
 for (const duration of process.env.QA_LONG_TEST ? [15,300] : [15]) {
  await p.locator('#duration').selectOption(String(duration));
  await p.locator('#measure').click();
  await p.waitForFunction(()=>!document.querySelector('#download').disabled,{}, {timeout:(duration+25)*1000});
  const downloadEvent = p.waitForEvent('download');
  await p.locator('#download').click();
  const dl = await downloadEvent;
  const result = JSON.parse(await readFile(await dl.path(),'utf8'));
  assert.equal(result.valid,true,JSON.stringify(result));
  assert.equal(result.durationRequestedSeconds,duration);
  const a=result.audio_sync;
  assert.equal(a.clock,'audio-worklet-output-sample');
  assert.equal(a.physical_output_verified,false);
  assert.equal(a.applied_offset_ms,19.44);
  assert.equal(a.target_lufs,-14);
  assert.equal(a.true_peak_limit,-1);
  assert.equal(a.passed,true);
  assert.ok(a.samples >= Math.floor(duration/6.6));
  assert.ok(a.max_drift_ms < 5);
  assert.match(await p.locator('#sync').textContent(),/PASS.*Drift.*19\.44/);
  console.log('Measured Chromium with iOS UA, '+duration+'s: '+JSON.stringify(a));
  if(process.env.QA_JSON_DIR) {
   const {writeFile}=await import('node:fs/promises');
   await writeFile(resolve(process.env.QA_JSON_DIR,'qa-audio-'+duration+'s.json'),JSON.stringify(result,null,2));
  }
 }

 assert.deepEqual(errors,[]);
 console.log('PASS QA telemetry: 3 visual presets, texture gates, original sound, signed v25, round-trip switch, one canvas.');
}finally{await b?.close();await new Promise(ok=>srv.close(ok));}
