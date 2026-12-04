import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {authFlow} from '../dist/auth-flow.mjs';
function inMemory(){const memory=new Map();return {size:()=>memory.size,getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};}
test('signup uses hashed PKCE verifier and exact callback; browser exchange is one-time',async()=>{
 const calls=[],kept=[],storage=inMemory();
 const flow=authFlow({request:async(path,config)=>{calls.push({path,body:config.body});return {test:'session'};},accept:value=>kept.push(value),storage});
 await flow.signup('one@example.test','abc123','https://example.test/?confirm=1');
 assert.equal(new URL(calls[0].path,'https://api.example.test').searchParams.get('redirect_to'),'https://example.test/?confirm=1');
 assert.deepEqual(calls[0].body.email,'one@example.test');
 assert.equal(calls[0].body.code_challenge_method,'s256');assert.equal(kept.length,0);
 assert.equal(await flow.complete('sample-code'),true);
 assert.equal(calls[1].body.auth_code,'sample-code');
 assert.equal(calls[0].body.code_challenge,createHash('sha256').update(calls[1].body.code_verifier).digest('base64url'));
 assert.equal(await flow.complete('sample-code'),false);assert.equal(calls.length,2);
});
test('short passwords do not call signup; failure clears the in-progress verifier',async()=>{
 const storage=inMemory();let calls=0;
 const flow=authFlow({request:async()=>{calls++;throw Object.assign(Error('no access'),{status:429});},storage});
 await assert.rejects(flow.signup('one@example.test','short','https://example.test'),/от 6 до 128/);
 assert.equal(calls,0);
 await assert.rejects(flow.signup('one@example.test','long long password','https://example.test'),/попыток/);
 assert.equal(calls,1);assert.equal(storage.size(),0);
 assert.equal(await flow.complete('sample-code'),false);
});
