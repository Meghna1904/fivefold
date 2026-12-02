import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, balances, blank, bucketSavings, cycleWindow, dayAdd, defaults, liveBudget, occurrences, suggestedPayday, summary, today } from '../server/finance.mjs';
import { outstanding, splitExpense } from '../server/shared.mjs';

const date=today();
const next=dayAdd(date,30);
const rupees=n=>n*100;
function setup(start=date,payday=next){
  const state=apply(blank(),{type:'onboard',name:'Test user',day:1,salary:rupees(26000),essential:0,
    opening:0,savings:rupees(5600),envelopes:defaults});
  return apply(state,{type:'salary',date:start,nextPayday:payday,amount:rupees(26000),account:state.accounts[0].id});
}
function addBill(state,name,amount,category='Utilities'){
  return apply(state,{type:'bill',name,amount:rupees(amount),category,envelope:'live',unit:'once',interval:1,
    start:date,account:state.accounts[0].id});
}

test('salary dates handle early deposits, late deposits, month-end and legacy periods',()=>{
  assert.equal(suggestedPayday('2026-11-30',1),'2027-01-01');
  assert.equal(suggestedPayday('2026-12-03',1),'2027-01-01');
  assert.equal(suggestedPayday('2027-01-31',31),'2027-02-28');
  assert.equal(suggestedPayday('2028-01-31',31),'2028-02-29');
  const state=setup(dayAdd(date,-31),dayAdd(date,-1));
  assert.equal(cycleWindow(state,dayAdd(date,-10)).remainingDays,9);
  assert.equal(cycleWindow(state).remainingDays,0);
  assert.throws(()=>apply(state,{type:'salary',date,nextPayday:dayAdd(date,1),amount:rupees(26000),account:state.accounts[0].id}),/two days/);
  const refreshed=apply(state,{type:'salary',date,nextPayday:next,amount:rupees(26000),account:state.accounts[0].id});
  assert.equal(refreshed.cycles.length,2);
  assert.equal(refreshed.cycles[0].nextPayday,dayAdd(date,-1));
  assert.equal(cycleWindow(refreshed).remainingDays,30);
  assert.throws(()=>apply(refreshed,{type:'salary',date,nextPayday:next,amount:rupees(26000),account:state.accounts[0].id}),/already recorded/);
  const legacy=structuredClone(refreshed);
  delete legacy.cycles[1].nextPayday;
  assert.equal(cycleWindow(legacy).next,suggestedPayday(date,1));
});
test('the 30-day Live scenario produces Rs 4,155 and Rs 138.50 automatically',()=>{
  let s=setup();
  assert.equal(liveBudget(s).remainingDays,30);
  assert.ok(liveBudget(s).daily>0);
  s=addBill(s,'Rent',7000,'Rent');
  s=addBill(s,'WiFi',100);
  s=addBill(s,'Electricity',200);
  s=apply(s,{type:'livePlan',mode:'shared',limits:{transport:rupees(1000),misc:rupees(500)}});
  s=apply(s,{type:'entry',kind:'expense',amount:rupees(45),category:'Food'});
  let budget=liveBudget(s);
  assert.equal(budget.foodRemaining,415500);
  assert.equal(budget.daily,13850);
  assert.equal(budget.weekly,96950);
  assert.equal(budget.fixedReserved,730000);
  const rent=occurrences(s,date).find(b=>b.name==='Rent');
  s=apply(s,{type:'payBill',key:rent.key,amount:rupees(7000),date});
  budget=liveBudget(s);
  assert.equal(budget.fixedPaid,700000);
  assert.equal(budget.fixedReserved,30000);
  assert.equal(budget.foodRemaining,415500);
  const electricity=s.bills.find(b=>b.name==='Electricity');
  s=apply(s,{type:'billAmount',id:electricity.id,amount:rupees(220)});
  assert.equal(liveBudget(s).foodRemaining,413500);
  s=apply(s,{type:'entry',kind:'expense',category:'Groceries',amount:rupees(35)});
  assert.equal(liveBudget(s).foodRemaining,410000);
  assert.equal(liveBudget(s,dayAdd(date,1)).remainingDays,29);
  assert.equal(liveBudget(s,dayAdd(date,1)).daily,Math.floor(410000/29));
  s=apply(s,{type:'archiveBill',id:electricity.id});
  assert.equal(liveBudget(s).foodRemaining,432000);
  s=apply(s,{type:'archiveBill',id:rent.id});
  assert.equal(liveBudget(s).fixedPaid,700000);
  assert.equal(occurrences(s,date).some(b=>b.id===rent.id),false);
  assert.equal(s.entries.find(entry=>entry.billKey===rent.key).amount,700000);
});
test('earmarks keep cash balances, real transfers move cash, and assignments cannot overlap',()=>{
  let s=setup();
  const [bank,savings]=s.accounts;
  const actual=summary(s);
  assert.equal(actual.saved,560000);
  assert.equal(bucketSavings(s,'grow').contributions,0);
  s=apply(s,{type:'saving',bucket:'grow',method:'setAside',amount:rupees(1000),account:bank.id});
  assert.equal(balances(s)[bank.id],actual.liquid);
  assert.equal(summary(s).saved,660000);
  assert.throws(()=>apply(s,{type:'saving',bucket:'protect',method:'setAside',amount:rupees(26000),account:bank.id}),/too little/);
  s=apply(s,{type:'saving',bucket:'protect',method:'transfer',amount:rupees(500),account:bank.id,to:savings.id});
  assert.equal(balances(s)[bank.id],2550000);
  assert.equal(balances(s)[savings.id],610000);
  assert.equal(summary(s).saved,710000);
  assert.equal(summary(s).expenses,0);
  assert.equal(bucketSavings(s,'grow').contributions,100000);
  assert.equal(bucketSavings(s,'protect').value,50000);
  assert.throws(()=>apply(s,{type:'saving',bucket:'grow',method:'release',amount:rupees(1200),account:bank.id}),/not enough/);
  s=apply(s,{type:'saving',bucket:'grow',method:'release',amount:rupees(500),account:bank.id});
  assert.equal(bucketSavings(s,'grow').value,50000);
  assert.equal(balances(s)[bank.id],2550000);
});
test('People splits track personal costs, cash and partial repayments independently',()=>{
  let s=setup();
  for(const name of ['Riya','Sam']) s=apply(s,{type:'contact',name});
  const [riya,sam]=s.contacts;
  s=apply(s,{type:'sharedExpense',amount:rupees(900),category:'Food',description:'Dinner',payer:'self',participants:['self',riya.id,sam.id],split:'equal'});
  const [dinner]=s.sharedExpenses;
  assert.deepEqual(splitExpense(1000,['self','a','b'],null),{self:334,a:333,b:333});
  assert.equal(summary(s).expenses,30000);
  assert.equal(summary(s).liquid,2510000);
  assert.equal(liveBudget(s).foodSpent,30000);
  s=apply(s,{type:'settlement',amount:rupees(100),expense:dinner.id,person:riya.id});
  assert.equal(outstanding(s).find(row=>row.person===riya.id).remaining,20000);
  assert.equal(summary(s).liquid,2520000);
  assert.equal(summary(s).income,2600000);
  assert.throws(()=>apply(s,{type:'settlement',amount:rupees(201),expense:dinner.id,person:riya.id}),/exceeds/);
  s=apply(s,{type:'settlement',amount:rupees(200),expense:dinner.id,person:riya.id});
  assert.equal(outstanding(s).find(row=>row.person===riya.id).remaining,0);
  const action={type:'sharedExpense',amount:rupees(100),category:'Groceries',payer:sam.id,participants:['self',sam.id],split:'custom'};
  assert.throws(()=>apply(s,{...action,shares:{self:5000,[sam.id]:4000}}),/exactly/);
  s=apply(s,{...action,shares:{self:3500,[sam.id]:6500}});
  assert.equal(summary(s).expenses,33500);
  assert.equal(summary(s).payables,3500);
  assert.equal(summary(s).liquid,2540000);
  s=apply(s,{type:'settlement',amount:3500,expense:s.sharedExpenses[1].id,person:sam.id});
  assert.equal(summary(s).payables,0);
  assert.equal(summary(s).liquid,2536500);
  assert.equal(summary(s).expenses,33500);
  assert.equal(summary(s).income,2600000);
});
test('dashboard cash uses exactly the same dated balance records as Accounts',()=>{
  let s=setup();
  s=apply(s,{type:'account',kind:'Cash',name:'Cash',opening:rupees(1000)});
  s=apply(s,{type:'entry',kind:'expense',amount:rupees(150),category:'Food'});
  const totals=balances(s,date);
  const actual=s.accounts.filter(a=>['Bank','Cash'].includes(a.type)).reduce((sum,a)=>sum+totals[a.id],0);
  assert.equal(summary(s,date).liquid,actual);
  assert.equal(actual,2685000);
  assert.ok(summary(s,date).safe<=summary(s,date).enjoy);
});
