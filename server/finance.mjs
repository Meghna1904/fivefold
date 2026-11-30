export const defaults = [
  { id:'live', name:'Live', pct:50, rollover:'confirm', categories:['Rent','Groceries','Food','Transport','Utilities','Health','Household'] },
  { id:'grow', name:'Grow', pct:20, rollover:'carry', categories:['Savings','Investments'] },
  { id:'protect', name:'Protect', pct:10, rollover:'carry', categories:['Emergency'] },
  { id:'learn', name:'Learn', pct:10, rollover:'carry', categories:['Books','Courses','Education'] },
  { id:'enjoy', name:'Enjoy', pct:10, rollover:'carry', categories:['Dining','Shopping','Entertainment','Travel','Gifts'] }
];
export const incomeTypes = ['Bonus','Freelance','Gift','Interest','Reimbursement','Other income'];
export const accountTypes = ['Bank','Savings','Cash','Credit card','Investment'];
const additionalCategories = {live:['Food','Groceries','Toiletries'], learn:['Certifications'], enjoy:['Hobbies']};
/** @param {{envelopes: {categories:string[], id:string}[]}} state */
export function categoryOptions(state) {
  const options=state.envelopes.flatMap(e=>e.categories.map(category=>({category,id:e.id})));
  for(const [id,categories] of Object.entries(additionalCategories)){
    for(const category of categories){
      if(!options.some(option=>option.category.toLowerCase()===category.toLowerCase())) options.push({category,id});
    }
  }
  return options;
}
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const days = (from,to) => Math.round((Date.parse(to)-Date.parse(from))/86400000);
export function dayAdd(date, count) {
  return new Date(Date.parse(date)+count*86400000).toISOString().slice(0,10);
}
export function monthAdd(date, count, preferred = Number(date.slice(8))) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth()+count);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(preferred,lastDay));
  return d.toISOString().slice(0,10);
}
export function payday(date, day) {
  const thisMonth = monthAdd(date,0,day);
  return thisMonth >= date ? thisMonth : monthAdd(date,1,day);
}
export function paise(input) {
  const s = String(input).trim();
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) throw new Error('Enter an amount with up to two decimal places.');
  const [rupees,cents=''] = s.split('.');
  return Number(rupees)*100+Number(cents.padEnd(2,'0'));
}
export function allocate(amount, envelopes) {
  const shares = envelopes.map((e,index) => ({index, id:e.id, base:Math.floor(amount*e.pct/100), remainder:amount*e.pct%100}));
  const left = amount - shares.reduce((sum,s)=>sum+s.base,0);
  [...shares].sort((a,b)=>b.remainder-a.remainder||a.index-b.index).slice(0,left).forEach(s=>s.base++);
  return Object.fromEntries(shares.map(s=>[s.id,s.base]));
}
export const blank = () => ({profile:null, envelopes:structuredClone(defaults), accounts:[], entries:[], cycles:[], moves:[], bills:[], theme:'light'});
const id = () => crypto.randomUUID();
const sum = (rows, amount) => rows.reduce((total,row)=>total+amount(row),0);
export const orderedCycles = state => [...state.cycles].sort((a,b)=>a.start.localeCompare(b.start));
export function cycleFor(state,date=today()) {
  return orderedCycles(state).filter(c=>c.start<=date).at(-1);
}
export function cycleEntries(state, cycle, end=today()) {
  if (!cycle) return [];
  const next = orderedCycles(state).find(c=>c.start>cycle.start);
  const envelopes=new Map(state.bills.map(b=>[b.id,b.envelope]));
  return state.entries.filter(t=>t.date>=cycle.start&&t.date<=end&&(!next||t.date<next.start)).map(t=>{
    const envelope=t.billKey&&envelopes.get(t.billKey.split('/')[0]);
    return envelope&&envelope!==t.envelope?{...t,envelope}:t;
  });
}
export function balances(state,date=today()) {
  const result = Object.fromEntries(state.accounts.map(a=>[a.id,a.opening]));
  for(const t of state.entries){
    if(t.date>date) continue;
    if(t.type==='transfer'){
      result[t.account]-=t.amount;
      result[t.to]+=t.amount;
    } else result[t.account]+=t.type==='expense' ? -t.amount : t.amount;
  }
  return result;
}
export function envelopeTotals(state,cycle,date=today()){
  const entries=cycleEntries(state,cycle,date);
  return (cycle?.envelopes??state.envelopes).map(e=>{
    const used=sum(entries.filter(t=>t.envelope===e.id),t=>t.type==='expense'?t.amount:t.type==='refund'?-t.amount:0);
    const moved=sum(state.moves.filter(m=>m.cycle===cycle?.id),m=>m.to===e.id?m.amount:m.from===e.id?-m.amount:0);
    const planned=cycle?.allocations[e.id]??0;
    const carried=cycle?.carry[e.id]??0;
    return {...e,used,planned,carried,moved,remaining:planned+carried+moved-used};
  });
}
export function occurrenceDate(bill,index){
  const offset=index*bill.interval;
  return bill.unit==='week'?dayAdd(bill.start,offset*7):monthAdd(bill.start,offset*(bill.unit==='year'?12:1));
}
export function occurrences(state, until=dayAdd(today(),31)){
  const out=[];
  const payments=new Map(state.entries.filter(t=>t.billKey).map(t=>[t.billKey,t]));
  for(const bill of state.bills){
    for(let i=0;i<12000;i++){
      const date=occurrenceDate(bill,i);
      if(date>until||(bill.end&&date>bill.end)) break;
      const key=bill.id+'/'+date;
      const payment=payments.get(key);
      if(!bill.paused||payment) out.push({...bill,date,key,payment});
      if(bill.unit==='once') break;
    }
  }
  return out.sort((a,b)=>a.date.localeCompare(b.date));
}
export const flexibleGroups=['transport','toiletries','misc','groceries'];
const expenseAmount=t=>t.type==='expense'?t.amount:t.type==='refund'?-t.amount:0;
export function cycleWindow(state,date=today()){
  const cycle=cycleFor(state,date);
  const next=payday(cycle?.start===date?dayAdd(date,1):date,state.profile?.day??1);
  return {cycle,next,remainingDays:Math.max(1,days(date,next))};
}
export function liveGroup(category){
  if(/grocer/i.test(category)) return 'groceries';
  if(/food|meal|dining|takeout|takeaway|restaurant/i.test(category)) return 'food';
  if(/transport|commut|fuel/i.test(category)) return 'transport';
  if(/toiletr|hygiene/i.test(category)) return 'toiletries';
  return 'misc';
}
export function liveBudget(state,date=today()){
  const {cycle,next,remainingDays}=cycleWindow(state,date);
  const live=envelopeTotals(state,cycle,date).find(e=>e.id==='live');
  const plan=state.buckets?.live;
  const entries=cycleEntries(state,cycle,date);
  const bills=occurrences(state,next).filter(b=>b.envelope==='live'&&(!b.payment||b.payment.date>date));
  const fixedPaid=sum(entries.filter(t=>t.envelope==='live'&&t.billKey),expenseAmount);
  const fixedReserved=sum(bills,b=>b.amount);
  const spending={food:0,groceries:0,transport:0,toiletries:0,misc:0};
  for(const entry of entries){
    if(entry.envelope==='live'&&!entry.billKey) spending[liveGroup(entry.category)]+=expenseAmount(entry);
  }
  const groups=flexibleGroups.filter(group=>group!=='groceries'||plan?.mode==='separate').map(group=>{
    const spent=spending[group];
    const limit=plan?.limits[group]??0;
    const reserved=limit?Math.max(0,limit-spent):0;
    return {group,spent,limit,reserved};
  });
  const flexibleReserved=sum(groups,g=>g.reserved);
  const available=live.remaining-fixedReserved-flexibleReserved;
  const foodSpent=spending.food+(plan?.mode==='separate'?0:spending.groceries);
  const foodRemaining=cycle&&plan?Math.max(0,available):null;
  const daily=foodRemaining===null?null:Math.floor(foodRemaining/remainingDays);
  return {
    cycle,next,remainingDays,plan,groups,bills,fixedPaid,fixedReserved,flexibleReserved,
    activeAllocation:live.planned+live.carried+live.moved,
    flexibleBudget:live.remaining-fixedReserved,
    foodSpent,foodRemaining,daily,weekly:daily===null?null:Math.min(foodRemaining,daily*7),
    shortfall:cycle?Math.max(0,-available):0
  };
}
export function bucketSavings(state,key,date=today()){
  const {cycle}=cycleWindow(state,date);
  const linked=state.accounts.find(a=>a.id===state.buckets?.[key]?.account);
  const value=linked?balances(state,date)[linked.id]:0;
  const entries=linked?cycleEntries(state,cycle,date):[];
  const contributions=sum(entries.filter(t=>t.type==='transfer'&&t.to===linked?.id),t=>t.amount);
  const withdrawals=linked?state.entries.filter(t=>t.date<=date&&t.account===linked.id&&(t.type==='transfer'||t.type==='expense')):[];
  return {linked,value,contributions,withdrawals};
}
export function summary(state,date=today()){
  const {cycle,next,remainingDays}=cycleWindow(state,date);
  const entries=cycleEntries(state,cycle,date);
  const totals=envelopeTotals(state,cycle,date);
  const value=balances(state,date);
  const liquid=sum(state.accounts.filter(a=>a.type==='Bank'||a.type==='Cash'),a=>value[a.id]);
  const saved=sum(state.accounts.filter(a=>a.type==='Savings'),a=>value[a.id]);
  const debt=sum(state.accounts.filter(a=>a.type==='Credit card'),a=>Math.max(0,-value[a.id]));
  const live=liveBudget(state,date);
  const billTotal=live.fixedReserved;
  const essentials=Math.max(billTotal+live.flexibleReserved+(live.foodRemaining??0),Math.ceil((state.profile?.essential??0)*remainingDays/30));
  const growthAccount=state.accounts.find(a=>a.id===state.buckets?.grow?.account&&a.type==='Investment');
  const netInvested=growthAccount?sum(entries.filter(t=>t.type==='transfer'),t=>{
    const otherAccount=t.to===growthAccount.id?t.account:t.account===growthAccount.id?t.to:null;
    const otherType=state.accounts.find(a=>a.id===otherAccount)?.type;
    if(!['Bank','Cash','Savings'].includes(otherType)) return 0;
    return t.to===growthAccount.id?t.amount:-t.amount;
  }):0;
  const funded=Math.max(0,saved-(cycle?.savedAtStart??saved)+netInvested);
  const protectedBudget=Math.max(0,sum(totals.filter(e=>e.id==='grow'||e.id==='protect'),e=>e.planned+e.moved-e.used)-funded);
  const otherBills=occurrences(state,next).filter(b=>b.envelope!=='live'&&(!b.payment||b.payment.date>date));
  const otherBillTotal=sum(otherBills,b=>b.amount);
  const available=liquid-debt-essentials-protectedBudget-otherBillTotal;
  const discretionary=sum(totals.filter(e=>e.id==='learn'||e.id==='enjoy'),e=>Math.max(0,e.remaining-sum(otherBills.filter(b=>b.envelope===e.id),b=>b.amount)));
  return {cycle,totals,next,remainingDays,liquid,saved,debt,billTotal,essentials,protectedBudget,otherBillTotal,available,live,
    safe:Math.max(0,Math.min(available,discretionary)),
    income:sum(entries.filter(t=>t.type==='income'||t.type==='salary'),t=>t.amount),
    expenses:sum(entries,t=>t.type==='expense'?t.amount:t.type==='refund'?-t.amount:0)
  };
}
const requireThat = (valid,message) => { if(!valid) throw new Error(message); };
const clean = (raw,max=100) => { requireThat(typeof raw==='string'&&raw.trim().length>0&&raw.trim().length<=max,'Enter a valid name or description.'); return raw.trim(); };
const recordDate = (value, future=false) => {
  requireThat(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='1900-01-01'&&value<='2199-12-31'&&Number.isFinite(Date.parse(value))&&dayAdd(value,0)===value,'Choose a valid date.');
  requireThat(future||value<=today(),'Choose today or an earlier date.');
  return value;
};
const money = (n, zero=false) => { requireThat(Number.isSafeInteger(n)&&n>=(zero?0:1)&&n<=999999999999,'Enter a valid amount.');return n; };
const account = (s,key) => {const a=s.accounts.find(x=>x.id===key);requireThat(a,'Choose an account.');return a;};
const envelope = (s,key) => {const e=s.envelopes.find(x=>x.id===key);requireThat(e,'Choose a budget envelope.');return e;};
function config(rows){
  requireThat(Array.isArray(rows)&&rows.length===5,'Five budget envelopes are required.');
  const result=defaults.map(d=>{
    const row=rows.find(r=>r.id===d.id);
    requireThat(row&&Number.isInteger(row.pct)&&row.pct>=0&&row.pct<=100,'Allocations must be whole percentages.');
    requireThat(['carry','none','confirm'].includes(row.rollover),'Choose a rollover rule.');
    requireThat(Array.isArray(row.categories)&&row.categories.length<=30,'Enter up to 30 categories per envelope.');
    return {id:d.id,name:clean(row.name,30),pct:row.pct,rollover:row.rollover,categories:[...new Set(row.categories.map(c=>clean(c,40)))]};
  });
  requireThat(sum(result,e=>e.pct)===100,'Envelope allocations must total 100%.');
  requireThat(new Set(result.flatMap(e=>e.categories).map(c=>c.toLowerCase())).size===result.flatMap(e=>e.categories).length,'Give each category a unique name.');
  return result;
}
function profile(values){
  requireThat(Number.isInteger(values.day)&&values.day>=1&&values.day<=31,'Choose a salary day from 1 to 31.');
  return {name:clean(values.name,60),day:values.day,salary:money(values.salary,true),essential:money(values.essential,true)};
}
function posting(s,c){
  requireThat(['expense','income','refund','transfer','adjustment'].includes(c.kind),'Choose a transaction type.');
  const source=account(s,c.account);
  const t={id:id(),type:c.kind,account:source.id,amount:money(c.amount),date:recordDate(c.date),description:clean(c.description),category:'',envelope:null,notes:String(c.notes??'').trim().slice(0,500),need:c.need==='Want'?'Want':'Need'};
  if(c.kind==='transfer'){t.to=account(s,c.to).id;requireThat(t.to!==t.account,'Choose a different destination account.');}
  if(c.kind==='adjustment'&&c.direction==='decrease') t.amount=-t.amount;
  if(c.kind==='expense'||c.kind==='refund'){
    t.category=clean(c.category,40);
    requireThat(categoryOptions(s).some(option=>option.category===t.category),'Choose a category.');
    t.envelope=envelope(s,c.envelope).id;
  }
  if(c.kind==='income'){requireThat(incomeTypes.includes(c.category),'Choose an income source.');t.category=c.category;}
  return t;
}
export function apply(state,c){
  requireThat(c&&typeof c==='object','Invalid request.');
  const s=structuredClone(state);
  if(c.type==='onboard'){
    requireThat(!s.profile,'Your workspace is already set up.');
    s.profile=profile(c);
    s.envelopes=config(c.envelopes);
    s.accounts.push({id:id(),name:clean(c.accountName||'Salary account'),type:'Bank',opening:money(c.opening,true)});
    if(c.savings) s.accounts.push({id:id(),name:'Savings account',type:'Savings',opening:money(c.savings)});
    return s;
  }
  requireThat(s.profile,'Set up your workspace first.');
  switch(c.type){
    case 'profile': s.profile=profile(c); break;
    case 'theme': requireThat(['light','dark'].includes(c.theme),'Choose a theme.'); s.theme=c.theme; break;
    case 'account': {
      requireThat(accountTypes.includes(c.kind),'Choose an account type.');
      const existing=c.id?account(s,c.id):null;
      const a={id:existing?.id??id(),name:clean(c.name),type:c.kind,opening:money(c.opening,true)*(c.kind==='Credit card'?-1:1)};
      if(existing){
        requireThat(existing.type===a.type&&existing.opening===a.opening,'Use a balance adjustment to reconcile an existing account.');
        Object.assign(existing,a);
      } else s.accounts.push(a);
      break;
    }
    case 'entry': {
      const t=posting(s,c);
      if(c.id){
        const old=s.entries.find(e=>e.id===c.id);
        requireThat(old&&old.type!=='salary'&&!old.billKey,'This entry is linked to a salary or bill.');
        s.entries=s.entries.map(e=>e.id===c.id?{...t,id:e.id}:e);
      } else s.entries.push(t);
      break;
    }
    case 'deleteEntry': {
      const old=s.entries.find(e=>e.id===c.id);
      requireThat(old&&old.type!=='salary','Salary records are linked to their cycles.');
      s.entries=s.entries.filter(e=>e.id!==c.id);
      break;
    }
    case 'salary': {
      const amount=money(c.amount);
      const start=recordDate(c.date);
      const a=account(s,c.account);
      requireThat(a.type==='Bank'||a.type==='Cash','Choose a bank or cash account for salary.');
      const last=orderedCycles(s).at(-1);
      requireThat(!last||start>last.start,'Choose a date after the latest confirmed salary.');
      const carry={};
      if(last){
        for(const e of envelopeTotals(s,last,dayAdd(start,-1))){
          if(e.rollover==='carry') carry[e.id]=(carry[e.id]??0)+Math.max(0,e.remaining);
          if(e.rollover==='confirm'&&c.rollToGrow) carry.grow=(carry.grow??0)+Math.max(0,e.remaining);
        }
      }
      const startBalances=balances(s,dayAdd(start,-1));
      const cycle={id:id(),start,amount,envelopes:structuredClone(s.envelopes),allocations:allocate(amount,s.envelopes),carry,savedAtStart:sum(s.accounts.filter(a=>a.type==='Savings'),a=>startBalances[a.id])};
      s.entries.push({id:id(),type:'salary',account:a.id,amount,date:start,description:'Salary credit',category:'Salary',envelope:null});
      s.cycles.push(cycle);
      break;
    }
    case 'budget': {
      s.envelopes=config(c.envelopes);
      const cycle=c.current?cycleFor(s):null;
      if(cycle){
        cycle.envelopes=structuredClone(s.envelopes);
        cycle.allocations=allocate(cycle.amount,s.envelopes);
      }
      break;
    }
    case 'move': {
      const cycle=cycleFor(s);
      requireThat(cycle,'Confirm a salary before moving budget.');
      const amount=money(c.amount);
      const from=envelope(s,c.from).id;
      const to=envelope(s,c.to).id;
      requireThat(from!==to,'Choose two different envelopes.');
      requireThat(envelopeTotals(s,cycle).find(e=>e.id===from).remaining>=amount,'There is too little budget left in that envelope.');
      s.moves.push({id:id(),cycle:cycle.id,from,to,amount,date:today()});
      break;
    }
    case 'bill': {
      requireThat(['once','week','month','year'].includes(c.unit)&&Number.isInteger(c.interval)&&c.interval>=1&&c.interval<=52,'Enter a valid repeat interval.');
      const start=recordDate(c.start,true);
      const end=c.unit==='once'?start:c.end?recordDate(c.end,true):null;
      requireThat(!end||end>=start,'End date must follow the start date.');
      const e=envelope(s,c.envelope);
      requireThat(categoryOptions(s).some(option=>option.id===e.id&&option.category===c.category),'Choose a category for the bill.');
      s.bills.push({id:id(),name:clean(c.name),amount:money(c.amount),start,end,unit:c.unit,interval:c.interval,envelope:e.id,category:c.category,account:account(s,c.account).id,paused:false});
      break;
    }
    case 'billAmount': {
      const bill=s.bills.find(b=>b.id===c.id);
      requireThat(bill,'This bill is unavailable.');
      bill.amount=money(c.amount);
      break;
    }
    case 'pauseBill': {
      const bill=s.bills.find(b=>b.id===c.id);
      requireThat(bill,'This bill is unavailable.');
      bill.paused=!bill.paused;
      break;
    }
    case 'payBill': {
      const horizon=typeof c.key==='string'?recordDate(c.key.split('/')[1],true):today();
      const due=occurrences(s,horizon).find(b=>b.key===c.key);
      requireThat(due&&!due.payment,'This bill is already paid or unavailable.');
      if(c.entry){
        const t=s.entries.find(t=>t.id===c.entry);
        requireThat(t&&t.type==='expense'&&!t.billKey&&t.account===due.account&&t.category===due.category,'Choose an unlinked matching expense.');
        t.billKey=due.key;
        t.billPreviousEnvelope=t.envelope;
        t.envelope=due.envelope;
      } else {
        s.entries.push({id:id(),type:'expense',account:due.account,amount:money(c.amount),date:recordDate(c.date),description:due.name,category:due.category,envelope:due.envelope,billKey:due.key,billCreated:true,need:'Need'});
      }
      break;
    }
    case 'editBillPayment': {
      const payment=s.entries.find(t=>t.id===c.id&&t.type==='expense'&&t.billKey);
      requireThat(payment,'This payment is unavailable.');
      payment.amount=money(c.amount);
      payment.date=recordDate(c.date);
      break;
    }
    case 'undoBillPayment': {
      const payment=s.entries.find(t=>t.id===c.id&&t.type==='expense'&&t.billKey);
      requireThat(payment,'This payment is unavailable.');
      if(payment.billCreated) s.entries=s.entries.filter(t=>t.id!==payment.id);
      else {
        if('billPreviousEnvelope' in payment) payment.envelope=payment.billPreviousEnvelope;
        delete payment.billKey;
        delete payment.billPreviousEnvelope;
      }
      break;
    }
    case 'livePlan': {
      requireThat(['shared','separate'].includes(c.mode),'Choose how to budget for groceries.');
      s.buckets??={};
      s.buckets.live={mode:c.mode,limits:Object.fromEntries(flexibleGroups.map(group=>[group,money(c.limits?.[group]??0,true)]))};
      break;
    }
    case 'savingsSetup': {
      requireThat(['grow','protect'].includes(c.bucket),'Choose a savings envelope.');
      const linked=c.account?account(s,c.account):null;
      requireThat(!linked||linked.type==='Savings'||c.bucket==='grow'&&linked.type==='Investment','Choose an eligible savings account.');
      const other=c.bucket==='grow'?'protect':'grow';
      requireThat(!linked||linked.id!==s.buckets?.[other]?.account,'This account is already assigned to another envelope.');
      s.buckets??={};
      s.buckets[c.bucket]={...s.buckets[c.bucket],account:linked?.id??null,target:c.bucket==='protect'?money(c.target??0,true):0};
      break;
    }
    case 'bucketItem': {
      requireThat(['grow','learn','enjoy'].includes(c.bucket),'Choose an envelope.');
      s.buckets??={};
      s.buckets[c.bucket]??={};
      const items=(s.buckets[c.bucket].items??=[]);
      const existing=c.id?items.find(item=>item.id===c.id):undefined;
      requireThat(!c.id||existing,'This item is unavailable.');
      if(c.remove){
        requireThat(existing,'This item is unavailable.');
        s.buckets[c.bucket].items=items.filter(item=>item.id!==existing.id);
      } else if(c.toggle&&c.bucket!=='grow'){
        requireThat(existing,'This item is unavailable.');
        existing.done=!existing.done;
      } else {
        requireThat(items.length<100||existing,'This list is full.');
        const target=money(c.target,c.bucket!=='grow');
        const saved=c.bucket==='grow'?money(c.saved??0,true):0;
        if(c.bucket==='grow'){
          requireThat(saved<=target,'Set aside an amount no larger than the goal target.');
          const budget=bucketSavings(s,'grow');
          const others=sum(items.filter(item=>item!==existing),item=>item.saved);
          const oldSaved=existing?.saved??0;
          requireThat(saved<=oldSaved||others+saved<=budget.value,'There is not enough unassigned money in your linked savings account.');
        }
        const item={id:existing?.id??id(),name:clean(c.name),target,saved,done:existing?.done??false};
        if(existing) Object.assign(existing,item);
        else items.push(item);
      }
      break;
    }
    default: throw new Error('This action is unavailable.');
  }
  return s;
}
