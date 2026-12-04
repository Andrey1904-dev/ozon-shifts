import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptSession, cloudEnabled, cloudLogout, cloudMonth, getSession} from '../dist/cloud.mjs';

test('a refresh in flight cannot restore an account after logout', {skip:!cloudEnabled}, async()=>{
  const storage=new Map();
  const originalFetch=globalThis.fetch;
  globalThis.sessionStorage={
    getItem:key=>storage.get(key),
    setItem:(key,value)=>storage.set(key,value),
    removeItem:key=>storage.delete(key)
  };
  let release;
  const refresh=new Promise(resolve=>{release=resolve;});
  let refreshRequests=0;
  globalThis.fetch=async target=>{
    if(target.includes('grant_type=refresh_token')){refreshRequests++;return refresh;}
    if(target.includes('/logout'))return new Response(null,{status:204});
    throw Error('A stale request reached the data endpoint');
  };
  try{
    const fixture={user:{id:'fixture',email_confirmed_at:'2026-12-01'},access_token:'original',refresh_token:'fixture',expires_in:1};
    acceptSession({...fixture});
    const pending=cloudMonth('2026-12','2026-12-01','2026-12-31');
    await cloudLogout();
    assert.equal(getSession(),null);
    release(Response.json({...fixture,access_token:'updated',expires_in:3600}));
    await assert.rejects(pending,/Сессия уже сменилась/);
    assert.equal(refreshRequests,1);
    assert.equal(getSession(),null);
  }finally{
    globalThis.fetch=originalFetch;
    delete globalThis.sessionStorage;
  }
});
