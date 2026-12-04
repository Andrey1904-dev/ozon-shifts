import test from 'node:test';
import assert from 'node:assert/strict';
import {monthDays,dayStatus,valid,summary,shiftMonth,defaults,validCycleLength} from '../dist/model.mjs';
const config={...defaults(),anchor:'2026-12-01'};
test('2/2 begins from first selected date, crosses month and keeps a two-day rhythm',()=>{
  assert.equal(dayStatus('2026-11-30',config,{}),'none');
  assert.deepEqual(monthDays('2026-12').slice(0,8).map(d=>dayStatus(d,config,{})),['plan','plan','off','off','plan','plan','off','off']);
  assert.equal(dayStatus('2027-01-01',config,{}),'off');
  assert.equal(shiftMonth('2026-12',1),'2027-01');
});
test('marking a shift earned is separate from changing plan or overriding a day off',()=>{
  const base=summary('2026-12',config,{});
  assert.equal(base.earned,0);
  assert.equal(base.planned,32000);
  const x=summary('2026-12',config,{'2026-12-01':'done','2026-12-02':'off','2026-12-03':'done','2026-12-04':'plan'});
  assert.deepEqual(x,{earned:4000,planned:34000,worked:2,remaining:15});
});
test('manual and custom schedules and leap days',()=>{
 assert.equal(valid('2026-02-29'),false);
 assert.equal(valid('2028-02-29'),true);
 assert.equal(monthDays('2028-02').length,29);
 const manual={...config,mode:'manual'};
 assert.equal(dayStatus('2026-12-01',manual,{'2026-12-01':'done'}),'done');
 assert.equal(dayStatus('2026-12-01',manual,{}),'none');
 const custom={...config,on:5,off:2};
 assert.deepEqual(monthDays('2026-12').slice(4,8).map(d=>dayStatus(d,custom,{})),['plan','off','off','plan']);
});

test('custom cycle accepts only integer lengths from 1 to 31',()=>{
  for(const value of [1,2,31])assert.equal(validCycleLength(value),true);
  for(const value of [NaN,'',0,1.5,-1,32,'2'])assert.equal(validCycleLength(value),false);
});
