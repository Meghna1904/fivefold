import { Wallet, Sprout, ShieldCheck, BookOpen, Sparkles, ReceiptIndianRupee, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, ShoppingBasket, Coffee, Plug, House, Bus, Music2 } from 'lucide-react';
import type { Entry } from './types';
export const envIcons = {live:Wallet,grow:Sprout,protect:ShieldCheck,learn:BookOpen,enjoy:Sparkles};
export const labels:Record<string,string> = {expense:'Expense',income:'Income',salary:'Salary',refund:'Refund',transfer:'Transfer',adjustment:'Balance update',shared:'Shared expense',settlement:'Repayment'};
const rupees = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2,minimumFractionDigits:0});
const rupeesAndPaise = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2});
export const money = (amount:number) => (amount%100?rupeesAndPaise:rupees).format(amount/100);
const dateFormat = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
export const shortDate = (date:string) => dateFormat.format(new Date(date+'T00:00:00Z'));
export const monthYear = (date:string) => new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
export const amountText = (amount:number) => String(Math.abs(amount)/100);
export function entryIcon(t: Pick<Entry,'type'|'category'>){
  if(t.type==='transfer') return ArrowLeftRight;
  if(t.type==='income'||t.type==='salary'||t.type==='refund') return ArrowDownLeft;
  const icons:Record<string,typeof Wallet>={Dining:Coffee,Food:Coffee,Groceries:ShoppingBasket,Utilities:Plug,Rent:House,Transport:Bus,Books:BookOpen,Entertainment:Music2};
  return icons[t.category]|| (t.type==='adjustment'?ArrowUpRight:ReceiptIndianRupee);
}
