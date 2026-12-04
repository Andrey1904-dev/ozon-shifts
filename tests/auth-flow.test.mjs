import test from 'node:test';
import assert from 'node:assert/strict';
import {authFlow,loginAddress} from '../dist/auth-flow.mjs';

test('normalizes valid logins and rejects invalid ones',()=>{
  assert.equal(loginAddress(' Andrey '),loginAddress('andrey'));
  for(const login of ['ab','a b','Андрей','a'.repeat(33)])assert.throws(()=>loginAddress(login));
  assert.equal(loginAddress('A_9'),'a_9@ozon-shifts.example.com');
});

test('signup rejects five characters and accepts a session for six',async()=>{
  const requests=[],sessions=[];
  const flow=authFlow({request:async(path,config)=>{
    requests.push([path,config.body]);return 'session';
  },accept:value=>sessions.push(value)});
  await assert.rejects(flow.signup('Andrey','12345'),/от 6/);
  assert.equal(requests.length,0);
  await flow.signup(' Andrey ','123456');
  assert.deepEqual(requests,[['/auth/v1/signup',{email:loginAddress('andrey'),password:'123456'}]]);
  assert.deepEqual(sessions,['session']);
});

test('duplicate signup reports a taken login and never accepts a session',async()=>{
  const flow=authFlow({request:async()=>{throw Object.assign(Error(),{code:'user_already_exists'});},accept:assert.fail});
  await assert.rejects(flow.signup('Andrey','123456'),/логин уже занят/);
});
