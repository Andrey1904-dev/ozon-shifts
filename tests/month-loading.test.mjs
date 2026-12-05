import test from 'node:test';
import assert from 'node:assert/strict';
import {TODAY} from '../dist/model.mjs';

test('slow month, network failure, stale response, retry and logout keep totals and CSV safe',async()=>{
  const fields=new Map();
  function element(){return {textContent:'',hidden:false,disabled:false,open:false,dataset:{},addEventListener(){},setAttribute(){},append(){},before(){},closest:element,querySelector:element,querySelectorAll:()=>[],replaceChildren(...children){this.children=children;},close(){this.open=false;}};}
  const get=id=>{if(!fields.has(id))fields.set(id,element());return fields.get(id);};
  const storage=new Map([['ozon-shifts.cloud.v1',JSON.stringify({user:{id:'test'},access_token:'test',expires_at:Date.now()/1000+3600})]]);
  globalThis.sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  globalThis.document={getElementById:get,createElement:element,createDocumentFragment:element,body:element(),addEventListener(){}};
  globalThis.window={addEventListener(){},setInterval(){}};
  globalThis.location=new URL('https://ozon.example.test/');
  const pending=[];
  globalThis.fetch=(url)=>new Promise((resolve,reject)=>pending.push({url,resolve,reject}));
  const tick=()=>new Promise(r=>setImmediate(r));
  const answer=(requests,day=TODAY())=>requests.forEach(x=>x.resolve(new Response(JSON.stringify(x.url.includes('oz_settings')?[{mode:'manual',anchor:null,on_days:2,off_days:2}]:[{day,status:'done'}]))));
  try{
    await import('../dist/app.mjs');await tick();
    assert.equal(get('gateStatus').textContent,'Загрузка…');assert.equal(get('logoutBtn').hidden,false);assert.equal(get('export').disabled,true);
    answer(pending.splice(0));await tick();
    assert.equal(get('forecast').textContent.includes('2'),true);assert.equal(get('export').disabled,false);
    get('next').onclick();await tick();
    assert.equal(get('forecast').textContent,'Загрузка…');assert.equal(get('earned').textContent,'Загрузка…');assert.equal(get('export').disabled,true);
    assert.equal(get('days').children.length,0);get('export').onclick();
    const stale=pending.splice(0);
    get('next').onclick();await tick();
    const failing=pending.splice(0);failing[0].reject(new TypeError('Network unavailable'));failing[1].resolve(new Response('[]'));await tick();
    assert.equal(get('forecast').textContent,'Не удалось загрузить');assert.equal(get('export').disabled,true);
    answer(stale);await tick();assert.equal(get('forecast').textContent,'Не удалось загрузить');assert.equal(get('export').disabled,true);
    assert.equal(get('retryMonth').hidden,false);
    get('retryMonth').onclick();await tick();
    const retry=pending.splice(0);
    assert.equal(retry.find(x=>x.url.includes('oz_shifts')).url,failing.find(x=>x.url.includes('oz_shifts')).url);
    answer(retry);await tick();
    assert.equal(get('retryMonth').hidden,true);
    get('current').onclick();await tick();answer(pending.splice(0));await tick();
    assert.equal(get('export').disabled,false);assert.equal(get('earned').textContent.includes('2'),true);
    get('next').onclick();await tick();const beforeLogout=pending.splice(0);
    const logout=get('logoutBtn').onclick();await tick();
    assert.equal(get('privateView').hidden,true);assert.equal(get('export').disabled,true);
    answer(beforeLogout);pending.splice(0).forEach(x=>x.resolve(new Response(null,{status:204})));await logout;await tick();
    assert.equal(get('privateView').hidden,true);assert.equal(get('forecast').textContent,'');
  }finally{for(const key of ['document','window','location','sessionStorage'])delete globalThis[key];}
});
