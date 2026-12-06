// SPDX-License-Identifier: MIT
// Local Chromium-only allocation profiler for the real QA runner.
// npm run build:showcase -- --sourcemap --outDir /tmp/lenhon-dist-qa-profile
// CHROMIUM_PATH=/path/to/chromium node showcase/test/qa-memory-audit.mjs --dist /tmp/lenhon-dist-qa-profile --heading 45
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { SourceMap } from 'node:module';
import { performance } from 'node:perf_hooks';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { extname, basename, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const option = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const dist = resolve(option('--dist', 'showcase/dist'));
const heading = Number(option('--heading', '45'));
const seconds = Number(option('--duration', '15'));
const interval = Number(option('--sampling-interval', '128'));
const skill = option('--skill', 'van-kiem-tram-ma');
const strict = args.includes('--strict');
const profileOut = option('--out', undefined);
if (![15, 300].includes(seconds) || ![0,45,90,135,180,225,270,315].includes(heading)
  || !Number.isInteger(interval) || interval < 16 || interval > 32768 || !/^[a-z0-9-]+$/.test(skill))
  throw new Error('Use a heading from 0° to 315° in steps of 45°, duration 15 or 300, interval in [16,32768], and a valid skill.');

const html = await readFile(resolve(dist,'index.html'));
const files = (await readdir(resolve(dist,'assets'))).sort();
const maps = new Map();
const hash = createHash('sha256').update(html);
for (const name of files) {
  if (name.endsWith('.js')) hash.update(name).update(await readFile(resolve(dist, 'assets', name)));
  else if (name.endsWith('.js.map')) {
    const data = JSON.parse(await readFile(resolve(dist,'assets',name),'utf8'));
    maps.set(name.slice(0,-4), new SourceMap(data));
  }
}
const jsSha256 = hash.digest('hex');
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.wav':'audio/wav','.webp':'image/webp','.png':'image/png','.map':'application/json'};
const server = createServer(async (req,res)=>{
  try {
    const path = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file = resolve(dist, path==='/'?'index.html':'.'+path);
    if (!file.startsWith(dist+sep) || !(await stat(file)).isFile()) throw Error('Not found');
    const body = await readFile(file);
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(body);
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
});
await new Promise((ok,no)=>{ server.once('error',no);server.listen(0,'127.0.0.1',ok); });
const origin = 'http://127.0.0.1:'+server.address().port;
const threshold = .5, fixed = n=>Number(n.toFixed(4));

function mappedSource(frame) {
  if (frame.lineNumber<0 || frame.columnNumber<0 || !frame.url.startsWith(origin+'/assets/')) return null;
  const filename = basename(new URL(frame.url).pathname), map = maps.get(filename);
  if (!map) return null;
  const m = map.findEntry(frame.lineNumber, frame.columnNumber);
  if (!m?.originalSource) return null;
  const source = m.originalSource.replace(/\\/g,'/');
  // Vite maps can use absolute executor paths in local profiling builds.
  // Expose only repository-relative source anchors in a portable QA receipt.
  const known = source.match(/(?:^|\/)((?:runtime|showcase)\/src\/.+)$/)
    ?? source.match(/(?:^|\/)(node_modules\/.+)$/);
  const local = /^(?:\.\.\/)*src\//.test(source) ? 'showcase/' + source.replace(/^(?:\.\.\/)*/,'') : null;
  return {source:known?.[1] ?? local ?? basename(source), line:m.originalLine+1};
}
function sourceCategory(source) {
  if (!source) return 'unmapped';
  if (/(?:^|\/)node_modules\/pixi\.js\//.test(source)) return 'pixi';
  if (/^(?:.*\/)?runtime\/src\//.test(source)) return 'runtimeDirect';
  if (/^(?:.*\/)?showcase\/src\//.test(source) || /^(?:\.\.\/)*src\//.test(source)) return 'showcaseDirect';
  return 'otherMapped';
}
function summarize(profile, frameCount) {
  const nodes = new Map(), sites = new Map(), runtimeSites = new Map();
  const records = Object.fromEntries(['unmapped','pixi','runtimeDirect','showcaseDirect','otherMapped']
    .map(k=>[k,{samples:0,estimatedBytes:0}]));
  const walk = node => {
    const location = mappedSource(node.callFrame);
    const category = sourceCategory(location?.source);
    const key = (location?.source ?? basename(node.callFrame.url) ?? '?')+':'+(location?.line ?? node.callFrame.lineNumber+1)
      +' '+(node.callFrame.functionName || '(anonymous)');
    nodes.set(node.id, { category, key });
    for (const child of node.children) walk(child);
  };
  walk(profile.head);
  let total = 0, effective = 0;
  for (const sample of profile.samples) {
    if (!Number.isFinite(sample.size) || sample.size <= 0) continue;
    const info = nodes.get(sample.nodeId), bucket = records[info?.category ?? 'unmapped'];
    bucket.samples++;bucket.estimatedBytes += sample.size;total += sample.size;effective++;
    const key = info?.key ?? '(unattributed)';
    sites.set(key,(sites.get(key)??0)+sample.size);
    if (info?.category==='runtimeDirect') runtimeSites.set(key,(runtimeSites.get(key)??0)+sample.size);
  }
  for (const bucket of Object.values(records))
    bucket.estimatedBytesPerFrame = fixed(bucket.estimatedBytes/frameCount);
  const top = entries => [...entries].sort((a,b)=>b[1]-a[1]).slice(0,15)
    .map(([site,estimatedBytes])=>({site,estimatedBytes}));
  return {sampleCount:effective,estimatedBytes:total,estimatedBytesPerFrame:fixed(total/frameCount),
    attribution:records,topSites:top(sites),topRuntimeSites:top(runtimeSites)};
}
function gateWindow(sampling, frameCount, ratio) {
  const runtime = sampling.attribution.runtimeDirect;
  const result = {budgetBytesPerFrameExclusive:threshold, status:'unverified',
    estimateFlag:'not-resolved', scope:'direct runtime/src JavaScript leaf frames only' };
  if (maps.size===0) return {...result, note:'Build without source maps. Use --sourcemap before trying source attribution.'};
  if (ratio < .88 || ratio > 1.12) return {...result,note:'Profiler window did not closely match the measured RAF window.'};
  // At 0.5 B/frame, a requested interval of 128 needs thousands of RAFs
  // before a low result is informative. This remains a diagnostic, not a seal.
  const per = runtime.estimatedBytes/frameCount;
  if (runtime.samples >= 12 && per >= threshold) return {...result,
    estimateFlag:'sampled-over-budget',note:'Chromium estimated over-budget; corroborate in an isolated runtime trace, not a Safari verdict.'};
  return {...result,
    estimateFlag:runtime.samples===0 ? 'runtime-not-observed' : per>=threshold ? 'possible-over-budget' : 'sampled-below-budget',
    note:'Sparse, sampled, or incomplete attribution cannot certify a strict pass.'};
}

let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader',
    '--enable-unsafe-swiftshader','--enable-precise-memory-info',
  ]});
  const page = await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
  const pageErrors = [];
  page.on('pageerror', e=>pageErrors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await page.goto(origin);
  await page.waitForFunction(()=>!document.querySelector('#measure')?.disabled);
  const selector = page.locator('#skill');
  if (await selector.count()) await selector.selectOption(skill);
  else if (skill !== 'van-kiem-tram-ma') throw new Error('This QA build does not expose a skill selector.');
  if (Number(await page.locator('#heading').inputValue()) !== heading)
    await page.locator('#heading').selectOption(String(heading));
  await page.locator('#duration').selectOption(String(seconds));
  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#state')?.textContent.includes('Đang đo'),undefined,{polling:75,timeout:55000});

  const t0 = performance.now();
  let profile, windowWallMs;
  await cdp.send('HeapProfiler.startSampling',{samplingInterval:interval,includeObjectsCollectedByMajorGC:true,
    includeObjectsCollectedByMinorGC:true});
  try {
    await page.waitForFunction(()=>!document.querySelector('#download')?.disabled,undefined,{polling:200,
      timeout:(seconds+35)*1000});
  } finally {
    windowWallMs = performance.now()-t0;
    ({profile} = await cdp.send('HeapProfiler.stopSampling'));
  }
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const report = JSON.parse(await readFile(await file.path(),'utf8'));
  if (!report.valid || !Number.isInteger(report.sampleCount) || report.sampleCount <= 0
    || report.headingDeg!==heading || report.skill!==skill || pageErrors.length)
    throw Error('QA run invalid or profile did not match the requested skill/heading: '+JSON.stringify({status:report.invalidReason,pageErrors}));
  if (!Array.isArray(profile.samples) || !profile.head) throw Error('Chromium did not return an allocation profile.');
  const ratio = windowWallMs / report.durationObservedMs;
  const sampling = summarize(profile,report.sampleCount);
  const gate = gateWindow(sampling,report.sampleCount,ratio);
  const result = {
    schema:'lenhon-qa-chromium-allocation/1', skill, heading,
    build:report.build, jsBundleSha256:jsSha256, recordedAt:new Date().toISOString(),
    browser:browser.version(), renderer:report.renderer, deviceEvidence:false, browserEngine:'V8 / Chromium',
    method:'CDP HeapProfiler.startSampling; includes samples of objects collected by major/minor GC',
    requestedSamplingIntervalBytes:interval, sourceMaps:maps.size>0,
    profilerWindowWallMs:fixed(windowWallMs), qaMeasuredWindowMs:report.durationObservedMs,
    profilerToQaWindowRatio:fixed(ratio), qaFrames:report.sampleCount,
    measurementNotes:[
      'V8 sample sizes are probability-scaled estimates, not an exact allocated-byte counter.',
      'The profiler starts after the warm-up indicator and stops after the export indicator. Small start/stop offsets and polling are included.',
      'Page total includes Pixi, QA bookkeeping and audio/DOM JS; it excludes native GPU/external buffers.',
      'Unmapped stacks are not counted as runtime. Direct-source attribution does not include indirect allocations in renderer or other libraries.',
      'Profiler overhead can alter frame timings. Keep normal-run timing telemetry separate.',
    ],
    allocation:sampling, strictAllocationGate:gate, diagnosticHeap:report.heapTelemetry??report.heap??null,
  };
  if (profileOut) await writeFile(profileOut,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
  if (strict && gate.estimateFlag==='sampled-over-budget') process.exitCode=2;
  else if (strict) process.exitCode=3; // unverified is not a strict pass
} finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
}
