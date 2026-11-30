import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, allocate, balances, blank, cycleFor, defaults, dayAdd, envelopeTotals, monthAdd, occurrences, paise, payday, summary, today } from '../server/finance.mjs';
import { ledger } from '../server/api.mjs';

function setup(){
  let state=apply(blank(),{type:'onboard',name:'Tester',day:31,salary:6000000,essential:0,opening:200000,savings:100000,envelopes:defaults});
  state=apply(state,{type:'account',kind:'Credit card',name:'Card',opening:0});
  return state;
}
function post(state, values){
  return apply(state,{type:'entry',kind:'expense',category:'Food',envelope:'live',description:'Lunch',account:state.accounts[0].id,amount:10000,date:today(),...values});
}
function salary(state,start=today(),extra={}){
  return apply(state,{type:'salary',amount:6000000,date:start,account:state.accounts[0].id,...extra});
}
test('allocation preserves every paise and rejects invalid percentages',()=>{
  assert.equal(paise('1500.07'),150007);
  assert.throws(()=>paise('1.001'));
  for(let n=0;n<1001;n++) assert.equal(Object.values(allocate(n,defaults)).reduce((a,b)=>a+b,0),n);
  const broken=structuredClone(defaults);
  broken[0].pct=49;
  assert.throws(()=>apply(setup(),{type:'budget',envelopes:broken}),/100%/);
});
test('salary stays expected until confirmed, with IST calendar day clamping',()=>{
  let s=setup();
  assert.equal(summary(s).income,0);
  assert.equal(summary(s).safe,0);
  s=salary(s);
  assert.equal(summary(s).income,6000000);
  assert.throws(()=>salary(s),/latest confirmed salary/);
  assert.equal(monthAdd('2028-01-31',1),'2028-02-29');
  assert.equal(payday('2027-02-21',31),'2027-02-28');
});
test('credit repayment is a transfer and refunds restore cash and envelope budget',()=>{
  let s=salary(setup());
  const [bank,,card]=s.accounts;
  s=post(s,{account:card.id});
  assert.equal(balances(s)[card.id],-10000);
  s=post(s,{kind:'transfer',to:card.id});
  assert.equal(balances(s)[card.id],0);
  assert.equal(balances(s)[bank.id],6190000);
  assert.equal(summary(s).expenses,10000);
  s=post(s,{kind:'refund',account:card.id,amount:4000});
  assert.equal(summary(s).expenses,6000);
  assert.equal(envelopeTotals(s,cycleFor(s))[0].used,6000);
  assert.equal(balances(s)[card.id],4000);
});
test('savings transfers affect actual savings but not income',()=>{
  let s=salary(setup());
  s=post(s,{kind:'transfer',to:s.accounts[1].id,amount:150000});
  const totals=summary(s);
  assert.equal(totals.income,6000000);
  assert.equal(totals.expenses,0);
  assert.equal(totals.saved,250000);
  assert.equal(totals.protectedBudget,1650000);
});
test('budget snapshots survive updates and confirmed rollovers are counted once',()=>{
  const first=dayAdd(today(),-40), second=dayAdd(today(),-5);
  let s=salary(setup(),first);
  s=post(s,{date:dayAdd(second,-1)});
  const change=structuredClone(defaults);
  change[0].pct=45;
  change[1].pct=25;
  s=apply(s,{type:'budget',envelopes:change});
  s=salary(s,second,{rollToGrow:true});
  assert.equal(cycleFor(s,dayAdd(second,-1)).envelopes[0].pct,50);
  assert.equal(cycleFor(s,second).envelopes[0].pct,45);
  assert.equal(envelopeTotals(s,cycleFor(s,first))[0].used,10000);
  assert.equal(cycleFor(s).carry.grow,4190000);
  assert.equal(cycleFor(s).carry.learn,600000);
  assert.equal(cycleFor(s).carry.live,undefined);
  s=apply(s,{type:'move',from:'enjoy',to:'learn',amount:20000});
  assert.equal(envelopeTotals(s,cycleFor(s)).find(e=>e.id==='learn').moved,20000);
});
test('recurring payment can link an expense and a due date cannot be paid twice',()=>{
  let s=salary(setup());
  const day=today();
  s=apply(s,{type:'bill',name:'Food delivery plan',amount:12300,start:day,end:day,unit:'month',interval:1,account:s.accounts[0].id,category:'Food',envelope:'live'});
  const bill=occurrences(s,day)[0];
  assert.equal(summary(s).expenses,0);
  assert.equal(summary(s).billTotal,12300);
  s=post(s,{amount:13000});
  s=apply(s,{type:'payBill',key:bill.key,entry:s.entries.at(-1).id});
  assert.equal(summary(s).expenses,13000);
  assert.throws(()=>apply(s,{type:'payBill',key:bill.key,amount:12300,date:day}),/already paid/);
  assert.equal(occurrences(s,day)[0].payment.amount,13000);
});
test('ledger requires a verified owner, origin and current revision',async()=>{
  const db=new Map();
  const storage={read:owner=>db.get(owner),write:(owner,revision,payload,prev)=>{
    if((db.get(owner)?.revision??0)!==prev) return false;
    db.set(owner,{revision,payload});return true;
  }};
  const url='https://fivefold.test/api/ledger';
  const command={revision:0,action:{type:'onboard',name:'A',day:1,salary:0,essential:0,opening:0,envelopes:defaults}};
  const save=(origin='https://fivefold.test')=>new Request(url,{method:'POST',headers:{origin},body:JSON.stringify(command)});
  assert.equal((await ledger(new Request(url),null,storage)).status,401);
  assert.equal((await ledger(save('https://elsewhere.test'),'alice',storage)).status,403);
  assert.equal((await ledger(save(),'alice',storage)).status,200);
  assert.equal((await ledger(save(),'alice',storage)).status,409);
  const bob=await (await ledger(new Request(url),'bob',storage)).json();
  assert.equal(bob.state.profile,null);
});
