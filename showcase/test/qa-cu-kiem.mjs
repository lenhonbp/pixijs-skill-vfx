// SPDX-License-Identifier: MIT
// CHROMIUM_PATH=/path/to/chromium CU_KIEM_FIXTURES=/path/to/verified/v25 node showcase/test/qa-cu-kiem.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root=resolve(new URL('../../',import.meta.url).pathname), fixture=process.env.CU_KIEM_FIXTURES;
if(!fixture)throw Error('CU_KIEM_FIXTURES must point to the genuine production release files');
const prefix='https://pub-7fe121e57ee84d0085a3e618f4424634.r2.dev/free/2026-12-04-cu-kiem-43e34a69/';
const script=await build({stdin:{resolveDir:root,contents:`
import 'pixi.js/unsafe-eval';
import {Application,Container,Texture} from 'pixi.js';
import {createStage} from './showcase/src/stage';
import {CuKiemPreview,planCuKiemAudio} from './showcase/src/qa-cu-kiem';
const app = new Application();
await app.init({width:390,height:292,autoStart:false});
document.body.append(app.canvas);
const world = new Container(), under=new Container(),over=new Container();
app.stage.addChild(world);
const caster={x:0,y:0},impact={x:0,y:0};
const stage=createStage(world,caster,impact,{dummy:Texture.WHITE},{centre:{x:480,y:350},range:221,squash:.57735});
world.addChildAt(under,Math.min(world.getChildIndex(stage.caster),world.getChildIndex(stage.dummy)));
world.addChild(over);
const shake=document.createElement('input'),loop=document.createElement('input');
shake.checked=loop.checked=true;
const preview=new CuKiemPreview({world,under,over,caster,impact,scene:stage,shake,loop});
const camera={x:0,top:0,bottom:0};
window.fixtures={app,preview,planCuKiemAudio,draw(ms){
  const elapsed=preview.tick(ms);
  preview.fitCamera(camera,390/292,preview.cameraMs);
  const zoom=292/(camera.bottom-camera.top);
  app.stage.scale.set(zoom);app.stage.pivot.set(camera.x,(camera.top+camera.bottom)/2);
  app.stage.position.set(195,146);preview.setViewport(camera.x,(camera.top+camera.bottom)/2,1.074/zoom);
  preview.drawActors(1000/60);app.render();
  return {frame:preview.frame,elapsed,frozen:preview.frozen,contact:preview.contactMs,release:preview.releaseMs,
    finite:Number.isFinite(stage.caster.x)&&Number.isFinite(stage.dummy.x)&&Number.isFinite(stage.dummy.y),camera};
},move(heading){
  const x=Math.cos(heading*Math.PI/180)*110.5,y=Math.sin(heading*Math.PI/180)*110.5*.57735;
  caster.x=480-x;caster.y=350-y;impact.x=480+x;impact.y=350+y;stage.layout();
}};
document.querySelector('button').onclick=async()=>{window.ctx=new AudioContext();await window.ctx.resume();};
`},write:false,bundle:true,format:'esm',platform:'browser',target:'es2022'});
const server=createServer((req,res)=>{
  const js=req.url==='/test.js';res.writeHead(200,{'Content-Type':js?'text/javascript':'text/html'});
  res.end(js?script.outputFiles[0].contents:'<!doctype html><button>Sound</button><script type="module" src="/test.js"></script>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:800}});
  const errors=[], seen=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(prefix+'**',async route=>{
    const file=new URL(route.request().url()).pathname.split('/2026-12-04-cu-kiem-43e34a69/')[1];
    seen.push(file);
    return route.fulfill({body:await readFile(resolve(fixture,file)),headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!!window.fixtures);
  const results=await page.evaluate(async()=>{
    const {preview,draw,move,planCuKiemAudio}=window.fixtures;
    const read=[];
    for(let d=0;d<360;d+=45){
      move(d);await preview.start(d);
      const start=performance.now();
      read.push({d,bytes:preview.textureBytes,wire:preview.transferBytes,period:preview.periodMs,
        before:draw(start+3980),hold:draw(start+4050),release:draw(start+4160),
        gap:draw(start+6270),restart:draw(start+6530)});
    }
    const presets=[];
    for(const delay of [50,95,150]){
      await preview.start(315,undefined,delay);
      const t=performance.now();
      presets.push({delay,h:draw(t+4010),r:draw(t+4000+delay+10)});
    }
    return {read,presets,ios:planCuKiemAudio(10,4000,.02,true,4000)};
  });
  assert.equal(results.read.length,8);
  for(const row of results.read){
    assert.equal(row.bytes,17113808);assert.ok(row.wire>=776592&&row.wire<=776684);assert.equal(row.period,6500);
    assert.equal(row.hold.frame,120);assert.equal(row.hold.frozen,true);assert.equal(row.release.frozen,false);
    assert.ok(row.before.frame<row.hold.frame && row.release.frame>row.hold.frame);
    assert.equal(row.gap.elapsed,-1);assert.ok(row.restart.frame<4);
    assert.ok(row.before.finite&&row.hold.finite&&row.release.finite&&row.gap.finite&&row.restart.finite);
  }
  for(const row of results.presets){assert.equal(row.h.frozen,true);assert.equal(row.r.frozen,false);assert.equal(row.h.release,4000+row.delay);}
  assert.equal(results.ios.correctionMs,19.44);assert.equal(results.ios.physicalOutputVerified,false);
  assert.ok(Math.abs(results.ios.scheduledAtSeconds-10.01944)<1e-9);
  await page.getByRole('button',{name:'Sound'}).click();await page.waitForFunction(()=>window.ctx?.state==='running');
  const audio=await page.evaluate(async()=>{
    const {preview,move}=window.fixtures;
    move(0);await preview.start(0,window.ctx);
    const out={active:preview.soundPlaying, plan:preview.audioTelemetry,wire:preview.transferBytes};
    preview.destroy();
    return {...out,destroyed:!preview.active&&!preview.soundPlaying};
  });
  assert.equal(audio.active,true);assert.equal(audio.destroyed,true);assert.equal(audio.plan.plannedOnsetGate,'pass');
  assert.ok(Math.abs(audio.plan.decodedOnsetMs-4000)<5);assert.ok(audio.wire>1400000);
  assert.equal(new Set(seen.filter(x=>x.endsWith('.vfxb'))).size,8);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({directions:results.read.map(v=>v.d),presetMs:results.presets.map(v=>v.delay),plannedIos:results.ios,
    decodedOnsetMs:audio.plan.decodedOnsetMs,decodedTextureBytes:results.read[0].bytes,audioDestroyed:audio.destroyed},null,2));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
