import { useState } from 'react';
import { ArrowUpRight, CalendarDays, ChevronLeft, CircleAlert, Plus, Utensils } from 'lucide-react';
import { allocate, billOverview, bucketSavings, cycleEntries, expenseAmount, liveBudget, occurrences, paise, summary } from '../server/finance.mjs';
import { amountText, money, shortDate } from './format';
import { Field, Form, moneyFields } from './forms';
import { ExpenseRow, PageTitle, orderedEntries, type Show } from './screens';
import type { Bucket, BucketItem, Commit, Entry, FlexibleGroup, Occurrence, State, Total } from './types';

const groupNames:Record<FlexibleGroup,string>={transport:'Transportation',toiletries:'Toiletries',misc:'Miscellaneous essentials',groceries:'Groceries'};
const details:Record<Bucket,string>={
  live:'Cover your bills and see what is available for food today.',
  grow:'Track what you save and set money aside for longer-term goals.',
  protect:'Keep emergency savings visible and track when you need to use them.',
  learn:'Plan for books, courses, certifications and learning subscriptions.',
  enjoy:'See what you can spend on hobbies, shopping and treats.'
};
type Props={state:State;bucket:Bucket;commit:Commit;show:Show;date:string};
type Stat={label:string;value:number|null};
const numberValue=(form:FormData,key:string)=>paise(String(form.get(key)||'0'));

function Stats({values}:{values:Stat[]}){
  return <dl className="bucket-stats">{values.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value===null?'—':money(value)}</dd></div>)}</dl>;
}
function Entries({state,show,entries,empty}:{state:State;show:Show;entries:Entry[];empty:string}){
  return entries.length?orderedEntries(entries).slice(0,8).map(entry=><ExpenseRow key={entry.id} entry={entry} show={show} state={state} compact/>):<p className="muted bucket-empty">{empty}</p>;
}

function BillList({bills,show,date,through}:{bills:Occurrence[];show:Show;date:string;through?:string}){
  const [expanded,setExpanded]=useState(false);
  if(!bills.length) return <p className="muted bucket-empty">No bills due in the next month.</p>;
  return <div>
    {(expanded?bills:bills.slice(0,5)).map(bill=>{
      const status=bill.payment?'Paid':bill.date<date?'Overdue':bill.date===date?'Due today':through&&bill.date>through?'Upcoming':'Reserved';
      return <div className="bucket-bill" key={bill.key}>
        <span className="icon-chip"><CalendarDays size={16}/></span>
        <span className="row-name"><strong>{bill.name}</strong><small>{shortDate(bill.date)} · {bill.unit==='once'?'One time':bill.unit==='month'&&bill.interval===1?'Monthly':bill.unit==='week'&&bill.interval===1?'Weekly':bill.unit==='year'&&bill.interval===1?'Yearly':'Every '+bill.interval+' '+bill.unit+'s'}</small></span>
        <span className="row-amount"><strong>{money(bill.payment?.amount??bill.amount)}</strong><small className={status==='Overdue'?'late':''}>{status}</small></span>
        <div className="actions bill-actions">
          {!bill.payment&&<button className="text-link" onClick={()=>show('billAmount',bill)} aria-label={'Edit expected amount for '+bill.name}>Edit amount</button>}
          {!bill.payment&&<button className="text-link danger" onClick={()=>show('removeBill',bill)} aria-label={'Remove entire bill '+bill.name}>Remove entire bill</button>}
          <button className="button secondary" onClick={()=>show('pay',bill)}>{bill.payment?'Edit payment':'Mark paid'}</button>
        </div>
      </div>;
    })}
    {bills.length>5&&<button className="text-link" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>{expanded?'Show fewer bills':'Show all '+bills.length+' bills'}</button>}
  </div>;
}
function BucketBillList({state,bucket,date,through,paidFrom,show}:{state:State;bucket:Bucket;date:string;through:string;paidFrom?:string;show:Show}){
  const bills=billOverview(state,bucket,date,paidFrom);
  return <>
    <p className="muted">Due in the next month</p>
    <BillList bills={bills.upcoming} show={show} date={date} through={through}/>
    {!!bills.overdue.length&&<details><summary>Overdue bills ({bills.overdue.length})</summary><BillList bills={bills.overdue} show={show} date={date}/></details>}
    {!!bills.paid.length&&<details><summary>Paid bills ({bills.paid.length})</summary><BillList bills={bills.paid} show={show} date={date}/></details>}
    <BillSchedules state={state} bucket={bucket} show={show}/>
  </>;
}
function BillSchedules({state,bucket,show}:{state:State;bucket:Bucket;show:Show}){
  const schedules=state.bills.filter(bill=>bill.envelope===bucket&&!bill.archived);
  if(!schedules.length) return null;
  return <details><summary>Manage bill schedules</summary>{schedules.map(bill=><div className="ledger-row" key={bill.id}><span className="row-name"><strong>{bill.name}</strong><small>{bill.paused?'Paused':bill.unit==='once'?'One time':'Repeats every '+bill.interval+' '+bill.unit+(bill.interval===1?'':'s')}</small></span><div className="actions"><button className="text-link" onClick={()=>show('billAmount',bill)}>{bill.paused?'Resume or edit':'Manage'}</button><button className="text-link danger" onClick={()=>show('removeBill',bill)} aria-label={'Remove entire bill '+bill.name}>Remove entire bill</button></div></div>)}</details>;
}

