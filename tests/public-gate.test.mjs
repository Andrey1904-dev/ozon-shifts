import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudEnabled} from '../dist/cloud.mjs';
import {readFile} from 'node:fs/promises';

test('anonymous first paint has only the gate and never reads legacy local shifts',async()=>{
  const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
  assert.match(html,/<div id="privateView" hidden>/);
  assert.match(html,/id="settingsBtn" hidden/);
  const fields=new Map();
  function getElementById(id){
    if(!fields.has(id))fields.set(id,{textContent:'stale private value',addEventListener(){},querySelectorAll:()=>[],replaceChildren(){this.cleared=true;}});
    return fields.get(id);
  }
  const element=()=>({querySelector:()=>({}),append(){},before(){}});
  fields.set('export',{closest:element});
  globalThis.document={getElementById,createElement:element,body:element(),addEventListener(){}};
  globalThis.window={addEventListener(){},setInterval(){}};
  globalThis.location=new URL('https://ozon.example.test/');
  globalThis.sessionStorage={getItem:()=>null};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('Guest must never read legacy calendar');}});
  try{
    await import('../dist/app.mjs');
    assert.equal(fields.get('publicGate').hidden,false);
    assert.equal(fields.get('privateView').hidden,true);
    assert.equal(fields.get('settingsBtn').hidden,true);
    assert.equal(fields.get('authButtons').hidden,!cloudEnabled);
    assert.equal(fields.get('earned').textContent,'');
    assert.equal(fields.get('forecast').textContent,'');
    assert.equal(fields.get('days').cleared,true);
    assert.equal(await fields.get('export').onclick(),undefined);
  }finally{for(const key of ['document','localStorage','window','location','sessionStorage'])delete globalThis[key];}
});
