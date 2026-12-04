import test from 'node:test';
import assert from 'node:assert/strict';
import {handle,equalSecret} from '../supabase/functions/ozon-shifts/bot.mjs';
const message=(text,id=7,type='private')=>({message:{chat:{id,type},from:{id},text}});
const click=data=>({callback_query:{data,id:'cb',from:{id:7},message:{chat:{id:7,type:'private'}}}});
function harness(){
 const sent=[],state={},calls=[];
 let paired=false;
 const deps={today:()=> '2026-12-04',send:async(id,text,k)=>sent.push([id,text,k]),answer:async()=>{},
 db:{pair:async (hash,id)=>{calls.push(['pair',hash,id]);paired=true;return true;},user:async id=>paired&&id===7?'u':null,
 month:async()=>({config:{mode:'cycle',anchor:'2026-12-01',on:2,off:2},overrides:state}),set:async (id,day,status)=>{calls.push([id,day,status]);if(status==='auto')delete state[day];else state[day]=status;},unlink:async()=>{paired=false;}}};
 return {sent,state,calls,run:x=>handle(x,deps)};
}
test('only private linked accounts can read; pairing hashes the link code',async()=>{
 const h=harness();await h.run(message('/month',7,'group'));assert.equal(h.sent.length,0);
 await h.run(message('/month'));assert.match(h.sent.at(-1)[1],/Войди на сайте/);
 const code='a'.repeat(48);await h.run(message('/start '+code));
 assert.equal(h.calls[0][1].length,64);assert.notEqual(h.calls[0][1],code);
 await h.run(message('/month',8));assert.match(h.sent.at(-1)[1],/Войди на сайте/);
 await h.run(message('/unlink'));await h.run(message('/month'));assert.match(h.sent.at(-1)[1],/Войди на сайте/);
});
test('Telegram overwrite is idempotent and supports manual day off, rollback and totals',async()=>{
 const h=harness();await h.run(message('/start '+'a'.repeat(48)));
 await h.run(click('set:done:2026-12-04'));await h.run(click('set:done:2026-12-04'));
 await h.run(message('/month 2026-12'));assert.match(h.sent.at(-1)[1],/Отработано: 1 · 2\s000 ₽/);
 await h.run(click('set:done:2026-12-05'));assert.equal(h.state['2026-12-05'],undefined);
 await h.run(click('set:off:2026-12-04'));assert.equal(h.state['2026-12-04'],'off');
 await h.run(click('set:auto:2026-12-04'));assert.equal(h.state['2026-12-04'],undefined);
 await h.run(message('/calendar'));assert.match(h.sent.at(-1)[1],/Пн · Вт/);
});
test('webhook secret comparison rejects missing or changed values',()=>{
 assert.equal(equalSecret('abc','abc'),true);assert.equal(equalSecret('abd','abc'),false);assert.equal(equalSecret(null,'abc'),false);assert.equal(equalSecret('',''),false);
});
