import { useState } from 'react';
import { Plus, UsersRound } from 'lucide-react';
import { categoryOptions, paise, today } from '../server/finance.mjs';
import { outstanding } from '../server/shared.mjs';
import { AccountSelect, Field, Form, moneyFields, type ExpenseDraft } from './forms';
import { amountText, money, shortDate } from './format';
import { PageTitle } from './screens';
import type { Commit, Outstanding, State } from './types';

const text=(form:FormData,key:string)=>String(form.get(key)??'');
const readAmount=(form:FormData,key:string)=>paise(text(form,key)||'0');

export function ContactForm({commit,onDone}:{commit:Commit;onDone:()=>void}){
  return <Form label="Save contact" onSubmit={async f=>{await commit({type:'contact',name:text(f,'name')});onDone();}}>
    <Field title="Name"><input name="name" required maxLength={60}/></Field>
  </Form>;
}

export function SharedForm({state,commit,onDone,addContact,draft}:{state:State;commit:Commit;onDone:()=>void;addContact:()=>void;draft?:ExpenseDraft}){
  const [payer,setPayer]=useState('self');
  const [participants,setParticipants]=useState<string[]>([]);
  const [custom,setCustom]=useState(false);
  const contacts=state.contacts??[];
  const people=['self',...participants];
  if(!contacts.length) return <div className="auth-content"><p>Add the person you shared the expense with. They don’t need a Fivefold account.</p><button className="button primary" onClick={addContact}>Add contact</button></div>;
  return <Form label="Record shared expense" onSubmit={async form=>{
    await commit({type:'sharedExpense',amount:readAmount(form,'amount'),category:text(form,'category'),description:text(form,'description'),date:text(form,'date'),
      payer,account:text(form,'account')||undefined,participants:people,split:custom?'custom':'equal',
      shares:custom?Object.fromEntries(people.map(person=>[person,readAmount(form,person)])):undefined});
    onDone();
  }}>
    <div className="form-grid">
      <Field title="Total amount (₹)"><input {...moneyFields} name="amount" defaultValue={draft?.amount} required/></Field>
      <Field title="Category"><select name="category" required defaultValue={draft?.category??''}><option value="">Choose a category</option>{categoryOptions(state).map(option=><option key={option.category}>{option.category}</option>)}</select></Field>
      <Field title="Who paid?"><select value={payer} onChange={e=>setPayer(e.target.value)}><option value="self">I paid</option>{contacts.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></Field>
      {payer==='self'&&<Field title="Payment account"><AccountSelect state={state} selected={draft?.account}/></Field>}
    </div>
    <fieldset className="people-fieldset"><legend>Who shared the expense?</legend><p className="muted">You’re included. Choose the other participants.</p>
      {contacts.map(person=><label key={person.id} className="check"><input type="checkbox" checked={participants.includes(person.id)} onChange={e=>setParticipants(current=>e.target.checked?[...current,person.id]:current.filter(id=>id!==person.id))}/>{person.name}</label>)}
    </fieldset>
    <Field title="Split"><select value={custom?'custom':'equal'} onChange={e=>setCustom(e.target.value==='custom')}><option value="equal">Split equally</option><option value="custom">Enter each share</option></select></Field>
    {custom&&<div className="form-grid">{people.map(id=><Field key={id} title={(id==='self'?'Your share':contacts.find(p=>p.id===id)?.name)+' (₹)'}><input {...moneyFields} name={id} required/></Field>)}</div>}
    <details><summary>Optional details</summary><div className="form-grid detail-fields"><Field title="Description"><input name="description" defaultValue={draft?.description} maxLength={100}/></Field><Field title="Date"><input name="date" type="date" defaultValue={draft?.date||today()} max={today()} required/></Field></div></details>
  </Form>;
}

export function SettlementForm({state,debt,commit,onDone}:{state:State;debt:Outstanding;commit:Commit;onDone:()=>void}){
  const person=state.contacts?.find(p=>p.id===debt.person)?.name;
  return <Form label="Record repayment" onSubmit={async f=>{
    await commit({type:'settlement',expense:debt.expense,person:debt.person,amount:readAmount(f,'amount'),date:text(f,'date'),account:text(f,'account')});
    onDone();
  }}>
    <p>{debt.direction==='owed'?person+' owes you':'You owe '+person} {money(debt.remaining)} for {debt.description}.</p>
    <Field title="Amount repaid (₹)"><input {...moneyFields} name="amount" defaultValue={amountText(debt.remaining)} required/></Field>
    <Field title={debt.direction==='owed'?'Received into':'Paid from'}><AccountSelect state={state}/></Field>
    <Field title="Repayment date"><input type="date" name="date" min={debt.date} max={today()} defaultValue={today()} required/></Field>
  </Form>;
}

export function People({state,addContact,addExpense,settle}:{state:State;addContact:()=>void;addExpense:()=>void;settle:(debt:Outstanding)=>void}){
  const contacts=state.contacts??[];
  const open=(outstanding(state) as Outstanding[]).filter(debt=>debt.remaining>0);
  const name=(id:string)=>contacts.find(p=>p.id===id)?.name??'Contact';
  return <>
    <PageTitle title="People" detail="Split expenses and keep track of who has paid you back." action={<button className="button primary" onClick={addExpense}><Plus size={18}/> Add shared expense</button>}/>
    <dl className="bucket-stats">{(['owed','owe'] as const).map(direction=><div key={direction}><dt>{direction==='owed'?'People owe you':'You owe people'}</dt><dd>{money(open.filter(d=>d.direction===direction).reduce((sum,d)=>sum+d.remaining,0))}</dd></div>)}</dl>
    <div className="bucket-columns">
      <section className="card list-card"><div className="panel-head"><h2>Waiting for repayment</h2></div>{open.length?open.map(debt=><div className="bucket-bill" key={debt.expense+debt.person}>
        <span className="icon-chip"><UsersRound size={16}/></span><span className="row-name"><strong>{debt.direction==='owed'?name(debt.person)+' owes you':'You owe '+name(debt.person)}</strong><small>{debt.description} · {shortDate(debt.date)}{debt.paid?' · '+money(debt.paid)+' repaid':''}</small></span><strong>{money(debt.remaining)}</strong>
        <div className="bill-actions"><button className="button secondary" onClick={()=>settle(debt)}>Record repayment</button></div>
      </div>):<p className="muted bucket-empty">No outstanding repayments.</p>}</section>
      <section className="card detail-panel"><div className="section-head"><h2>Saved contacts</h2><button className="button secondary" onClick={addContact}><Plus size={16}/> Add contact</button></div>
        {contacts.length?<ul className="bucket-items">{contacts.map(person=><li key={person.id}>{person.name}</li>)}</ul>:<p className="muted">Add someone to split your first expense.</p>}
      </section>
    </div>
    <section className="card list-card bucket-list"><div className="panel-head"><h2>Settlement history</h2></div>
      {state.settlements?.length?[...state.settlements].sort((a,b)=>b.date.localeCompare(a.date)).map(payment=><div key={payment.id} className="ledger-row"><span className="row-name"><strong>{payment.direction==='owed'?'Received from ':'Paid to '}{name(payment.person)}</strong><small>{state.sharedExpenses?.find(expense=>expense.id===payment.expense)?.description} · {shortDate(payment.date)}</small></span><strong>{money(payment.amount)}</strong></div>):<p className="muted bucket-empty">No repayments recorded yet.</p>}
    </section>
  </>;
}
