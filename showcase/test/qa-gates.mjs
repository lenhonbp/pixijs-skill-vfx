import assert from 'node:assert/strict';
import test from 'node:test';
import { holdTier, strictErrorGate, textureGate, TEXTURE_LIMIT_BYTES } from '../src/qa-gates.ts';
test('texture budget is binary MiB and strict',()=>{
 assert.equal(TEXTURE_LIMIT_BYTES,47185920);
 assert.equal(textureGate(TEXTURE_LIMIT_BYTES-1),'pass');
 assert.equal(textureGate(TEXTURE_LIMIT_BYTES),'fail');
 assert.equal(textureGate(undefined),'unverified');
});
test('Studio diagnostic tiers accept ranges but reject gaps',()=>{
 for(const [n,t] of [[40,'light'],[50,'light'],[60,'light'],[80,'heavy'],[95,'heavy'],[110,'heavy'],[120,'ultimate'],[133.333,'ultimate'],[150,'ultimate'],[250,'ultimate']]) assert.equal(holdTier(n),t);
 for(const n of [39,61,79,111,251]) assert.equal(holdTier(n),undefined);
});
test('strict onset rejects equality and handles missing evidence',()=>{
 assert.equal(strictErrorGate(-4.999,5),'pass');
 for(const n of [-5,5,6]) assert.equal(strictErrorGate(n,5),'fail');
 assert.equal(strictErrorGate(undefined,5),'unverified');
});
