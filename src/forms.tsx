import { useState, type FormEvent, type ReactNode } from 'react';
import { allocate, incomeTypes, paise, today, accountTypes, categoryOptions, liveGroup } from '../server/finance.mjs';
import { amountText, money, shortDate } from './format';
import type { Bill, Bucket, Commit, Entry, Envelope, Occurrence, State } from './types';

const field = (data:FormData,key:string) => String(data.get(key)??'');
const value = (data:FormData,key:string) => paise(field(data,key)||'0');
const num = (data:FormData,key:string) => Number(data.get(key));
export const moneyFields={type:'text',inputMode:'decimal',placeholder:'0.00',pattern:'[0-9]{1,10}([.][0-9]{1,2})?'} as const;

export function Form({children,submit,onSubmit,label='Save',className=''}:{children:ReactNode;submit?:boolean;onSubmit:(form:FormData)=>Promise<void>;label?:string;className?:string}){
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  async function handle(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    setBusy(true);setError('');
    try{await onSubmit(new FormData(e.currentTarget));}catch(err){setError(err instanceof Error?err.message:'Could not save. Try again.');}
    finally{setBusy(false);}
  }
  return <form className={className+' form'} onSubmit={handle}>{children}{error&&<p role="alert" className="error">{error}</p>}{submit!==false&&<button className="button primary" disabled={busy}>{busy?'Saving…':label}</button>}</form>;
}
export function Field({title,children}:{title:string;children:ReactNode}){return <label className="field"><span>{title}</span>{children}</label>;}
function AccountSelect({state,name='account',selected,salary=false}:{state:State;name?:string;selected?:string;salary?:boolean}){
  return <select name={name} defaultValue={selected} required>{state.accounts.filter(a=>!salary||a.type==='Bank'||a.type==='Cash').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>;
}
export type EntryPreset = {bucket?:Bucket;category?:string;foodOnly?:boolean;account?:string;to?:string};

export function EntryForm({state,commit,entry,initialKind,preset,onDone}:{state:State;commit:Commit;entry?:Entry;initialKind?:string;preset?:EntryPreset;onDone:()=>void}){
  const [kind,setKind]=useState(entry?.type??initialKind??'expense');
  const allOptions=categoryOptions(state);
  const filtered=allOptions.filter(c=>preset?.foodOnly
    ? (c.id==='live'||['Food','Groceries'].includes(c.category))&&['food','groceries'].includes(liveGroup(c.category))
    : !preset?.bucket||c.id===preset.bucket);
  const options=filtered.length?filtered:allOptions;
  const desired=entry?.category??preset?.category;
  const [category,setCategory]=useState(options.some(c=>c.category===desired)?desired!:options[0]?.category??'');
  const [chosen,setChosen]=useState(entry?.envelope??preset?.bucket??'');
  const mapping=options.find(c=>c.category===category)?.id;
  const isSpending=kind==='expense'||kind==='refund';
  return <Form label={entry?'Save changes':'Add transaction'} onSubmit={async f=>{
    const cat=kind==='income'?field(f,'incomeCategory'):category;
    await commit({type:'entry',id:entry?.id,kind,category:cat,envelope:chosen||mapping,description:field(f,'description').trim()|| (isSpending?cat:kind==='income'?cat:kind==='transfer'?'Account transfer':'Balance adjustment'),amount:value(f,'amount'),account:field(f,'account'),to:field(f,'to'),date:field(f,'date'),notes:field(f,'notes'),need:field(f,'need'),direction:field(f,'direction')});onDone();
  }}>
    {!preset&&<div className="segmented entry-types">{[['expense','Expense'],['income','Income'],['transfer','Transfer'],['refund','Refund'],['adjustment','Adjust']].map(([k,title])=><button type="button" key={k} onClick={()=>setKind(k)} aria-pressed={kind===k}>{title}</button>)}</div>}
    <div className="form-grid">
      <Field title="Amount (₹)"><input {...moneyFields} name="amount" defaultValue={entry&&amountText(entry.amount)} required autoFocus /></Field>
      <Field title="Date"><input type="date" name="date" defaultValue={entry?.date??today()} max={today()} required/></Field>
      <Field title={kind==='transfer'?'From account':'Account'}><AccountSelect state={state} selected={entry?.account??preset?.account??state.accounts.find(a=>a.id!==preset?.to)?.id}/></Field>
      {kind==='transfer'&&<Field title="To account"><AccountSelect state={state} name="to" selected={entry?.to??preset?.to??state.accounts.find(a=>a.id!==preset?.account&&a.id!==state.accounts[0]?.id)?.id??state.accounts.find(a=>a.id!==preset?.account)?.id}/></Field>}
      {kind==='adjustment'&&<Field title="Direction"><select name="direction" defaultValue={entry&&entry.amount<0?'decrease':'increase'}><option value="increase">Increase balance</option><option value="decrease">Decrease balance</option></select></Field>}
      {isSpending&&<Field title="Category"><select value={category} onChange={e=>{setCategory(e.target.value);setChosen(preset?.bucket??'');}} required>{options.map(c=><option key={c.category}>{c.category}</option>)}</select></Field>}
      {kind==='income'&&<Field title="Income source"><select name="incomeCategory" defaultValue={entry?.category}>{incomeTypes.map(t=><option key={t}>{t}</option>)}</select></Field>}
    </div>
    <Field title="Description (optional)"><input name="description" maxLength={100} defaultValue={entry?.description} placeholder="What was it for?"/></Field>
    <details><summary>More details</summary><div className="form-grid detail-fields">
      {isSpending&&<>
        <Field title="Envelope"><select value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">Auto · {state.envelopes.find(e=>e.id===mapping)?.name}</option>{state.envelopes.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
        <Field title="Need or want"><select name="need" defaultValue={entry?.need??(mapping==='enjoy'?'Want':'Need')} key={mapping}><option>Need</option><option>Want</option></select></Field>
      </>}
      <Field title="Notes"><input name="notes" maxLength={500} defaultValue={entry?.notes??''}/></Field>
    </div></details>
  </Form>;
}

export function BudgetFields({envelopes,onChange,compact=false}:{envelopes:Envelope[];onChange:(rows:Envelope[])=>void;compact?:boolean}){
  const update=(id:string,change:Partial<Envelope>)=>onChange(envelopes.map(e=>e.id===id?{...e,...change}:e));
  return <div className="budget-fields">{envelopes.map(e=><div key={e.id} className={'budget-config '+e.id}>
    <span className="envelope-dot"/>
    <Field title={compact?e.name:'Envelope name'}>{compact?<input aria-label={e.name+' allocation'} type="number" min="0" max="100" value={e.pct} onChange={v=>update(e.id,{pct:Number(v.target.value)})} required/>:<input value={e.name} maxLength={30} onChange={v=>update(e.id,{name:v.target.value})} required/>}</Field>
    {!compact&&<>
      <Field title="Allocation (%)"><input type="number" min="0" max="100" value={e.pct} onChange={v=>update(e.id,{pct:Number(v.target.value)})} required/></Field>
      <Field title="Rollover"><select value={e.rollover} onChange={v=>update(e.id,{rollover:v.target.value})}><option value="carry">Carry forward</option><option value="none">Reset</option><option value="confirm">Offer transfer to Grow</option></select></Field>
      <Field title="Categories (comma separated)"><input defaultValue={e.categories.join(', ')} onChange={v=>update(e.id,{categories:v.target.value.split(',').map(x=>x.trim()).filter(Boolean)})}/></Field>
    </>}
  </div>)}<p className={envelopes.reduce((n,e)=>n+e.pct,0)===100?'muted':'error'}>Total allocation {envelopes.reduce((n,e)=>n+e.pct,0)}%</p></div>;
}
export function Onboard({state,commit}:{state:State;commit:Commit}){
  const [envelopes,setEnvelopes]=useState(state.envelopes);
  const [salary,setSalary]=useState('');
  let shares:Record<string,number>={};
  try{if(envelopes.reduce((n,e)=>n+e.pct,0)===100) shares=allocate(paise(salary||'0'),envelopes);}catch{}
  return <section className="setup card"><h1>Make Fivefold yours.</h1><p className="muted">Start with what you know. You can update your plan as you go.</p>
    <Form label="Create my workspace" onSubmit={async f=>commit({type:'onboard',name:field(f,'name'),salary:value(f,'salary'),day:num(f,'day'),opening:value(f,'opening'),savings:value(f,'savings'),essential:value(f,'essential'),accountName:field(f,'accountName'),envelopes})}>
      <div className="form-grid">
        <Field title="Your name"><input name="name" maxLength={60} required autoComplete="given-name"/></Field>
        <Field title="Monthly take-home salary (₹)"><input {...moneyFields} name="salary" value={salary} onChange={e=>setSalary(e.target.value)}/></Field>
        <Field title="Expected salary day"><input type="number" min="1" max="31" name="day" defaultValue="1" required/></Field>
        <Field title="Monthly essentials estimate (₹)"><input {...moneyFields} name="essential"/></Field>
        <Field title="Primary account name"><input name="accountName" placeholder="Salary account" maxLength={100}/></Field>
        <Field title="Current account balance (₹)"><input {...moneyFields} name="opening"/></Field>
        <Field title="Existing savings (₹)"><input {...moneyFields} name="savings"/></Field>
      </div>
      <h2>Preview your envelopes</h2><BudgetFields envelopes={envelopes} onChange={setEnvelopes} compact/>
      <div className="preview-shares">{envelopes.map(e=><div key={e.id} className={e.id}><span className="envelope-dot"/>{e.name}<strong>{money(shares[e.id]??0)}</strong></div>)}</div>
    </Form>
  </section>;
}
export function SalaryForm({state,commit,onDone}:{state:State;commit:Commit;onDone:()=>void}){
  const [salary,setSalary]=useState(amountText(state.profile?.salary??0));
  let shares:Record<string,number>={};try{shares=allocate(paise(salary),state.envelopes);}catch{}
  return <Form label="Confirm salary received" onSubmit={async f=>{await commit({type:'salary',amount:value(f,'salary'),date:field(f,'date'),account:field(f,'account'),rollToGrow:f.has('roll')});onDone();}}>
    <p className="muted">Confirm the amount after it arrives. Fivefold will start a new salary cycle.</p>
    <div className="form-grid"><Field title="Take-home salary (₹)"><input {...moneyFields} name="salary" value={salary} onChange={e=>setSalary(e.target.value)} required/></Field><Field title="Credit date"><input name="date" type="date" defaultValue={today()} max={today()} required/></Field></div>
    <Field title="Deposit account"><AccountSelect state={state} salary/></Field>
    <div className="preview-shares">{state.envelopes.map(e=><div key={e.id} className={e.id}><span className="envelope-dot"/>{e.name}<strong>{money(shares[e.id]??0)}</strong></div>)}</div>
    {state.cycles.length>0&&<label className="check"><input name="roll" type="checkbox"/> Transfer eligible unused budget to Grow</label>}
  </Form>;
}
export function AccountForm({commit,onDone}:{commit:Commit;onDone:()=>void}){
  const [kind,setKind]=useState('Bank');
  return <Form label="Add account" onSubmit={async f=>{await commit({type:'account',name:field(f,'name'),opening:value(f,'opening'),kind});onDone();}}><Field title="Account name"><input name="name" maxLength={100} required/></Field><Field title="Account type"><select value={kind} onChange={e=>setKind(e.target.value)}>{accountTypes.map(x=><option key={x}>{x}</option>)}</select></Field><Field title={kind==='Credit card'?'Outstanding balance (₹)':'Opening balance (₹)'}><input {...moneyFields} name="opening"/></Field></Form>;
}
export function BillForm({state,commit,bucket,onDone}:{state:State;commit:Commit;bucket?:Bucket;onDone:()=>void}){
  const options=categoryOptions(state).filter(c=>!bucket||c.id===bucket);
  const [unit,setUnit]=useState('month');
  return <Form label="Add bill" onSubmit={async f=>{const category=field(f,'category');await commit({type:'bill',name:field(f,'name'),amount:value(f,'amount'),start:field(f,'start'),end:field(f,'end'),unit,interval:unit==='once'?1:num(f,'interval'),account:field(f,'account'),category,envelope:options.find(c=>c.category===category)?.id});onDone();}}>
    <Field title="Bill name"><input name="name" maxLength={100} required/></Field>
    <div className="form-grid">
      <Field title="Expected amount (₹)"><input {...moneyFields} name="amount" required/></Field>
      <Field title="Category"><select name="category" required>{options.map(c=><option key={c.category}>{c.category}</option>)}</select></Field>
      <Field title={unit==='once'?'Due date':'First due date'}><input name="start" type="date" defaultValue={today()} required/></Field>
      <Field title="Repeat"><select value={unit} onChange={e=>setUnit(e.target.value)}><option value="month">Monthly</option><option value="once">One time</option><option value="week">Weekly</option><option value="year">Yearly</option></select></Field>
      {unit!=='once'&&<><Field title="Repeat interval"><input name="interval" type="number" min="1" max="52" defaultValue="1" required/></Field><Field title="End date (optional)"><input name="end" type="date"/></Field></>}
    </div><Field title="Payment account"><AccountSelect state={state}/></Field>
  </Form>;
}
export function BillAmountForm({bill,commit,onDone}:{bill:Bill;commit:Commit;onDone:()=>void}){
  return <Form label="Save expected amount" onSubmit={async f=>{await commit({type:'billAmount',id:bill.id,amount:value(f,'amount')});onDone();}}>
    <p className="muted">{bill.name}. This updates unpaid occurrences.</p>
    <Field title="Expected amount (₹)"><input {...moneyFields} name="amount" defaultValue={amountText(bill.amount)} required/></Field>
  </Form>;
}
export function BillPaymentEdit({entry,commit,onDone}:{entry:Entry;commit:Commit;onDone:()=>void}){
  const [undo,setUndo]=useState(false);
  if(undo) return <Form label="Undo payment" onSubmit={async()=>{await commit({type:'undoBillPayment',id:entry.id});onDone();}}>
    <p>{entry.billCreated?'This removes the recorded expense and restores the bill reservation.':'This unlinks the expense and restores the bill reservation.'}</p><button type="button" className="button secondary" onClick={()=>setUndo(false)}>Cancel</button>
  </Form>;
  return <Form label="Save payment" onSubmit={async f=>{await commit({type:'editBillPayment',id:entry.id,amount:value(f,'amount'),date:field(f,'date')});onDone();}}>
    <p className="muted">{entry.description}</p>
    <div className="form-grid"><Field title="Amount paid (₹)"><input {...moneyFields} name="amount" defaultValue={amountText(entry.amount)} required/></Field><Field title="Payment date"><input name="date" type="date" defaultValue={entry.date} max={today()} required/></Field></div>
    <button className="text-link danger" type="button" onClick={()=>setUndo(true)}>Undo payment</button>
  </Form>;
}
export function PaymentForm({state,bill,commit,onDone}:{state:State;bill:Occurrence;commit:Commit;onDone:()=>void}){
  const [link,setLink]=useState(false);
  const eligible=state.entries.filter(t=>t.type==='expense'&&!t.billKey&&t.account===bill.account&&t.category===bill.category);
  return <Form label={link?'Link expense':'Record payment'} onSubmit={async f=>{await commit({type:'payBill',key:bill.key,entry:link?field(f,'existing'):undefined,amount:link?undefined:value(f,'amount'),date:field(f,'date')});onDone();}}>
    <p className="muted">{bill.name}, due {shortDate(bill.date)}</p>
    {!!eligible.length&&<label className="check"><input type="checkbox" checked={link} onChange={v=>setLink(v.target.checked)}/> Use an expense I already logged</label>}
    {link?<Field title="Existing expense"><select name="existing" required>{eligible.map(t=><option value={t.id} key={t.id}>{t.description} — {money(t.amount)} ({shortDate(t.date)})</option>)}</select></Field>:<div className="form-grid"><Field title="Amount paid (₹)"><input {...moneyFields} name="amount" defaultValue={amountText(bill.amount)} required/></Field><Field title="Payment date"><input name="date" type="date" defaultValue={today()} max={today()} required/></Field></div>}
  </Form>;
}
export function TransferForm({state,commit,onDone}:{state:State;commit:Commit;onDone:()=>void}){
  return <Form label="Move budget" onSubmit={async f=>{await commit({type:'move',from:field(f,'from'),to:field(f,'to'),amount:value(f,'amount')});onDone();}}>
    <div className="form-grid">{['from','to'].map((key,index)=><Field key={key} title={index?'To envelope':'From envelope'}><select name={key} defaultValue={state.envelopes[index].id}>{state.envelopes.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>)}</div>
    <Field title="Amount (₹)"><input {...moneyFields} name="amount" required/></Field>
  </Form>;
}
export function Preferences({state,commit}:{state:State;commit:Commit}){
  return <Form label="Save profile" onSubmit={async f=>commit({type:'profile',name:field(f,'name'),salary:value(f,'salary'),day:num(f,'day'),essential:value(f,'essential')})}>
    <div className="form-grid"><Field title="Name"><input name="name" defaultValue={state.profile?.name} maxLength={60} required/></Field><Field title="Expected salary day"><input name="day" type="number" min="1" max="31" defaultValue={state.profile?.day} required/></Field><Field title="Expected salary (₹)"><input {...moneyFields} name="salary" defaultValue={amountText(state.profile?.salary??0)}/></Field><Field title="Monthly essential costs (₹)"><input {...moneyFields} name="essential" defaultValue={amountText(state.profile?.essential??0)}/></Field></div>
  </Form>;
}
