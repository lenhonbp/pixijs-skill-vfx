import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
const impl=readFileSync(new URL('../src/qa-audio-processor.js',import.meta.url),'utf8');

test('reports the actual emitted onset sample, not the scheduled command time',()=>{
  let p;
  const scope={
    AudioWorkletProcessor:class { port={postMessage(){}}; },
    currentFrame:1024,
    registerProcessor:(_,K)=>{p=new K({processorOptions:{ring:new SharedArrayBuffer(385*4)}});}
  };
  runInNewContext(impl,scope);
  p.port.onmessage({data:{id:0,pcm:new Float32Array([0,0,0.5,0.25]),marker:2}});
  const output=new Float32Array(12);
  const command=new Float32Array(12); command.fill(13,3); // loop, first registered slot
  p.process([],[[output]],{command});
  assert.deepEqual(Array.from(output),[0,0,0,0,0,0.5,0.25,0,0,0.5,0.25,0]);
  assert.deepEqual(Array.from(p.ring.slice(0,7)),[2,13,1029,0,13,1033,1]);
  scope.currentFrame+=12;
  p.process([],[[output]],{command:new Float32Array([0])});
  assert.ok(output.every(x=>x===0));
  assert.equal(p.ring[0],2);
});