function LiveSetup({state,commit}:{state:State;commit:Commit}){
  const plan=state.buckets?.live;
  const [mode,setMode]=useState(plan?.mode??'shared');
  const [inputs,setInputs]=useState<Partial<Record<FlexibleGroup,string>>>(()=>Object.fromEntries(Object.entries(plan?.limits??{}).map(([key,value])=>[key,amountText(value)])));
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [retry,setRetry]=useState<FlexibleGroup|'mode'>();
  const groups=(Object.keys(groupNames) as FlexibleGroup[]).filter(g=>mode==='separate'||g!=='groceries');
  async function save(group:FlexibleGroup|'mode',nextMode=mode){
    try{
      setError('');
      const input=group==='mode'?null:inputs[group]?.trim();
      const amount=input?paise(input):null;
      if(group==='mode'?nextMode===(plan?.mode??'shared'):amount===(plan?.limits[group]??null)) return;
      setStatus('Saving…');
      await commit(group==='mode'?{type:'livePlanPatch',mode:nextMode}:{type:'livePlanPatch',group,amount});
      setStatus('Saved');
    }catch(err){setStatus('');setError((err as Error).message);setRetry(group);}
  }
  return <details><summary>Set aside money for other essentials</summary>
    <div className="form detail-fields">
      <p className="muted">Optional. Amounts save when you leave a field.</p>
      <div className="form-grid">{groups.map(group=><Field title={groupNames[group]+' (₹)'} key={group}><input {...moneyFields} value={inputs[group]??''} onChange={e=>setInputs({...inputs,[group]:e.target.value})} onBlur={()=>void save(group)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></Field>)}</div>
      <Field title="Groceries"><select value={mode} onChange={e=>{const next=e.target.value as typeof mode;setMode(next);void save('mode',next);}}><option value="shared">Together with daily meals</option><option value="separate">Separate grocery and meal budgets</option></select></Field>
      {status&&<small role="status" className="muted">{status}</small>}{error&&<p role="alert" className="error">{error} {retry&&<button type="button" className="text-link" onClick={()=>void save(retry)}>Retry</button>}</p>}
    </div>
  </details>;
}

function LivePage({state,show,commit,date}:Props){
  const live=liveBudget(state,date);
  const actualEntries=cycleEntries(state,live.cycle,date) as Entry[];
  const essentials=(live.cycle?actualEntries:state.entries).filter(t=>t.envelope==='live'&&['expense','refund','shared'].includes(t.type));
  const availableLabel=live.plan?.mode==='separate'?'Daily meals allowance':'Daily food allowance';
  return <>
    <section className="safe-card bucket-hero">
      <div className="safe-content"><div className="safe-label"><Utensils size={18}/>{availableLabel}</div>
        {live.daily===null?<p className="allowance-setup">Confirm your salary on Home to see your allowance.</p>:<><strong>{money(live.daily)}</strong><p>{live.remainingDays?live.remainingDays+' days left in this budget period':'Expected payday has arrived. Confirm your next salary to start a new period.'}</p></>}
      </div>
      <div className="safe-bottom"><span>{live.cycle&&live.provisional?'Estimate. Some other essentials have no reserve yet.':live.cycle?'Based on your current expenses and reserves.':'Your allowance updates as you spend.'}</span><button className="bucket-hero-action" onClick={()=>show('food')}><Plus size={16}/> Add food expense</button></div>
    </section>
    {live.shortfall>0&&<div className="alert" role="status"><CircleAlert size={18}/><span>Essential spending and reservations exceed your Live allocation by {money(live.shortfall)}. There’s no room left for additional food spending in this plan.</span></div>}
    <Stats values={[{label:'Food budget left this period',value:live.foodRemaining},{label:'Weekly food allowance',value:live.weekly},{label:'Total Live allocation',value:live.cycle?live.activeAllocation:null},{label:'Remaining essential budget',value:live.cycle?Math.max(0,live.flexibleBudget):null}]}/>
    <div className="bucket-columns">
      <section className="card detail-panel">
        <div className="section-head"><div><h2>Fixed bills</h2><p>{money(live.fixedPaid)} paid · {money(live.fixedReserved)} reserved</p></div><button className="button secondary" onClick={()=>show('bill',undefined,{bucket:'live'})}><Plus size={16}/> Add bill</button></div>
        <BucketBillList state={state} bucket="live" show={show} date={date} through={live.end>=date?live.end:date} paidFrom={live.cycle?.start}/>
      </section>
      <section className="card detail-panel">
        <h2>Flexible essentials</h2>
        <LiveSetup state={state} commit={commit}/>
        <dl>{live.groups.map(group=><div key={group.group}><dt>{groupNames[group.group as FlexibleGroup]}<small className="bucket-subline">{money(group.spent)} spent{group.limit>0?' of '+money(group.limit):''}</small></dt><dd>{money(group.reserved)} reserved</dd></div>)}<div><dt>Food spending this period</dt><dd>{money(live.foodSpent)}</dd></div></dl>
      </section>
    </div>
    <section className="card list-card bucket-list"><div className="panel-head"><h2>Recent essential expenses</h2><button className="text-link" onClick={()=>show('entry',undefined,{bucket:'live'})}>Add expense</button></div><Entries state={state} show={show} entries={essentials} empty="No essential expenses recorded yet."/></section>
  </>;
}

function SavingsSetup({state,bucket,commit}:{state:State;bucket:'grow'|'protect';commit:Commit}){
  const linked=state.buckets?.[bucket]?.account;
  const target=state.buckets?.protect?.target;
  const [editing,setEditing]=useState(!linked);
  const other=state.buckets?.[bucket==='grow'?'protect':'grow']?.account;
  const accounts=state.accounts.filter(a=>a.id!==other&&(a.type==='Savings'||bucket==='grow'&&a.type==='Investment'));
  if(!editing&&linked) return <button className="button secondary" onClick={()=>setEditing(true)}>Edit {bucket==='protect'?'fund setup':'linked account'}</button>;
  return <Form label="Save setup" onSubmit={async f=>{
    await commit({type:'savingsSetup',bucket,account:f.get('account'),target:bucket==='protect'?numberValue(f,'target'):0});
    setEditing(false);
  }}>
    {accounts.length?<Field title="Linked account"><select name="account" defaultValue={linked??''}><option value="">Choose later</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>:<p className="muted">Add an eligible savings account in <a className="text-link" href="#accounts">Accounts</a> to track actual savings here.</p>}
    {bucket==='protect'&&<Field title="Emergency fund target (₹)"><input {...moneyFields} name="target" defaultValue={target?amountText(target):''}/></Field>}
  </Form>;
}

function Items({items,commit,bucket}:{items:BucketItem[];commit:Commit;bucket:'grow'|'learn'|'enjoy'}){
  const goals=bucket==='grow';
  const [editor,setEditor]=useState<BucketItem|null|undefined>();
  const [error,setError]=useState('');
  const [removing,setRemoving]=useState('');
  async function update(action:Record<string,unknown>){
    try{setError('');await commit({type:'bucketItem',bucket,...action});setRemoving('');}
    catch(err){setError((err as Error).message);}
  }
  return <>
    <div className="section-head"><h2>{goals?'Savings goals':bucket==='learn'?'Course wishlist':'Shopping wishlist'}</h2><button className="button secondary" onClick={()=>setEditor(null)}><Plus size={16}/>{goals?'Add goal':'Add item'}</button></div>
    {editor!==undefined&&<Form key={editor?.id??'new'} label={editor?'Save changes':goals?'Save goal':'Save item'} onSubmit={async f=>{
      await commit({type:'bucketItem',bucket,id:editor?.id,name:f.get('name'),target:numberValue(f,'target'),saved:goals?numberValue(f,'saved'):0});
      setEditor(undefined);
    }}>
      <Field title={goals?'Goal name':bucket==='learn'?'Course name':'Item name'}><input name="name" required maxLength={100} defaultValue={editor?.name}/></Field>
      <div className="form-grid"><Field title={goals?'Target (₹)':'Estimated price (₹, optional)'}><input {...moneyFields} name="target" required={goals} defaultValue={editor?.target?amountText(editor.target):''}/></Field>
      {goals&&<Field title="Set aside from linked balance (₹)"><input {...moneyFields} name="saved" defaultValue={editor?.saved?amountText(editor.saved):''}/></Field>}</div>
      {goals&&<p className="muted">Setting money aside for a goal leaves it in your linked account.</p>}
      <button type="button" className="text-link" onClick={()=>setEditor(undefined)}>Cancel</button>
    </Form>}
    {error&&<p role="alert" className="error">{error}</p>}
    {items.length===0&&editor===undefined&&<p className="muted bucket-empty">{goals?'No savings goals yet.':'Nothing on your wishlist yet.'}</p>}
    <ul className="bucket-items">{items.map(item=><li key={item.id}>
      <div className="section-head"><strong>{item.name}</strong>{goals?<span>{money(item.saved)} of {money(item.target)}</span>:<span>{item.done?'Completed':item.target?money(item.target):'On wishlist'}</span>}</div>
      {goals&&<div className="progress grow" role="progressbar" aria-label={item.name} aria-valuenow={Math.round(item.saved*100/item.target)}><span style={{width:item.saved*100/item.target+'%'}}/></div>}
      <div className="actions">
        <button className="text-link" onClick={()=>{setEditor(item);setRemoving('');}}>Edit</button>
        {!goals&&<button className="text-link" onClick={()=>update({id:item.id,toggle:true})}>{item.done?'Move back to wishlist':'Mark complete'}</button>}
        {removing===item.id?<><button className="text-link danger" onClick={()=>update({id:item.id,remove:true})}>Confirm removal</button><button className="text-link" onClick={()=>setRemoving('')}>Cancel</button></>:<button className="text-link danger" onClick={()=>setRemoving(item.id)}>Remove</button>}
      </div>
    </li>)}</ul>
  </>;
}

function SavingsPage({state,bucket,commit,show,date}:Props&{bucket:'grow'|'protect'}){
  const saved=bucketSavings(state,bucket,date);
  const current=summary(state,date);
  const grow=bucket==='grow';
  const total=(current.totals as Total[]).find(row=>row.id===bucket)!;
  const planned=current.cycle?Math.max(0,total.planned+total.moved):allocate(state.profile?.salary??0,state.envelopes)[bucket];
  const items=state.buckets?.grow?.items??[];
  const earmarked=items.reduce((sum,item)=>sum+item.saved,0);
  const target=state.buckets?.protect?.target??0;
  const essential=state.profile?.essential??0;
  const coverage=essential>0&&saved.linked?Math.max(0,saved.value)/essential:null;
  const withdrawals=(saved.records as import('./types').Saving[]).filter(record=>record.amount<0||record.cashMoved).reverse();
  return <>
    <Stats values={[{label:grow?'Monthly savings target':'Monthly emergency fund target',value:planned},{label:'Added this budget period',value:saved.contributions},{label:'Still to contribute',value:Math.max(0,planned-saved.contributions)},{label:grow?'Accumulated savings':'Emergency fund balance',value:saved.value}]}/>
    {saved.underfunded&&<p className="alert" role="status">An account balance has fallen below the amount you set aside. Review the account before adding more savings.</p>}
    <div className="bucket-columns">
      <section className="card detail-panel"><h2>{grow?'Savings account':'Emergency fund setup'}</h2>
        {saved.linked&&<p className="muted">Linked to {saved.linked.name}.</p>}
        <p className="muted">You can set money aside in your existing account. Opening savings are separate from what you add this period.</p>
        {saved.locations.map(({account,amount}:{account:{id:string;name:string};amount:number})=><p key={account.id} className="muted">{money(amount)} set aside in {account.name}</p>)}
        {grow?<p className="muted">{money(planned*12)} projected over 12 months at this rate.</p>:<div><h3>{essential?((coverage??Math.max(0,saved.value)/essential).toLocaleString('en-IN',{maximumFractionDigits:1})+' months of essentials covered'):'Coverage estimate'}</h3>{!essential&&<p className="muted">Add your monthly essentials estimate in <a className="text-link" href="#settings">Settings</a> to see coverage.</p>}
        {target>0&&<><p>{money(saved.value)} of {money(target)} emergency fund goal</p><div className="progress protect" role="progressbar" aria-label="Emergency fund goal" aria-valuenow={Math.min(100,Math.round(100*saved.value/target))}><span style={{width:Math.min(100,100*saved.value/target)+'%'}}/></div></>}</div>}
        {saved.value>0&&<button className="button secondary" onClick={()=>show('withdraw',undefined,{bucket})}><ArrowUpRight size={17}/> {grow?'Withdraw savings':'Emergency withdrawal'}</button>}
        <details><summary>Optional savings settings</summary><SavingsSetup state={state} bucket={bucket} commit={commit}/></details>
      </section>
      {grow?<section className="card detail-panel">
        {earmarked>0&&earmarked>saved.value&&<p className="error" role="status">Your goals have {money(earmarked-Math.max(0,saved.value))} more set aside than your linked balance can cover.</p>}
        <Items items={items} commit={commit} bucket="grow"/>
      </section>:<section className="card list-card"><div className="panel-head"><h2>Emergency withdrawals</h2></div>{withdrawals.map(record=><div className="ledger-row" key={record.id}><span className="row-name"><strong>{record.method==='release'?'Set-aside released':'Savings moved out'}</strong><small>{shortDate(record.date)}</small></span><strong>{money(record.cashMoved??-record.amount)}</strong></div>)}<Entries state={state} show={show} entries={saved.withdrawals} empty={withdrawals.length?'':'No withdrawals recorded.'}/></section>}
    </div>
  </>;
}

function SpendingPage({state,bucket,show,commit,date}:Props&{bucket:'learn'|'enjoy'}){
  const s=summary(state,date);
  const learning=bucket==='learn';
  const totals=(s.totals as Total[]).find(t=>t.id===bucket)!;
  const bills=occurrences(state,s.billThrough) as Occurrence[];
  const reserved=bills.filter(b=>b.envelope===bucket&&!b.payment).reduce((sum,b)=>sum+b.amount,0);
  const left=Math.max(0,totals.remaining-reserved);
  const spendable=s.safe;
  const todayAllowance=s.dailySafe;
  const entries=(cycleEntries(state,s.cycle,date) as Entry[]).filter(t=>t.envelope===bucket);
  const categories=learning?[['Books',/book/i],['Courses',/course/i],['Certifications',/certif/i]] as const:[['Entertainment',/entertain/i],['Hobby expenses',/hobb/i],['Shopping',/shop/i]] as const;
  return <>
    <Stats values={[{label:learning?'Remaining learning budget':'Remaining guilt-free budget',value:s.cycle?(learning?left:spendable):null},{label:'Reserved for upcoming bills',value:reserved},{label:'Unused balance carried forward',value:totals.carried},...(!learning?[{label:'Weekly spending allowance',value:s.cycle?Math.min(todayAllowance*7,spendable):null}]:[])]}/>
    {totals.remaining-reserved<0&&s.cycle&&<div className="alert" role="status"><CircleAlert size={18}/><span>Spending and bill reservations exceed this budget by {money(reserved-totals.remaining)}.</span></div>}
    <div className="bucket-columns">
      <section className="card detail-panel"><Items bucket={bucket} items={state.buckets?.[bucket]?.items??[]} commit={commit}/></section>
      <section className="card detail-panel"><h2>{learning?'Learning expenses':'Hobbies and shopping'}</h2>
        <dl>{categories.map(([label,pattern])=><div key={label}><dt>{label}</dt><dd>{money(entries.filter(t=>pattern.test(t.category)).reduce((total,t)=>total+expenseAmount(t),0))}</dd></div>)}</dl>
        <Entries state={state} show={show} entries={entries} empty="No expenses recorded for this cycle."/>
      </section>
    </div>
    {(learning||state.bills.some(bill=>bill.envelope===bucket&&!bill.archived))&&<section className="card detail-panel bucket-list">
      <div className="section-head"><h2>{learning?'Educational subscriptions':'Scheduled spending'}</h2><button className="button secondary" onClick={()=>show('bill',undefined,{bucket})}><Plus size={16}/> {learning?'Add subscription':'Add bill'}</button></div>
      <BucketBillList state={state} bucket={bucket} show={show} date={date} through={s.billThrough} paidFrom={s.cycle?.start}/>
    </section>}
  </>;
}
export function BucketPage(props:Props){
  const {state,bucket,show}=props;
  const envelope=state.envelopes.find(e=>e.id===bucket)!;
  return <div className={'bucket-page '+bucket}>
    <a className="text-link bucket-back" href="#plan"><ChevronLeft size={16}/> My Budget</a>
    <PageTitle title={envelope.name} detail={details[bucket]} action={bucket==='live'?undefined:<button className="button primary" onClick={()=>show(bucket==='grow'||bucket==='protect'?'saving':'entry',undefined,{bucket})}><Plus size={18}/> {bucket==='grow'||bucket==='protect'?'Add savings':'Add expense'}</button>}/>
    {bucket==='live'?<LivePage {...props}/>:bucket==='grow'||bucket==='protect'?<SavingsPage {...props} bucket={bucket}/>:<SpendingPage {...props} bucket={bucket}/>}
  </div>;
}
