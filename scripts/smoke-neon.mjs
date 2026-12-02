import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { loadServerEnv } from '../server/env.mjs';
import { defaults, today } from '../server/finance.mjs';

loadServerEnv();
assert.ok(process.env.DATABASE_URL,'DATABASE_URL is required for the Neon smoke test.');
const sql=neon(process.env.DATABASE_URL);
const email='fivefold-smoke-'+randomUUID()+'@example.invalid';
const password=randomUUID();
const server=spawn(process.execPath,['server/index.mjs'],{
  env:{...process.env,HOST:'127.0.0.1',PORT:'0'},
  stdio:['ignore','pipe','inherit']
});
const lines=createInterface({input:server.stdout});
let registrationAttempted=false;
try{
  let origin;
  const started=AbortSignal.timeout(30000);
  for await(const line of linesWithTimeout(lines,started)){
    console.log(line);
    const match=line.match(/^Fivefold is running at (http:\/\/127\.0\.0\.1:\d+)$/);
    if(match){origin=match[1];break;}
  }
  assert.ok(origin,'Fivefold exited before starting.');
  const home=await fetch(origin,{signal:AbortSignal.timeout(15000)});
  assert.equal(home.status,200,'Production frontend returned an error.');
  assert.match(await home.text(),/Fivefold/);
  console.log('GET / → 200 (production frontend)');

  let cookie='';
  async function call(path,method='GET',body,expected=200){
    const response=await fetch(origin+path,{
      method,headers:{origin,cookie,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    });
    assert.equal(response.status,expected,method+' '+path);
    const session=response.headers.get('set-cookie');
    if(session) cookie=session.split(';')[0];
    return response.json();
  }
  await call('/api/ledger','GET',undefined,401);
  registrationAttempted=true;
  await call('/api/register','POST',{email,password});
  assert.equal((await call('/api/session')).authenticated,true);
  assert.equal((await call('/api/ledger')).revision,0);
  console.log('Registration, authenticated session, and empty ledger verified');

  const {state}=await call('/api/ledger','POST',{revision:0,action:{
    type:'onboard',name:'Fivefold smoke check',day:1,salary:0,essential:0,opening:0,envelopes:defaults
  }});
  await call('/api/ledger','POST',{revision:1,action:{
    type:'entry',kind:'expense',account:state.accounts[0].id,description:'Smoke check expense',
    category:'Food',envelope:'live',amount:12345,date:today()
  }});
  await call('/api/ledger','POST',{revision:1,action:{type:'theme',theme:'dark'}},409);
  await call('/api/logout','POST',{});
  await call('/api/ledger','GET',undefined,401);
  await call('/api/login','POST',{email,password});
  const saved=await call('/api/ledger');
  assert.equal(saved.revision,2);
  assert.equal(saved.state.entries[0]?.amount,12345);
  const [stored]=await sql`SELECT l.revision,l.payload FROM fivefold.ledgers l
    JOIN fivefold.users u ON u.id=l.owner WHERE u.email=${email}`;
  assert.equal(stored.revision,2);
  assert.equal(stored.payload.entries[0].amount,12345);
  console.log('Ledger write, stale revision rejection, logout, re-login and Postgres read-back verified');
}finally{
  lines.close();
  server.kill();
  if(registrationAttempted){
    await sql.transaction([
      sql`DELETE FROM fivefold.ledgers WHERE owner IN (SELECT id FROM fivefold.users WHERE email=${email})`,
      sql`DELETE FROM fivefold.users WHERE email=${email}`
    ]);
    console.log('Smoke-test records removed');
  }
}

async function* linesWithTimeout(reader,signal){
  const abort=()=>reader.close();
  signal.addEventListener('abort',abort,{once:true});
  try{
    yield* reader;
    signal.throwIfAborted();
  }finally{
    signal.removeEventListener('abort',abort);
  }
}
