import { createLocalApi } from '../server/local-api.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, today } from '../server/finance.mjs';

test('local sign-in and personal ledger work together', {timeout:15000}, async t=>{
  const {api,close}=createLocalApi(':memory:');
  t.after(close);
  const url='https://fivefold.test';
  let cookie='';
  async function call(path,body){
    return api(new Request(url+path,{method:body?'POST':'GET',headers:{cookie,origin:url,'Content-Type':'application/json'},body:body&&JSON.stringify(body)}));
  }
  assert.equal((await call('/api/ledger')).status,401);
  const register=await call('/api/register',{email:'tester@example.com',password:'A local test password'});
  assert.equal(register.status,200);
  cookie=register.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await call('/api/session')).json()).authenticated,true);
  const fresh = await (await call('/api/ledger')).json();
  assert.equal(fresh.revision,0);
  assert.equal(fresh.state.profile,null);
  for(const collection of ['accounts','entries','bills','cycles','moves']) assert.deepEqual(fresh.state[collection],[]);
  const opening={type:'onboard',name:'Aarav',day:1,salary:6500000,essential:1800000,opening:100000,savings:200000,envelopes:defaults};
  let {state,revision}=await (await call('/api/ledger',{revision:0,action:opening})).json();
  assert.equal(state.profile.name,'Aarav');
  const account=state.accounts[0].id;
  ({state,revision}=await (await call('/api/ledger',{revision,action:{type:'salary',account,amount:6500000,date:today()}})).json());
  assert.equal(state.cycles.length,1);
  const expense={type:'entry',kind:'expense',account,description:'Groceries',amount:125000,category:'Groceries',envelope:'live',date:today()};
  assert.equal((await call('/api/ledger',{revision,action:expense})).status,200);
  const saved=await (await call('/api/ledger')).json();
  assert.equal(saved.state.entries[1].amount,125000);
  assert.equal((await call('/api/logout',{})).status,200);
  assert.equal((await call('/api/ledger')).status,401);
  const login=await call('/api/login',{email:'tester@example.com',password:'A local test password'});
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await call('/api/ledger')).json()).revision,3);
  const plan=await call('/api/ledger',{revision:3,action:{type:'livePlan',mode:'separate',limits:{groceries:90000}}});
  assert.equal(plan.status,200);
  const updated=await (await call('/api/ledger')).json();
  assert.equal(updated.state.buckets.live.limits.groceries,90000);
  assert.equal(updated.state.entries[1].amount,125000);
});
