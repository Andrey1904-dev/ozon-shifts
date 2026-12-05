import test from 'node:test';
import assert from 'node:assert/strict';
import {lines,textFor,runReminders,localTime} from '../supabase/functions/ozon-shifts/reminders.mjs';

test('365 unique complete reminders match the review file; cycle restarts at 366',async()=>{
  assert.equal(lines.length,365);
  assert.equal(new Set(lines).size,365);
  assert.equal(textFor(0,'2026-12-05'),textFor(365,'2026-12-05'));
  assert.match(textFor(0,'2026-12-05'),/Завтра смена/);
  const {readFile}=await import('node:fs/promises');
  const doc=await readFile(new URL('../docs/napominaniya-365.txt',import.meta.url),'utf8');
  assert.equal(doc.trimEnd(),lines.map((l,i)=>(i+1)+'. '+l).join('\n'));
});
test('15:00 UTC means 20:00 in Yekaterinburg, including year boundary',()=>{
  assert.deepEqual(localTime(new Date('2026-12-31T15:00:00Z')),{hour:20,minutes:0,tomorrow:'2027-01-01'});
});
test('tomorrow gate respects cycle, manual override and no duplicate on concurrent runs',async()=>{
  const roster=[1,2,3,4,5].map(i=>({user_id:String(i),tg_user_id:i})), log=new Set(), sent=[];
  const base={mode:'cycle',anchor:'2026-12-01',on:2,off:2}, day='2026-12-05';
  const d={
    day,list:async o=>roster.slice(o,o+2),
    lookup:async id=>({config:id==='4'?{...base,mode:'manual'}:id==='3'?{...base,anchor:'2026-12-02'}:base,overrides:id==='2'?{[day]:'off'}:id==='3'?{[day]:'plan'}:id==='5'?{[day]:'done'}:{}}),
    claim:async (id,shift)=>{const k=id+shift;if(log.has(k))return null;log.add(k);return 0;},
    send:async(id,text)=>sent.push([id,text])
  };
  await Promise.all([runReminders(d),runReminders(d)]);
  assert.deepEqual(sent.map(([id])=>id).sort(),[1,3]);
});
test('lookup failure is reported and an ambiguous send is never retried automatically',async()=>{
  const log=new Set(), calls=[], issues=[];
  const d={day:'2026-12-05',
    list:async o=>o?[]:[{user_id:'1',tg_user_id:1},{user_id:'2',tg_user_id:2}],
    lookup:async id=>{if(id==='1')throw Error('Network');return {config:{mode:'manual'},overrides:{'2026-12-05':'plan'}};},
    claim:async id=>{if(log.has(id))return null;log.add(id);return 0;},
    send:async id=>{calls.push(id);throw Error('Uncertain');},
    report:()=>issues.push(true)};
  assert.deepEqual(await runReminders(d),{sent:0,failed:2});
  assert.deepEqual(await runReminders(d),{sent:0,failed:1});
  assert.deepEqual(calls,[2]);assert.equal(issues.length,3);
});

test('an earlier calendar snapshot cannot force a send after the final claim declines',async()=>{
  let claims=0;
  const result=await runReminders({
    day:'2026-12-05',
    list:async offset=>offset?[]:[{user_id:'u',tg_user_id:7}],
    lookup:async()=>({config:{mode:'manual'},overrides:{'2026-12-05':'plan'}}),
    claim:async()=>{claims++;return null;},
    send:()=>assert.fail('an unclaimed reminder must not be sent')
  });
  assert.equal(claims,1);
  assert.deepEqual(result,{sent:0,failed:0});
});

test('a concurrent run cannot duplicate a 429 retry; changes during retry_after cancel it',async()=>{
  for(const change of ['none','day-off','disabled']){
    const day='2026-12-05';
    let claimed=false,allowed=true,planned=true,calls=0,waits=[];
    let release,waiting;
    const sleeping=new Promise(resolve=>{release=resolve;});
    const started=new Promise(resolve=>{waiting=resolve;});
    const options={
      day,list:async o=>o?[]:[{user_id:'u',tg_user_id:7}],
      lookup:async()=>({config:{mode:'manual'},overrides:{[day]:planned?'plan':'off'}}),
      stillLinked:async()=>allowed,
      claim:async()=>{if(claimed)return null;claimed=true;return 0;},
      wait:async ms=>{waits.push(ms);waiting();await sleeping;},
      send:async()=>{if(++calls===1)throw Object.assign(Error('Rate limit'),{retryAfter:3});}
    };
    const first=runReminders(options);
    await started;
    assert.equal(calls,1);
    assert.deepEqual(await runReminders(options),{sent:0,failed:0});
    if(change==='day-off')planned=false;
    if(change==='disabled')allowed=false;
    release();
    assert.deepEqual(await first,{sent:change==='none'?1:0,failed:0});
    assert.equal(calls,change==='none'?2:1);
    assert.deepEqual(waits,[3000]);
  }
});

test('429 retry is bounded by one repeat and the request delay budget',async()=>{
  for(const [retryAfter,expected] of [[1,2],[60,1]]){
    let calls=0;
    const day='2026-12-05';
    const result=await runReminders({
      day,list:async o=>o?[]:[{user_id:'u',tg_user_id:7}],
      lookup:async()=>({config:{mode:'manual'},overrides:{[day]:'plan'}}),
      stillLinked:async()=>true,claim:async()=>0,wait:async()=>{},
      send:async()=>{calls++;throw Object.assign(Error('Rate limit'),{retryAfter});}
    });
    assert.equal(calls,expected);
    assert.deepEqual(result,{sent:0,failed:1});
  }
});
