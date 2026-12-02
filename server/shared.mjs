export function splitExpense(amount,participants,custom){
  if(!participants.length||new Set(participants).size!==participants.length) throw new Error('Choose distinct participants.');
  if(custom){
    const values=participants.map(person=>custom[person]);
    if(values.some(n=>!Number.isSafeInteger(n)||n<0)||values.reduce((a,b)=>a+b,0)!==amount) throw new Error('Custom shares must add up exactly to the expense.');
    return Object.fromEntries(participants.map((person,i)=>[person,values[i]]));
  }
  const base=Math.floor(amount/participants.length);
  return Object.fromEntries(participants.map((person,i)=>[person,base+(i<amount%participants.length?1:0)]));
}

export function outstanding(state,date='9999-12-31'){
  const settled=new Map();
  for(const payment of state.settlements??[]){
    if(payment.date>date) continue;
    const key=payment.expense+':'+payment.person;
    settled.set(key,(settled.get(key)??0)+payment.amount);
  }
  return (state.sharedExpenses??[]).filter(expense=>expense.date<=date).flatMap(expense=>expense.debts.map(debt=>{
    const paid=settled.get(expense.id+':'+debt.person)??0;
    return {...debt,expense:expense.id,description:expense.description,date:expense.date,paid,remaining:debt.amount-paid};
  }));
}
