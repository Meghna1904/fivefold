import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, balances, billOverview, blank, bucketSavings, dayAdd, defaults, liveBudget, occurrences, summary, today } from '../server/finance.mjs';

function setup(withSalary=true){
  const date=today();
  const start=dayAdd(date,-15);
  const day=Number(dayAdd(date,10).slice(8));
  let s=apply(blank(),{type:'onboard',name:'Tester',day,salary:200000,essential:0,opening:0,savings:0,envelopes:defaults});
  if(withSalary) s=apply(s,{type:'salary',amount:200000,account:s.accounts[0].id,date:start});
  return s;
}
function foodPlan(s,mode='shared'){
  return apply(s,{type:'livePlan',mode,limits:{transport:10000,toiletries:0,misc:0,groceries:12000}});
}
function expense(s,category,amount,extra={}){
  return apply(s,{type:'entry',kind:'expense',category,envelope:'live',description:category||'Account transfer',account:s.accounts[0].id,amount,date:today(),...extra});
}
function bill(s,amount,extra={}){
  return apply(s,{type:'bill',name:'Utility bill',amount,start:today(),unit:'once',interval:1,category:'Utilities',envelope:'live',account:s.accounts[0].id,...extra});
}

test('food allowance is provisional before optional reservations and waits only for a funded period',()=>{
  assert.equal(liveBudget(setup()).daily,10000);
  assert.equal(liveBudget(setup()).provisional,true);
  assert.equal(liveBudget(foodPlan(setup(false))).daily,null);
  const planned=liveBudget(foodPlan(setup()));
  assert.equal(planned.daily,9000);
  assert.equal(planned.weekly,63000);
});
test('fixed bill estimate updates and actual payment replaces the reservation',()=>{
  let s=bill(foodPlan(setup()),30000);
  let budget=liveBudget(s);
  assert.equal(budget.fixedReserved,30000);
  assert.equal(budget.foodRemaining,60000);
  assert.equal(occurrences(s,dayAdd(today(),90)).length,1);
  s=apply(s,{type:'billAmount',id:s.bills[0].id,amount:35000});
  assert.equal(liveBudget(s).foodRemaining,55000);
  s=apply(s,{type:'payBill',key:occurrences(s)[0].key,amount:32000,date:today()});
  budget=liveBudget(s);
  assert.equal(budget.fixedReserved,0);
  assert.equal(budget.fixedPaid,32000);
  assert.equal(budget.foodRemaining,58000);
  assert.equal(balances(s)[s.accounts[0].id],168000);
  s=apply(s,{type:'editBillPayment',id:s.entries.at(-1).id,amount:33000,date:today()});
  assert.equal(liveBudget(s).foodRemaining,57000);
  s=apply(s,{type:'undoBillPayment',id:s.entries.at(-1).id});
  assert.equal(liveBudget(s).fixedReserved,35000);
  assert.equal(liveBudget(s).fixedPaid,0);
});
test('flexible essentials consume their reserve first and food responds to entry changes',()=>{
  let s=foodPlan(setup());
  s=expense(s,'Transport',4000);
  assert.equal(liveBudget(s).flexibleReserved,6000);
  assert.equal(liveBudget(s).foodRemaining,90000);
  s=expense(s,'Transport',8000);
  s=expense(s,'Food',3000);
  s=expense(s,'Groceries',6000);
  assert.equal(liveBudget(s).foodRemaining,79000);
  const grocery=s.entries.at(-1).id;
  s=expense(s,'Groceries',7000,{id:grocery});
  assert.equal(liveBudget(s).foodRemaining,78000);
  s=apply(s,{type:'deleteEntry',id:grocery});
  assert.equal(liveBudget(s).foodRemaining,85000);
  s=foodPlan(s,'separate');
  assert.equal(liveBudget(s).foodRemaining,73000);
  s=expense(s,'Groceries',6000);
  assert.equal(liveBudget(s).foodRemaining,73000);
  s=expense(s,'Groceries',7000);
  assert.equal(liveBudget(s).foodRemaining,72000);
});
test('linked payments reuse the existing posting and unlink without deleting it',()=>{
  let s=bill(foodPlan(setup()),30000);
  s=expense(s,'Utilities',29000,{envelope:'enjoy'});
  const entry=s.entries.at(-1).id;
  const key=occurrences(s)[0].key;
  s=apply(s,{type:'payBill',key,entry});
  assert.equal(s.entries.length,2);
  assert.equal(liveBudget(s).fixedPaid,29000);
  assert.equal(liveBudget(s).fixedReserved,0);
  assert.throws(()=>apply(s,{type:'payBill',key,entry}),/already paid/);
  s=apply(s,{type:'undoBillPayment',id:entry});
  assert.equal(s.entries.length,2);
  assert.equal(s.entries.at(-1).envelope,'enjoy');
  assert.equal(liveBudget(s).fixedReserved,30000);
});
test('shortfalls stop the allowance and payday, new cycles and allocation changes recompute it',()=>{
  let s=foodPlan(setup());
  const date=today();
  assert.equal(liveBudget(s,dayAdd(date,1)).daily,10000);
  s=bill(s,95000);
  assert.equal(liveBudget(s).shortfall,5000);
  assert.equal(liveBudget(s).weekly,0);
  const envelopes=structuredClone(defaults);
  envelopes[0].pct=60;
  envelopes[1].pct=10;
  s=apply(s,{type:'budget',envelopes,current:true});
  assert.equal(liveBudget(s).foodRemaining,15000);
  s=apply(s,{type:'salary',amount:300000,account:s.accounts[0].id,date});
  assert.equal(liveBudget(s).activeAllocation,180000);
  assert.equal(liveBudget(s).foodRemaining,75000);
});
test('unpaid learning bills and the configured food plan reduce safe-to-spend',()=>{
  let s=foodPlan(setup());
  s=bill(s,8000,{category:'Courses',envelope:'learn'});
  const budget=summary(s);
  assert.equal(budget.essentials,100000);
  assert.equal(budget.otherBillTotal,8000);
  assert.equal(budget.safe,20000);
});
test('a recurring bill reserves only due occurrences and weekly food stays within the balance',()=>{
  let s=foodPlan(setup());
  const date=today();
  s=bill(s,18000,{unit:'week',start:dayAdd(date,5)});
  assert.equal(occurrences(s,dayAdd(date,30)).length,4);
  assert.equal(liveBudget(s).fixedReserved,18000);
  const nearPayday=liveBudget(s,dayAdd(date,8));
  assert.equal(nearPayday.remainingDays,2);
  assert.equal(nearPayday.weekly,nearPayday.foodRemaining);
});
test('the bill list shows one month, with overdue dates separate and future dates intact',()=>{
  const state=blank();
  state.bills=[
    {id:'rent',envelope:'live',start:'2026-11-01',unit:'month',interval:1},
    {id:'internet',envelope:'live',start:'2027-01-31',unit:'month',interval:1}
  ];
  const december=billOverview(state,'live','2026-12-01');
  assert.deepEqual(december.upcoming.map(bill=>bill.date),['2026-12-01']);
  assert.deepEqual(december.overdue.map(bill=>bill.date),['2026-11-01']);
  assert.ok(occurrences(state,'2027-02-01').some(bill=>bill.key==='rent/2027-02-01'));
  assert.deepEqual(billOverview(state,'live','2027-01-31').upcoming.map(bill=>bill.key),['internet/2027-01-31','rent/2027-02-01']);
});
test('separate linked savings accounts account for contributions, withdrawals and earmarked goals',()=>{
  let s=setup();
  for(const name of ['Growth savings','Emergency savings']) s=apply(s,{type:'account',kind:'Savings',name,opening:0});
  const [bank,grow,protect]=s.accounts;
  s=apply(s,{type:'savingsSetup',bucket:'grow',account:grow.id});
  assert.throws(()=>apply(s,{type:'savingsSetup',bucket:'protect',account:grow.id}),/already assigned/);
  s=apply(s,{type:'savingsSetup',bucket:'protect',account:protect.id,target:50000});
  s=expense(s,'',50000,{kind:'transfer',account:bank.id,to:grow.id});
  s=expense(s,'',20000,{kind:'transfer',account:bank.id,to:protect.id});
  s=expense(s,'',5000,{kind:'transfer',account:protect.id,to:bank.id});
  assert.equal(bucketSavings(s,'grow').contributions,50000);
  assert.equal(bucketSavings(s,'protect').value,15000);
  assert.equal(bucketSavings(s,'protect').withdrawals[0].amount,5000);
  s=apply(s,{type:'bucketItem',bucket:'grow',name:'Goal',target:80000,saved:45000});
  assert.throws(()=>apply(s,{type:'bucketItem',bucket:'grow',name:'Other goal',target:80000,saved:10000}),/not enough unassigned/);
  s=apply(s,{type:'bucketItem',bucket:'learn',name:'Course',target:9000});
  s=apply(s,{type:'bucketItem',bucket:'learn',id:s.buckets.learn.items[0].id,toggle:true});
  assert.equal(s.buckets.learn.items[0].done,true);
  assert.equal(balances(s)[grow.id],50000);
});
