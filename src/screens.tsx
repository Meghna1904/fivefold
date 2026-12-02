import { useMemo, useState } from 'react';
import { ArrowUpRight, ArrowDownLeft, ArrowLeftRight, CalendarDays, ChevronRight, CircleAlert, Clock3, CreditCard, HandCoins, Landmark, ListFilter, Plus, ReceiptText, Search, Sparkles, Wallet } from 'lucide-react';
import { allocate, balances, bucketSavings, cashTotal, cycleEntries, dayAdd, days, envelopeTotals, expenseAmount, orderedCycles, paise, summary, today } from '../server/finance.mjs';
import { entryIcon, envIcons, labels, money, monthYear, shortDate } from './format';
import { BudgetFields, Field, Form, moneyFields, Preferences, type EntryPreset } from './forms';
import type { Bill, Commit, Entry, State, Total } from './types';

export type Show = (type:string,record?:Entry|Bill,preset?:EntryPreset)=>void;
const titles:Record<string,string>={live:'Essentials',grow:'Long-term savings',protect:'Emergency fund',learn:'Personal growth',enjoy:'Guilt-free spending'};
export const orderedEntries = (entries:Entry[]) => [...entries].reverse().sort((a,b)=>b.date.localeCompare(a.date));
const barWidth=(n:number)=>Math.max(0,Math.min(100,n));
export function Empty({title,detail,action}:{title:string;detail?:string;action?:React.ReactNode}){
  return <div className="empty"><span className="icon-chip"><ReceiptText size={19}/></span><strong>{title}</strong>{detail&&<p>{detail}</p>}{action}</div>;
}
export function PageTitle({title,detail,action}:{title:string;detail:string;action?:React.ReactNode}){
  return <div className="page-title"><div><h1>{title}</h1><p>{detail}</p></div>{action}</div>;
}
function More({href,children}:{href:string;children:React.ReactNode}){
  return <a className="text-link" href={href}>{children}<ChevronRight size={15} aria-hidden="true"/></a>;
}
function BucketCards({state,totals,current,date}:{state:State;totals:Total[];current:boolean;date:string}){
  const s=summary(state,date);
  const grow=bucketSavings(state,'grow',date);
  const protect=bucketSavings(state,'protect',date);
  const metric:Record<string,{amount:number|null;label:string}>={
    live:{amount:s.live.daily,label:'daily food allowance'},
    grow:{amount:grow.contributions,label:'added this period'},
    protect:{amount:protect.value,label:'emergency savings'},
    learn:{amount:s.learn,label:'available for learning'},
    enjoy:{amount:s.safe,label:'safe for guilt-free spending'}
  };
  return <div className="envelope-grid">{totals.map(e=>{
    const Icon=envIcons[e.id as keyof typeof envIcons];
    const value=current?metric[e.id]:{amount:e.planned+e.moved,label:'allocated in this period'};
    const body=<><div className="envelope-top"><span className="icon-chip"><Icon size={19}/></span><span className="allocation">{e.pct}%</span></div><h3>{e.name}</h3><p className="envelope-purpose">{titles[e.id]}</p><div className="envelope-money"><strong>{value.amount===null?'—':money(value.amount)}</strong></div><p className="envelope-used">{value.label}</p></>;
    return current?<a className={'card envelope envelope-link '+e.id} key={e.id} href={'#'+e.id} aria-label={'Open '+e.name+' bucket'}>{body}</a>:<article className={'card envelope '+e.id} key={e.id}>{body}</article>;
  })}</div>;
}
function transactionSign(entry:Entry){return (entry.type==='settlement'?(entry.cashDelta??0)<0:['expense','shared'].includes(entry.type))?'−':['income','salary','refund','settlement'].includes(entry.type)?'+':'';}
export function ExpenseRow({entry,show,state,compact=false}:{entry:Entry;show:Show;state:State;compact?:boolean}){
  const Icon=entryIcon(entry);
  const changeable=!['salary','shared','settlement'].includes(entry.type)&&!entry.savingsId;
  const body=<><span className={'icon-chip '+(entry.envelope??'grow')}><Icon size={16}/></span><span className="row-name"><strong>{entry.description}</strong><small>{entry.category||labels[entry.type]}{!compact&&' · '+(state.accounts.find(a=>a.id===entry.account)?.name??'')}</small></span>{!compact&&<span className="row-date">{shortDate(entry.date)}</span>}<span className={'row-amount '+(['income','salary','refund'].includes(entry.type)?'positive':'')}><strong>{transactionSign(entry)}{money(entry.amount)}</strong>{compact&&<small>{shortDate(entry.date)}</small>}</span></>;
  return changeable?<button type="button" onClick={()=>show(entry.billKey?'billPayment':'edit',entry)} className="ledger-row">{body}</button>:<div className="ledger-row">{body}</div>;
}
export function Home({state,show,date}:{state:State;show:Show;date:string}){
  const s=summary(state,date);
  const period=s.cycle?shortDate(s.cycle.start)+' – '+shortDate(s.end):null;
  return <>
    <PageTitle title={'Good to see you, '+state.profile?.name.split(' ')[0]+'.'} detail={period?'Budget period '+period+' · '+(s.remainingDays?s.remainingDays+' days left':'Next salary due'):'Confirm your salary to start your first budget period.'} action={<button className="button secondary salary-cycle" onClick={()=>show('salary')}><CalendarDays size={17}/> Confirm salary</button>}/>
    <div className="overview">
      <section className="safe-card">
        <div className="safe-content"><div className="safe-label"><Sparkles size={17}/> Safe to spend today</div><strong>{money(s.dailySafe)}</strong><p>{money(s.safe)} available for Enjoy this period{s.estimated?' · Estimate':''}</p></div>
        <div className="safe-art" aria-hidden="true">{[1,2,3,4,5].map(i=><i key={i}/>)}</div>
        <div className="safe-bottom"><Clock3 size={15}/><span>{s.cycle?'Expected payday '+shortDate(s.next):'Confirm salary when it arrives'}</span><a href="#plan">My Budget <ChevronRight size={14}/></a></div>
      </section>
      <div className="metrics card">
        {[
          {label:'Available cash',amount:s.liquid,icon:Wallet,sub:'Balances in bank accounts and cash wallets'},
          {label:'Income',amount:s.income,icon:ArrowDownLeft,sub:'Received this budget period'},
          {label:'Personal expenses',amount:s.expenses,icon:ArrowUpRight,sub:'Your share of spending this period'},
          {label:'Actual savings',amount:s.saved,icon:HandCoins,sub:'Savings accounts and cash set aside'}
        ].map(({label,amount,icon:Icon,sub})=><div className="metric" key={label}><Icon size={17}/><span>{label}</span><strong>{money(amount)}</strong><small>{sub}</small></div>)}
      </div>
    </div>
    <details className="card detail-panel bucket-list"><summary>How safe-to-spend is calculated</summary>
      <dl><div><dt>Actual cash in bank and wallets</dt><dd>{money(s.liquid)}</dd></div>
      <div><dt>Money reserved for bills</dt><dd>{money(s.billTotal+s.otherBillTotal)}</dd></div>
      <div><dt>Food and other essentials</dt><dd>{money(Math.max(0,s.essentials-s.billTotal))}</dd></div>
      <div><dt>Money reserved for savings</dt><dd>{money(s.protectedBudget+s.earmarkedCash)}</dd></div>
      <div><dt>Credit card debt and money owed to people</dt><dd>{money(s.debt+s.payables)}</dd></div>
      <div><dt>Remaining Learn budget</dt><dd>{money(s.learn)}</dd></div>
      <div><dt>Remaining Enjoy budget</dt><dd>{money(s.enjoy)}</dd></div></dl>
      <p className="muted">We set aside bills, essentials, savings, repayments and Learn spending first. What’s left for Enjoy is limited by its own budget and spread across the days remaining.{s.estimated?' This is an estimate because your period or essential reserves are incomplete.':''}</p>
    </details>
    {s.cycle&&s.available<0&&<div className="alert"><CircleAlert size={17}/><span>Available cash is below what you’ve committed or set aside.</span></div>}
    <div className="card food-shortcut"><span>{s.live.daily===null?'Daily food allowance appears once you confirm a salary':<><strong>{money(s.live.daily)}/day</strong> for {s.live.plan?.mode==='separate'?'meals':'food and groceries'}</>}</span><More href="#live">Open Live</More></div>
  </>;
}
export function Activity({state,show}:{state:State;show:Show}){
  const [query,setQuery]=useState(''),[kind,setKind]=useState('all'),[date,setDate]=useState('all');
  const rows=useMemo(()=>orderedEntries(state.entries).filter(t=>{
    const text=(t.description+' '+t.category+' '+(t.notes??'')).toLowerCase();
    return text.includes(query.trim().toLowerCase())&&(kind==='all'||kind===t.type)&&(date==='all'||t.date>=dayAdd(today(),-Number(date)+1));
  }),[state.entries,query,kind,date]);
  return <><PageTitle title="History" detail="Track what comes in, what goes out and what moves between accounts." action={<button className="button primary" onClick={()=>show('entry')}><Plus size={18}/> Add expense</button>}/>
    <section className="card activity-panel"><div className="filters"><label className="search"><Search size={17}/><input aria-label="Search activity" placeholder="Search transactions" value={query} onChange={e=>setQuery(e.target.value)}/></label><ListFilter size={17}/><select aria-label="Filter by type" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All types</option>{Object.entries(labels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select><select aria-label="Filter by date" value={date} onChange={e=>setDate(e.target.value)}><option value="all">All time</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="365">Last 365 days</option></select></div>
    {rows.length?rows.map(t=><ExpenseRow key={t.id} entry={t} state={state} show={show}/>):<Empty title={state.entries.length?'No matching transactions':'No expenses or other entries yet'} detail={state.entries.length?'Try a different search or time period.':'Add your first transaction to start tracking activity.'}/>}</section></>;
}
export function Plan({state,show,commit,date}:{state:State;show:Show;commit:Commit;date:string}){
  const s=summary(state,date);
  const [pick,setPick]=useState('');
  const cycle=state.cycles.find(c=>c.id===pick)??s.cycle;
  const [rows,setRows]=useState(state.envelopes);
  const current=cycle?.id===s.cycle?.id;
  const nextRecorded=cycle&&orderedCycles(state).find(c=>c.start>cycle.start)?.start;
  const periodEnd=nextRecorded?dayAdd(nextRecorded,-1):s.end;
  return <><PageTitle title="My Budget" detail="Choose a bucket to see what you can spend or set aside."/>
    <div className="section-head"><div><h2>{current?'Your five buckets':'Past budget period'}</h2><p>{cycle?shortDate(cycle.start)+' – '+shortDate(periodEnd):'Confirm your salary on Home to fund your buckets.'}</p></div><div className="actions">
      {state.cycles.length>1&&<select aria-label="Budget period" value={cycle?.id??''} onChange={e=>setPick(e.target.value)}>{orderedCycles(state).reverse().map(c=><option key={c.id} value={c.id}>{shortDate(c.start)} · {monthYear(c.start)}</option>)}</select>}
      {current&&cycle&&<button className="button secondary" onClick={()=>show('move')}><ArrowLeftRight size={17}/> Move between buckets</button>}
    </div></div>
    <BucketCards state={state} totals={envelopeTotals(state,cycle,date)} current={current} date={date}/>
    <details className="card detail-panel bucket-list"><summary>Advanced allocation settings</summary>
      <p className="muted">By default, changes apply to the next budget period.</p>
      <Form label="Save allocations" onSubmit={async f=>commit({type:'budget',envelopes:rows,current:f.has('current')})}><BudgetFields envelopes={rows} onChange={setRows}/>{s.cycle&&<label className="check"><input type="checkbox" name="current"/> Apply to this budget period too</label>}</Form>
      {!!state.moves.filter(m=>m.cycle===cycle?.id).length&&<dl>{state.moves.filter(m=>m.cycle===cycle?.id).map(m=><div key={m.id}><dt>{state.envelopes.find(e=>e.id===m.from)?.name} to {state.envelopes.find(e=>e.id===m.to)?.name}</dt><dd>{money(m.amount)}</dd></div>)}</dl>}
    </details>
    <details className="card detail-panel bucket-list"><summary>Salary simulator</summary><Simulator state={state}/></details>
  </>;
}
function Simulator({state}:{state:State}){
  const [input,setInput]=useState('');
  let plans:Record<string,number>={};
  try{plans=allocate(paise(input||'0'),state.envelopes);}catch{}
  return <div className="simulation"><p className="muted">Explore a hypothetical take-home salary. The estimate stays in this simulator.</p><Field title="Estimated monthly take-home (₹)"><input {...moneyFields} value={input} onChange={e=>setInput(e.target.value)}/></Field><dl>{state.envelopes.map(e=><div key={e.id}><dt>{e.name} ({e.pct}%)</dt><dd>{money(plans[e.id]??0)}</dd></div>)}</dl></div>;
}
export function Accounts({state,show,date}:{state:State;show:Show;date:string}){
  const amounts=balances(state,date);
  return <><PageTitle title="Accounts" detail="See money across your bank accounts, cards and wallets." action={<button className="button primary" onClick={()=>show('account')}><Plus size={18}/> Add account</button>}/>
  <p className="accounts-cash">Bank and cash total <strong>{money(cashTotal(state,amounts))}</strong></p>
  <div className="actions top-actions"><button className="button secondary" onClick={()=>show('transfer')}><ArrowLeftRight size={17}/> Transfer money</button><button className="button secondary" onClick={()=>show('adjustment')}>Update balance</button></div>
  <div className="account-grid">{state.accounts.map(a=>{const Icon=a.type==='Credit card'?CreditCard:a.type==='Cash'?Wallet:Landmark;return <article key={a.id} className="card account-card"><span className="icon-chip"><Icon size={20}/></span><h2>{a.name}</h2><p>{a.type}</p><strong>{money(amounts[a.id])}</strong></article>;})}</div></>;
}
export function Insights({state}:{state:State}){
  const s=summary(state), cycle=s.cycle;
  const entries=cycleEntries(state,cycle) as Entry[];
  const categories=new Map<string,number>();
  for(const t of entries){if(t.envelope) categories.set(t.category,(categories.get(t.category)??0)+expenseAmount(t));}
  const values=[...categories].filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
  const need=entries.filter(t=>t.need==='Need').reduce((n,t)=>n+expenseAmount(t),0);
  const want=entries.filter(t=>t.need==='Want').reduce((n,t)=>n+expenseAmount(t),0);
  return <><PageTitle title="Summary" detail={cycle?'Spending since '+shortDate(cycle.start)+'.':'Confirm a salary to see insights for your first budget period.'}/><div className="bottom-grid"><section className="card detail-panel"><h2>Spending by category</h2>{values.length?<div className="category-bars">{values.map(([name,amount])=><div key={name}><div><span>{name}</span><strong>{money(amount)}</strong></div><div className="progress live"><span style={{width:barWidth(100*amount/values[0][1])+'%'}}/></div></div>)}</div>:<Empty title="No spending to show"/>}</section>
  <section className="card detail-panel"><h2>Needs and wants</h2><dl><div><dt>Needs</dt><dd>{money(need)}</dd></div><div><dt>Wants</dt><dd>{money(want)}</dd></div><div><dt>Average daily spending</dt><dd>{money(cycle?Math.round(s.expenses/Math.max(1,days(cycle.start,today())+1)):0)}</dd></div></dl></section></div></>;
}
export function Settings({state,commit,hosted,onLogout}:{state:State;commit:Commit;hosted:boolean;onLogout:()=>void}){
  const [error,setError]=useState('');
  async function theme(name:string){try{setError('');await commit({type:'theme',theme:name});}catch(e){setError((e as Error).message);}}
  return <><PageTitle title="Settings" detail="Personalise your workspace and salary preferences."/><div className="settings-grid"><section className="card detail-panel"><h2>Profile and salary</h2><Preferences state={state} commit={commit}/></section><section className="card detail-panel"><h2>Appearance</h2><div className="segmented"><button aria-pressed={state.theme==='light'} onClick={()=>theme('light')}>Light</button><button aria-pressed={state.theme==='dark'} onClick={()=>theme('dark')}>Dark</button></div>{error&&<p className="error" role="alert">{error}</p>}<h2 className="settings-sub">Workspace</h2><details><summary>About Fivefold</summary><p className="muted">Fivefold divides your salary into five buckets for essentials, savings, emergencies, learning and enjoyment.</p></details><p className="muted">Your financial records are saved to your personal workspace.</p><div className="actions">{hosted?<a className="button secondary" href="/signout-with-chatgpt?returnTo=/" target="_top">Sign out</a>:<button className="button secondary" onClick={onLogout}>Sign out</button>}</div></section></div></>;
}
