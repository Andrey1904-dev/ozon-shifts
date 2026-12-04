import test from 'node:test';
import assert from 'node:assert/strict';
import {latestRequest,watchCalendar} from '../dist/calendar-refresh.mjs';

function deferred(){
  let resolve,reject;
  const promise=new Promise((res,rej)=>{resolve=res;reject=rej;});
  return {promise,resolve,reject};
}

test('a read started before an edit cannot undo the post-save calendar',async()=>{
  const requests=latestRequest(), sums=[];
  const apply=sum=>sums.push(sum);
  const old=deferred();
  const oldLoad=requests.run(()=>old.promise,apply,assert.fail);
  requests.invalidate();
  old.resolve(0);
  await oldLoad;
  assert.deepEqual(sums,[]);
  await requests.run(()=>2000,apply,assert.fail);
  assert.deepEqual(sums,[2000]);
});

test('out-of-order responses cannot replace a newer snapshot or error state',async()=>{
  const requests=latestRequest(), applied=[], errors=[];
  const apply=value=>applied.push(value), report=error=>errors.push(error);
  const old=deferred(), rejected=deferred();
  const oldLoad=requests.run(()=>old.promise,apply,report);
  const rejectedLoad=requests.run(()=>rejected.promise,apply,report);
  await requests.run(()=>2000,apply,report);
  old.resolve(0);
  rejected.reject(new Error('stale'));
  await Promise.all([oldLoad,rejectedLoad]);
  assert.deepEqual(applied,[2000]);
  assert.deepEqual(errors,[]);
});

test('background reads refresh on return and every 30 seconds, without overlapping',async()=>{
  const hooks={};
  const document={visibilityState:'hidden',addEventListener:(event,fn)=>{hooks[event]=fn;}};
  const window={
    addEventListener:(event,fn)=>{hooks[event]=fn;},
    setInterval:(fn,delay)=>{assert.equal(delay,30000);hooks.poll=fn;}
  };
  let allowed=true, calls=0;
  const first=deferred();
  watchCalendar(document,window,()=>allowed,()=>{
    calls++;
    if(calls===1)return first.promise;
  });
  await hooks.poll();
  document.visibilityState='visible';
  const refresh=hooks.visibilitychange();
  await hooks.focus();
  assert.equal(calls,1);
  first.resolve();
  await refresh;
  await hooks.poll();
  await hooks.focus();
  allowed=false;
  await hooks.poll();
  assert.equal(calls,3);
});
