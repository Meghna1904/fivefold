import { useMemo, useState } from 'react';
import { ArrowUpRight, ArrowDownLeft, ArrowLeftRight, CalendarDays, ChevronRight, CircleAlert, Clock3, CreditCard, HandCoins, Landmark, ListFilter, Plus, ReceiptText, Search, Sparkles, Wallet } from 'lucide-react';
import { allocate, balances, cycleEntries, dayAdd, days, envelopeTotals, occurrences, orderedCycles, paise, summary, today } from '../server/finance.mjs';
import { entryIcon, envIcons, labels, money, monthYear, shortDate } from './format';
import { BudgetFields, Field, Form, moneyFields, Preferences, type EntryPreset } from './forms';
import type { Commit, Entry, Envelope, Occurrence, State, Total } from './types';

export type Show = (type:string,record?:Entry|Occurrence,preset?:EntryPreset)=>void;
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
export function EnvelopeCards({totals}:{totals:Total[]}){
  return <div className="envelope-grid">{totals.map(e=>{
    const Icon=envIcons[e.id as keyof typeof envIcons];
    const budget=e.planned+e.carried+e.moved;
    const used=budget>0?barWidth(100*e.used/budget):e.used>0?100:0;
    return <a className={'card envelope envelope-link '+e.id} key={e.id} href={'#'+e.id} aria-label={'Open '+e.name+' envelope'}>
      <div className="envelope-top"><span className="icon-chip"><Icon size={19}/></span><span className="allocation">{e.pct}%</span></div>
      <h3>{e.name}</h3><p className="envelope-purpose">{titles[e.id]}</p>
      <div className="envelope-money"><strong>{money(e.remaining)}</strong><span>{e.remaining<0?'over budget':'left'}</span></div>
      <div className="progress" role="meter" aria-label={e.name+' budget used'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)}><span style={{width:used+'%'}}/></div>
      <p className="envelope-used">{money(e.used)} of {money(budget)} used</p>
      {(e.carried!==0||e.moved!==0)&&<p className="envelope-used">{e.carried!==0&&money(e.carried)+' rolled over'}{e.carried!==0&&e.moved!==0&&' · '}{e.moved!==0&&money(e.moved)+' net transfers'}</p>}
    </a>;
  })}</div>;
}
function selectNext(state:State):Occurrence[]{return (occurrences(state,dayAdd(today(),30)) as Occurrence[]).filter(b=>!b.payment).slice(0,3);}
function status(bill:Occurrence){return bill.payment?'Paid':bill.date<today()?'Overdue':bill.date===today()?'Due today':'Upcoming';}
function transactionSign(entry:Entry){return entry.type==='expense'?'−':['income','salary','refund'].includes(entry.type)?'+':'';}
export function ExpenseRow({entry,show,state,compact=false}:{entry:Entry;show:Show;state:State;compact?:boolean}){
  const Icon=entryIcon(entry);
  const changeable=entry.type!=='salary';
  const body=<><span className={'icon-chip '+(entry.envelope??'grow')}><Icon size={16}/></span><span className="row-name"><strong>{entry.description}</strong><small>{entry.category||labels[entry.type]}{!compact&&' · '+(state.accounts.find(a=>a.id===entry.account)?.name??'')}</small></span>{!compact&&<span className="row-date">{shortDate(entry.date)}</span>}<span className={'row-amount '+(['income','salary','refund'].includes(entry.type)?'positive':'')}><strong>{transactionSign(entry)}{money(entry.amount)}</strong>{compact&&<small>{shortDate(entry.date)}</small>}</span></>;
  return changeable?<button type="button" onClick={()=>show(entry.billKey?'billPayment':'edit',entry)} className="ledger-row">{body}</button>:<div className="ledger-row">{body}</div>;
}
function BillRow({bill,show,compact=false}:{bill:Occurrence;show:Show;compact?:boolean}){
  const Icon=entryIcon({type:'expense',category:bill.category});
  return <div className="bill-wrap"><button type="button" className="ledger-row" onClick={()=>show('pay',bill)}>
    <span className={'icon-chip '+bill.envelope}><Icon size={16}/></span><span className="row-name"><strong>{bill.name}</strong><small>{shortDate(bill.date)}{!compact&&' · '+bill.category}</small></span><span className="row-amount"><strong>{money(bill.payment?.amount??bill.amount)}</strong><small className={status(bill)==='Overdue'?'late':''}>{status(bill)}</small></span>
  </button></div>;
}
export function Home({state,show}:{state:State;show:Show}){
  const s=summary(state);
  const bills=selectNext(state);
  const recent=orderedEntries(state.entries).filter(e=>e.type!=='salary').slice(0,4);
  const end=dayAdd(s.next,-1);
  const overspent=(s.totals as Total[]).filter(e=>s.cycle&&e.remaining<0);
  return <>
    <PageTitle title={'Good to see you, '+state.profile?.name.split(' ')[0]+'.'} detail="Here’s how your money is doing this cycle." action={<button className="button secondary salary-cycle" onClick={()=>show('salary')}><CalendarDays size={17}/>{s.cycle?shortDate(s.cycle.start)+' – '+shortDate(end):'Confirm salary'}<ChevronRight size={15}/></button>}/>
    <div className="overview">
      <section className="safe-card">
        <div className="safe-content"><div className="safe-label"><Sparkles size={17}/> Safe to spend</div><strong>{money(s.safe)}</strong><p><b>{money(Math.floor(s.safe/s.remainingDays))}/day</b> until your next salary</p></div>
        <div className="safe-art" aria-hidden="true">{[1,2,3,4,5].map(i=><i key={i}/>)}</div>
        <div className="safe-bottom"><Clock3 size={15}/><span>{s.next===today()?'Payday expected today':'Next salary in '+days(today(),s.next)+' days'}</span><a href="#plan">View plan <ChevronRight size={14}/></a></div>
      </section>
      <div className="metrics card">
        {[
          {label:'Available balance',amount:s.liquid,icon:Wallet,sub:'Bank accounts and cash'},
          {label:'Income',amount:s.income,icon:ArrowDownLeft,sub:'Received this cycle'},
          {label:'Personal expenses',amount:s.expenses,icon:ArrowUpRight,sub:'Spent this cycle'},
          {label:'Actual savings',amount:s.saved,icon:HandCoins,sub:'Held in savings accounts'}
        ].map(({label,amount,icon:Icon,sub})=><div className="metric" key={label}><Icon size={17}/><span>{label}</span><strong>{money(amount)}</strong><small>{sub}</small></div>)}
      </div>
    </div>
    {(!s.cycle||s.available<0||!!overspent.length)&&<div className="alert"><CircleAlert size={17}/><span>{!s.cycle?'Confirm your first salary to start tracking your envelopes.':s.available<0?'Liquid balances are below your estimated commitments.':overspent.map(e=>e.name).join(', ')+' exceeded the cycle budget.'}</span>{!s.cycle&&<button className="text-link" onClick={()=>show('salary')}>Confirm salary</button>}</div>}
    <section className="envelopes-section"><div className="section-head"><div><h2>Your envelopes</h2><p>Open an envelope to track spending or make a plan.</p></div><More href="#plan">Manage plan</More></div><EnvelopeCards totals={s.totals}/></section>
    <div className="card food-shortcut"><span>{s.live.daily===null?'Plan your daily food allowance':<><strong>{money(s.live.daily)}/day</strong> for {s.live.plan?.mode==='separate'?'meals':'food and groceries'}</>}</span><More href="#live">{s.live.plan?'Open Live':'Set up Live'}</More></div>
    <div className="bottom-grid">
      <section className="card list-card"><div className="panel-head"><h2>Recent activity</h2><More href="#activity">View all</More></div>{recent.length?recent.map(t=><ExpenseRow key={t.id} entry={t} show={show} state={state} compact/>):<Empty title="No transactions yet" action={<button className="text-link" onClick={()=>show('entry')}>Add an expense</button>}/>}</section>
      <section className="card list-card"><div className="panel-head"><h2>Upcoming bills</h2><More href="#bills">View all</More></div>{bills.length?bills.map(b=><BillRow key={b.key} bill={b} show={show} compact/>):<Empty title="No upcoming bills" action={<button className="text-link" onClick={()=>show('bill')}>Schedule a payment</button>}/>}</section>
    </div>
  </>;
}
export function Activity({state,show}:{state:State;show:Show}){
  const [query,setQuery]=useState(''),[kind,setKind]=useState('all'),[date,setDate]=useState('all');
  const rows=useMemo(()=>orderedEntries(state.entries).filter(t=>{
    const text=(t.description+' '+t.category+' '+(t.notes??'')).toLowerCase();
    return text.includes(query.trim().toLowerCase())&&(kind==='all'||kind===t.type)&&(date==='all'||t.date>=dayAdd(today(),-Number(date)+1));
  }),[state.entries,query,kind,date]);
  return <><PageTitle title="Activity" detail="Track what comes in, what goes out and what moves between accounts." action={<button className="button primary" onClick={()=>show('entry')}><Plus size={18}/> Add transaction</button>}/>
    <section className="card activity-panel"><div className="filters"><label className="search"><Search size={17}/><input aria-label="Search activity" placeholder="Search transactions" value={query} onChange={e=>setQuery(e.target.value)}/></label><ListFilter size={17}/><select aria-label="Filter by type" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All types</option>{Object.entries(labels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select><select aria-label="Filter by date" value={date} onChange={e=>setDate(e.target.value)}><option value="all">All time</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="365">Last 365 days</option></select></div>
    {rows.length?rows.map(t=><ExpenseRow key={t.id} entry={t} state={state} show={show}/>):<Empty title={state.entries.length?'No matching transactions':'No transactions yet'} detail={state.entries.length?'Try a different search or time period.':'Add your first transaction to start tracking activity.'}/>}</section></>;
}
export function Plan({state,show,commit}:{state:State;show:Show;commit:Commit}){
  const s=summary(state);
  const [pick,setPick]=useState('');
  const cycle=state.cycles.find(c=>c.id===pick)??s.cycle;
  const [rows,setRows]=useState(state.envelopes);
  const [mode,setMode]=useState('cycles');
  const totalIncome=cycleEntries(state,cycle).filter((t:Entry)=>t.type==='income'||t.type==='salary').reduce((a:number,t:Entry)=>a+t.amount,0);
  return <><PageTitle title="Plan" detail="Set your allocations before the money leaves your account." action={<button className="button primary" onClick={()=>show('salary')}><Plus size={18}/> Confirm salary</button>}/>
  <div className="segmented switcher">{[['cycles','Salary cycles'],['allocate','Envelope settings'],['simulate','Salary simulator']].map(([k,label])=><button key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}>{label}</button>)}</div>
  {mode==='cycles'&&<>
    <div className="section-head"><div><h2>{cycle?'Cycle budget':'No confirmed salary'}</h2><p>{cycle?'Income received '+money(totalIncome):'Confirm a salary to create your first cycle.'}</p></div>
    <div className="actions">{state.cycles.length>0&&<select aria-label="Salary cycle" value={cycle?.id??''} onChange={e=>setPick(e.target.value)}>{orderedCycles(state).reverse().map(c=><option key={c.id} value={c.id}>{shortDate(c.start)} · {monthYear(c.start)}</option>)}</select>}{cycle?.id===s.cycle?.id&&cycle&&<button className="button secondary" onClick={()=>show('move')}><ArrowLeftRight size={17}/> Move budget</button>}</div></div>
    <EnvelopeCards totals={envelopeTotals(state,cycle)}/>
    <div className="bottom-grid plan-bottom"><section className="card detail-panel"><h2>Safe-to-spend breakdown</h2><dl><div><dt>Bank accounts and cash</dt><dd>{money(s.liquid)}</dd></div><div><dt>Credit card balances due</dt><dd>{money(s.debt)}</dd></div><div><dt>Essential bills and spending reserve</dt><dd>{money(s.essentials)}</dd></div><div><dt>Other upcoming bills</dt><dd>{money(s.otherBillTotal)}</dd></div><div><dt>Protected savings commitments</dt><dd>{money(s.protectedBudget)}</dd></div><div><dt>Safe to spend this cycle</dt><dd>{money(s.safe)}</dd></div></dl></section>
    <section className="card detail-panel"><h2>Budget transfers</h2>{state.moves.filter(m=>m.cycle===cycle?.id).length?<dl>{state.moves.filter(m=>m.cycle===cycle?.id).map(m=><div key={m.id}><dt>{cycle?.envelopes.find((e:Envelope)=>e.id===m.from)?.name} to {cycle?.envelopes.find((e:Envelope)=>e.id===m.to)?.name}</dt><dd>{money(m.amount)}</dd></div>)}</dl>:<p className="muted">No transfers for this cycle.</p>}</section></div>
  </>}
  {mode==='allocate'&&<section className="card detail-panel"><h2>Set your envelope allocations</h2><p className="muted">Changes apply the next time you confirm a salary.</p><Form label="Save allocations" onSubmit={async f=>commit({type:'budget',envelopes:rows,current:f.has('current')})}><BudgetFields envelopes={rows} onChange={setRows}/>{s.cycle&&<label className="check"><input type="checkbox" name="current"/> Apply these allocations to the current cycle too</label>}</Form></section>}
  {mode==='simulate'&&<Simulator state={state}/>}</>;
}
function Simulator({state}:{state:State}){
  const [input,setInput]=useState('');
  let plans:Record<string,number>={};
  try{plans=allocate(paise(input||'0'),state.envelopes);}catch{}
  return <section className="card detail-panel"><h2>Salary simulator</h2><p className="muted">Explore a hypothetical take-home salary. The estimate stays in this simulator.</p><Field title="Estimated monthly take-home (₹)"><input {...moneyFields} value={input} onChange={e=>setInput(e.target.value)}/></Field><dl>{state.envelopes.map(e=><div key={e.id}><dt>{e.name} ({e.pct}%)</dt><dd>{money(plans[e.id]??0)}</dd></div>)}</dl></section>;
}
export function Accounts({state,show}:{state:State;show:Show}){
  const amounts=balances(state);
  return <><PageTitle title="Accounts" detail="See money across your bank accounts, cards and wallets." action={<button className="button primary" onClick={()=>show('account')}><Plus size={18}/> Add account</button>}/>
  <div className="actions top-actions"><button className="button secondary" onClick={()=>show('transfer')}><ArrowLeftRight size={17}/> Transfer money</button><button className="button secondary" onClick={()=>show('adjustment')}>Reconcile balance</button></div>
  <div className="account-grid">{state.accounts.map(a=>{const Icon=a.type==='Credit card'?CreditCard:a.type==='Cash'?Wallet:Landmark;return <article key={a.id} className="card account-card"><span className="icon-chip"><Icon size={20}/></span><h2>{a.name}</h2><p>{a.type}</p><strong>{money(amounts[a.id])}</strong></article>;})}</div></>;
}
export function Bills({state,show,commit}:{state:State;show:Show;commit:Commit}){
  const [view,setView]=useState('due');
  const [error,setError]=useState('');
  const upcoming=(occurrences(state,dayAdd(today(),90)) as Occurrence[]).filter(b=>view==='paid'?b.payment:!b.payment);
  async function toggle(id:string){try{setError('');await commit({type:'pauseBill',id});}catch(e){setError((e as Error).message);}}
  return <><PageTitle title="Recurring payments" detail="Keep track of upcoming bills and record them when you pay." action={<button className="button primary" onClick={()=>show('bill')}><Plus size={18}/> Add bill</button>}/>
  <div className="segmented switcher">{[['due','Due'],['paid','Paid'],['schedules','Schedules']].map(([key,label])=><button key={key} aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}</div>
  <section className="card list-card">{error&&<p className="error" role="alert">{error}</p>}{view==='schedules'?state.bills.length?state.bills.map(b=><div className="ledger-row" key={b.id}><span className="icon-chip"><CalendarDays size={17}/></span><span className="row-name"><strong>{b.name}</strong><small>{b.unit==='once'?'One time':'Every '+b.interval+' '+b.unit+(b.interval===1?'':'s')}{b.paused?' · Paused':''}</small></span><button className="button secondary" onClick={()=>toggle(b.id)}>{b.paused?'Resume':'Pause'}</button></div>):<Empty title="No schedules yet"/>:upcoming.length?upcoming.map(b=><BillRow bill={b} show={show} key={b.key}/>):<Empty title={view==='paid'?'No paid bills yet':'No bills due in the next 90 days'}/>}</section></>;
}
export function Insights({state}:{state:State}){
  const s=summary(state), cycle=s.cycle;
  const entries=cycleEntries(state,cycle) as Entry[];
  const categories=new Map<string,number>();
  for(const t of entries){if(t.type==='expense'||t.type==='refund') categories.set(t.category,(categories.get(t.category)??0)+(t.type==='expense'?t.amount:-t.amount));}
  const values=[...categories].filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
  const need=entries.filter(t=>t.need==='Need').reduce((n,t)=>n+(t.type==='expense'?t.amount:t.type==='refund'?-t.amount:0),0);
  const want=entries.filter(t=>t.need==='Want').reduce((n,t)=>n+(t.type==='expense'?t.amount:t.type==='refund'?-t.amount:0),0);
  return <><PageTitle title="Insights" detail={cycle?'Spending since '+shortDate(cycle.start)+'.':'Confirm a salary to see insights for your first cycle.'}/><div className="bottom-grid"><section className="card detail-panel"><h2>Spending by category</h2>{values.length?<div className="category-bars">{values.map(([name,amount])=><div key={name}><div><span>{name}</span><strong>{money(amount)}</strong></div><div className="progress live"><span style={{width:barWidth(100*amount/values[0][1])+'%'}}/></div></div>)}</div>:<Empty title="No spending to show"/>}</section>
  <section className="card detail-panel"><h2>Needs and wants</h2><dl><div><dt>Needs</dt><dd>{money(need)}</dd></div><div><dt>Wants</dt><dd>{money(want)}</dd></div><div><dt>Average daily spending</dt><dd>{money(cycle?Math.round(s.expenses/Math.max(1,days(cycle.start,today())+1)):0)}</dd></div></dl></section></div></>;
}
export function Settings({state,commit,hosted,onLogout}:{state:State;commit:Commit;hosted:boolean;onLogout:()=>void}){
  const [error,setError]=useState('');
  async function theme(name:string){try{setError('');await commit({type:'theme',theme:name});}catch(e){setError((e as Error).message);}}
  return <><PageTitle title="Settings" detail="Personalise your workspace and salary preferences."/><div className="settings-grid"><section className="card detail-panel"><h2>Profile and salary</h2><Preferences state={state} commit={commit}/></section><section className="card detail-panel"><h2>Appearance</h2><div className="segmented"><button aria-pressed={state.theme==='light'} onClick={()=>theme('light')}>Light</button><button aria-pressed={state.theme==='dark'} onClick={()=>theme('dark')}>Dark</button></div>{error&&<p className="error" role="alert">{error}</p>}<h2 className="settings-sub">Workspace</h2><p className="muted">Your financial records are saved to your personal workspace.</p><div className="actions">{hosted?<a className="button secondary" href="/signout-with-chatgpt?returnTo=/" target="_top">Sign out</a>:<button className="button secondary" onClick={onLogout}>Sign out</button>}</div></section></div></>;
}
