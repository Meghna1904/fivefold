import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, CalendarClock, ChartNoAxesColumnIncreasing, ChevronsUpDown, House, LayoutGrid, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, ReceiptText, Settings as SettingsIcon, ShieldCheck, Sun, UsersRound, Wallet, X } from 'lucide-react';
import { blank, dayAdd, occurrences, today } from '../server/finance.mjs';
import { AccountForm, BillAmountForm, BillForm, BillPaymentEdit, EntryForm, Field, Form, Onboard, PaymentForm, RemoveBillForm, SalaryForm, SavingForm, TransferForm, type EntryPreset, type ExpenseDraft } from './forms';
import { Accounts, Activity, Home, Insights, Plan, Settings } from './screens';
import { BucketPage } from './buckets';
import { ContactForm, People, SettlementForm, SharedForm } from './people';
import { money, shortDate } from './format';
import type { Bill, Bucket, Commit, Entry, Occurrence, Outstanding, State } from './types';
import './styles.css';

const mainNav=[{id:'home',name:'Home',Icon:House},{id:'plan',name:'My Budget',Icon:LayoutGrid},{id:'activity',name:'History',Icon:ReceiptText},{id:'people',name:'People',Icon:UsersRound},{id:'insights',name:'Summary',Icon:ChartNoAxesColumnIncreasing}];
const extraNav=[{id:'accounts',name:'Accounts',Icon:Wallet},{id:'settings',name:'Settings',Icon:SettingsIcon}];
const buckets:Bucket[]=['live','grow','protect','learn','enjoy'];
const keys=[...mainNav,...extraNav].map(x=>x.id).concat(buckets);
const pageFromHash=()=>{const id=location.hash.slice(1);return id==='bills'?'live':keys.includes(id)?id:'home';};
type Session={authenticated:boolean;provider:'local'|'sites'};
type Ledger={state:State;revision:number};
type Modal={type:string;record?:Entry|Bill;preset?:EntryPreset;debt?:Outstanding;afterContact?:boolean;draft?:ExpenseDraft};
async function request<T>(path:string,data?:object):Promise<T>{
  const response=await fetch(path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
  const body=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(body.error||'Fivefold could not connect. Try again.');
  return body as T;
}
const emptyState:State=blank();
const modalTitles:Record<string,string>={entry:'Add expense',food:'Add food expense',transfer:'Transfer between accounts',adjustment:'Update balance',edit:'Edit history entry',salary:'Confirm salary',account:'Add account',bill:'Add bill',billAmount:'Edit bill amount',removeBill:'Remove entire bill?',pay:'Record bill payment',billPayment:'Edit bill payment',move:'Move between buckets',notifications:'Notifications',saving:'Add savings',withdraw:'Withdraw savings',contact:'Add contact',shared:'Add shared expense',settlement:'Record repayment'};
function Dialog({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal();},[]);
  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===ref.current)close();}}>
    <div className="dialog-body"><div className="dialog-head"><h2 id="dialog-title">{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X size={21}/></button></div>{children}</div>
  </dialog>;
}
function Auth({onAuth,session}:{onAuth:()=>void;session:Session}){
  const [register,setRegister]=useState(true);
  if(session?.provider==='sites') return <div className="auth-content"><p>Sign in with ChatGPT to keep your records in your private workspace.</p><a className="button primary" href="/signin-with-chatgpt?returnTo=/" target="_top">Sign in with ChatGPT</a></div>;
  return <div className="auth-content"><div className="segmented"><button onClick={()=>setRegister(true)} aria-pressed={register}>Create account</button><button onClick={()=>setRegister(false)} aria-pressed={!register}>Sign in</button></div>
  <Form label={register?'Create account':'Sign in'} onSubmit={async f=>{await request(register?'/api/register':'/api/login',{email:f.get('email'),password:f.get('password')});onAuth();}}>
    <Field title="Email"><input name="email" type="email" autoComplete="email" required maxLength={254}/></Field>
    <Field title="Password"><input name="password" type="password" autoComplete={register?'new-password':'current-password'} required minLength={10} maxLength={128}/></Field>
  </Form></div>;
}
function App(){
  const [page,setPage]=useState(pageFromHash);
  const [personal,setPersonal]=useState<Ledger>();
  const [session,setSession]=useState<Session>();
  const [collapsed,setCollapsed]=useState(false);
  const [mobileMenu,setMobileMenu]=useState(false);
  const [modal,setModal]=useState<Modal|null>(null);
  const [notice,setNotice]=useState('');
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState('');
  const [loadAttempt,setLoadAttempt]=useState(0);
  const [remove,setRemove]=useState(false);
  const [date,setDate]=useState(today);
  const ledgerRef=useRef<Ledger|undefined>(undefined);
  const queue=useRef<Promise<void>>(Promise.resolve());
  const savingCount=useRef(0);
  const state=personal?.state??emptyState;
  const close=()=>{setModal(null);setRemove(false);};
  const notify=(text:string)=>setNotice(text);
  useEffect(()=>{
    const onHash=()=>{setPage(pageFromHash());setMobileMenu(false);window.scrollTo(0,0);};
    window.addEventListener('hashchange',onHash);
    return()=>window.removeEventListener('hashchange',onHash);
  },[]);
  useEffect(()=>{
    let timer:number;
    function update(){
      window.clearTimeout(timer);
      setDate(today());
      const indianOffset=330*60*1000;
      const day=24*60*60*1000;
      timer=window.setTimeout(update,day-(Date.now()+indianOffset)%day+50);
    }
    window.addEventListener('focus',update);
    update();
    return()=>{window.clearTimeout(timer);window.removeEventListener('focus',update);};
  },[]);
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const info=await request<Session>('/api/session');
        const records=info.authenticated?await request<Ledger>('/api/ledger'):undefined;
        if(active){setSession(info);ledgerRef.current=records;setPersonal(records);}
      }catch(error){if(active)setLoadError((error as Error).message);}
      finally{if(active)setLoading(false);}
    }
    void load();
    return()=>{active=false;};
  },[loadAttempt]);
  useEffect(()=>{
    if(!session?.authenticated) return;
    let active=true;
    async function refresh(){
      if(savingCount.current) return;
      try{
        const records=await request<Ledger>('/api/ledger');
        if(active&&!savingCount.current&&ledgerRef.current&&records.revision>ledgerRef.current.revision){
          ledgerRef.current=records;setPersonal(records);
        }
      }catch{}
    }
    window.addEventListener('focus',refresh);
    return()=>{active=false;window.removeEventListener('focus',refresh);};
  },[session?.authenticated]);
  useEffect(()=>{
    const root=document.documentElement;
    root.dataset.theme=state.theme;
    const color=getComputedStyle(root).getPropertyValue('--bg').trim();
    if(color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content',color);
  },[state.theme]);
  useEffect(()=>{if(!notice)return;const timeout=setTimeout(()=>setNotice(''),4500);return()=>clearTimeout(timeout);},[notice]);
  function go(id:string){location.hash=id;setPage(id);setMobileMenu(false);}
  function reloadWorkspace(){
    setLoading(true);
    setLoadError('');
    setLoadAttempt(n=>n+1);
  }
  const commit:Commit=async action=>{
    savingCount.current++;
    const work=queue.current.then(async()=>{
      try{
        if(!ledgerRef.current) throw new Error('Open your personal workspace first.');
        const next=await request<Ledger>('/api/ledger',{action,revision:ledgerRef.current.revision});
        ledgerRef.current=next;setPersonal(next);
        if(action.type!=='livePlanPatch') notify('Saved to your workspace');
      }catch(error){
        if((error as Error).message.includes('another tab')){
          const next=await request<Ledger>('/api/ledger');
          ledgerRef.current=next;setPersonal(next);
        }
        throw error;
      }finally{savingCount.current--;}
    });
    queue.current=work.catch(()=>{});
    return work;
  };
  async function logout(){try{await queue.current;await request('/api/logout',{});ledgerRef.current=undefined;setPersonal(undefined);setSession({authenticated:false,provider:'local'});go('home');close();}catch(error){notify((error as Error).message);}}
  const show=(type:string,record?:Entry|Bill,preset?:EntryPreset)=>{setRemove(false);setModal({type,record,preset});};
  const bucket=buckets.find(id=>id===page);
  const nav=(links:typeof mainNav)=>links.map(({id,name,Icon})=><a key={id} href={'#'+id} onClick={()=>setMobileMenu(false)} aria-current={page===id?'page':id==='plan'&&bucket?'location':undefined} title={name}><Icon size={19}/><span>{name}</span></a>);
  const pending=(occurrences(state,dayAdd(date,5)) as Occurrence[]).filter(b=>!b.payment);
  const configured=!!state.profile;
  let content:ReactNode;
  if(loading)content=<section className="setup card" role="status">Opening your workspace…</section>;
  else if(loadError)content=<section className="setup card"><h1>Workspace unavailable</h1><p className="error" role="alert">{loadError}</p><button className="button secondary" onClick={reloadWorkspace}>Try again</button></section>;
  else if(session&&!session.authenticated)content=<section className="setup card"><h1>Welcome to Fivefold.</h1><p className="muted">A little for everything that matters.</p><Auth session={session} onAuth={reloadWorkspace}/></section>;
  else if(!configured)content=<Onboard state={state} commit={commit}/>;
  else if(bucket)content=<BucketPage key={bucket} state={state} bucket={bucket} date={date} show={show} commit={commit}/>;
  else if(page==='activity')content=<Activity state={state} show={show}/>;
  else if(page==='plan')content=<Plan state={state} show={show} commit={commit} date={date}/>;
  else if(page==='accounts')content=<Accounts state={state} show={show} date={date}/>;
  else if(page==='people')content=<People state={state} addContact={()=>show('contact')} addExpense={()=>show('shared')} settle={debt=>setModal({type:'settlement',debt})}/>;
  else if(page==='insights')content=<Insights state={state}/>;
  else if(page==='settings')content=<Settings state={state} commit={commit} hosted={session?.provider==='sites'} onLogout={logout}/>;
  else content=<Home state={state} show={show} date={date}/>;
  let form:ReactNode;
  if(modal?.type==='salary')form=<SalaryForm state={state} commit={commit} onDone={close}/>;
  if(modal?.type==='account')form=<AccountForm commit={commit} onDone={close}/>;
  if(modal?.type==='contact')form=<ContactForm commit={commit} onDone={modal.afterContact?()=>setModal({type:'shared',draft:modal.draft}):close}/>;
  if(modal?.type==='shared')form=<SharedForm state={state} commit={commit} onDone={close} draft={modal.draft} addContact={()=>setModal({type:'contact',afterContact:true,draft:modal.draft})}/>;
  if(modal?.type==='settlement'&&modal.debt)form=<SettlementForm state={state} debt={modal.debt} commit={commit} onDone={close}/>;
  if(modal?.type==='saving'||modal?.type==='withdraw'){
    const bucket=modal.preset?.bucket;
    if(bucket==='grow'||bucket==='protect') form=<SavingForm state={state} bucket={bucket} withdraw={modal.type==='withdraw'} commit={commit} onDone={close}/>;
  }
  if(modal?.type==='bill')form=<BillForm state={state} bucket={modal.preset?.bucket} commit={commit} onDone={close}/>;
  if(modal?.type==='billAmount')form=<BillAmountForm bill={modal.record as Bill} commit={commit} onDone={close}/>;
  if(modal?.type==='removeBill')form=<RemoveBillForm bill={modal.record as Bill} commit={commit} onDone={close}/>;
  const billPayment=modal?.type==='billPayment'?modal.record as Entry:modal?.type==='pay'?(modal.record as Occurrence).payment:undefined;
  if(billPayment) form=<BillPaymentEdit entry={billPayment} commit={commit} onDone={close}/>;
  else if(modal?.type==='pay')form=<PaymentForm state={state} bill={modal.record as Occurrence} commit={commit} onDone={close}/>;
  if(modal?.type==='move')form=<TransferForm state={state} commit={commit} onDone={close}/>;
  if(modal?.type==='notifications')form=pending.length?<div className="notification-list">{pending.map(b=><button className="ledger-row" key={b.key} onClick={()=>show('pay',b)}><span className="icon-chip"><CalendarClock size={17}/></span><span className="row-name"><strong>{b.name}</strong><small>{b.date<today()?'Overdue':'Due'} {shortDate(b.date)}</small></span><strong>{money(b.amount)}</strong></button>)}</div>:<p className="muted">You have no bills due in the next five days.</p>;
  if(modal&&['entry','food','transfer','adjustment','edit'].includes(modal.type)){
    const entry=modal.type==='edit'?modal.record as Entry:undefined;
    form=remove&&entry?<Form label="Delete transaction" onSubmit={async()=>{await commit({type:'deleteEntry',id:entry.id});close();}}><p>This removes {entry.description} and updates the balances and budget totals.</p><button className="button secondary" type="button" onClick={()=>setRemove(false)}>Cancel</button></Form>:<>
      <EntryForm state={state} entry={entry} preset={modal.type==='food'?{bucket:'live',category:'Food',foodOnly:true}:modal.preset} initialKind={['entry','food'].includes(modal.type)?'expense':modal.type} commit={commit} onDone={close} onShared={modal.type==='entry'?draft=>setModal({type:'shared',draft}):undefined}/>
      {entry&&<div className="edit-actions"><button className="text-link danger" onClick={()=>setRemove(true)}>Delete entry</button></div>}
    </>;
  }
  const Toggle=collapsed?PanelLeftOpen:PanelLeftClose;
  return <div className={'shell'+(collapsed?' collapsed':'')}>
    <aside className={'sidebar'+(mobileMenu?' menu-open':'')}>
      <div className="brand-row"><a className="brand" href="#home" aria-label="Fivefold home"><img src="/fivefold.svg" alt="" width="33" height="33"/><span>fivefold.</span></a><button className="icon-button collapse-button" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}><Toggle size={17}/></button><button className="icon-button close-menu" onClick={()=>setMobileMenu(false)} aria-label="Close menu"><X size={19}/></button></div>
      <div className="side-main">
        {configured&&<button className="button primary add-button" onClick={()=>show('entry')} title="Add expense"><Plus size={20}/><span>Add expense</span></button>}
        {configured&&<nav aria-label="Main navigation"><span className="nav-title">Workspace</span>{nav(mainNav)}<span className="nav-title lower">Manage</span>{nav(extraNav)}</nav>}
      </div>
      <div className="side-foot">
      {configured&&<button className="workspace-user" onClick={()=>go('settings')} title="Open settings"><span className="avatar">{state.profile?.name.slice(0,1).toUpperCase()}</span><span className="user-label"><strong>{state.profile?.name}</strong><small>Personal workspace</small></span><ChevronsUpDown size={15}/></button>}</div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="top-inner"><div className="top-leading"><button className="icon-button mobile-menu-button" onClick={()=>setMobileMenu(!mobileMenu)} aria-label="Open navigation"><Menu size={23}/></button><a className="brand mobile-brand" href="#home"><img src="/fivefold.svg" alt="" width="30" height="30"/><span>fivefold.</span></a><span className="breadcrumb">{configured?(bucket?state.envelopes.find(e=>e.id===bucket)?.name:[...mainNav,...extraNav].find(n=>n.id===page)?.name):session?.authenticated?'Setup':'Welcome'}</span></div>
      <div className="top-actions-group">{session?.authenticated&&<span className="workspace-label"><ShieldCheck size={14}/>Private workspace</span>}{session?.authenticated&&!configured&&(!loading)&&(session.provider==='sites'?<a className="button secondary" href="/signout-with-chatgpt?returnTo=/" target="_top">Sign out</a>:<button className="button secondary" onClick={logout}>Sign out</button>)}
        {configured&&<><span className="top-rule"/><button className="icon-button theme-button" aria-label={state.theme==='dark'?'Use light theme':'Use dark theme'} onClick={()=>commit({type:'theme',theme:state.theme==='dark'?'light':'dark'}).catch(e=>notify(e.message))}>{state.theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</button><button className="icon-button bell-button" aria-label={pending.length?pending.length+' bill reminders':'Notifications'} onClick={()=>show('notifications')}><Bell size={19}/>{pending.length>0&&<i/>}</button></>}
      </div></div></header>
      <main className="main-content" id="main">{content}</main>
      {configured&&<><button className="fab primary" aria-label="Add expense" onClick={()=>show('entry')}><Plus size={25}/></button><nav className="mobile-nav" aria-label="Mobile navigation">{nav(mainNav)}</nav></>}
    </div>
    {modal&&<Dialog key={modal.type} title={remove?'Delete transaction?':billPayment?modalTitles.billPayment:modalTitles[modal.type]} close={close}>{form}</Dialog>}
    {notice&&<div className="toast" role="status">{notice}</div>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
