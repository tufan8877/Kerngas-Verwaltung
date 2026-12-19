import type { invoices, payments, expenses, attachments } from "../shared/schema";

type Invoice=typeof invoices.$inferSelect;
type Payment=typeof payments.$inferSelect;
type Expense=typeof expenses.$inferSelect;
type Attachment=typeof attachments.$inferSelect;
export type Period={year:number;month:number;key:string};
export function parsePeriod(year:unknown,month:unknown,defaultYear:number):Period|null{
 const y=year===undefined?defaultYear:Number(year),m=month===undefined?0:Number(month);
 if(!Number.isInteger(y)||y<2000||y>2200||!Number.isInteger(m)||m<0||m>12)return null;
 return {year:y,month:m,key:String(y)+(m?"-"+String(m).padStart(2,"0"):"")};
}
const sum=<T>(values:T[],value:(v:T)=>number)=>values.reduce((s,v)=>s+value(v),0);
const snapName=(i:Invoice|undefined)=>{try{return String(JSON.parse(i?.customerSnapshot||"{}").name||"");}catch{return "";}};
export function buildAccounting(period:Period,inv:Invoice[],ps:Payment[],es:Expense[],docs:Attachment[]){
 const matches=(d:string|null|undefined)=>!!d&&d.startsWith(period.key);
 const invById=new Map(inv.map(i=>[i.id,i]));
 const pay=ps.filter(p=>matches(p.paidOn));
 const paidExpenses=es.filter(e=>matches(e.paidOn));
 const payIds=new Set(pay.map(p=>p.invoiceId));
 const balances=new Map<number,number>();
 for(const p of ps)balances.set(p.invoiceId,(balances.get(p.invoiceId)||0)+p.amountCents);
 const entries=[
  ...pay.map(p=>({date:p.paidOn,type:"Einnahme",reference:invById.get(p.invoiceId)?.number||"Rechnung #"+p.invoiceId,
   description:[snapName(invById.get(p.invoiceId)),p.reference].filter(Boolean).join(" / ")||"Zahlung",amountCents:p.amountCents,
   vatCents:invById.get(p.invoiceId)?.taxMode==="regular"?Math.round(p.amountCents/6):0,method:p.method})),
  ...paidExpenses.map(e=>({date:e.paidOn!,type:"Ausgabe",reference:"Beleg #"+e.id,description:e.supplier+" – "+e.description,
   amountCents:-e.grossCents,vatCents:-e.vatCents,method:e.method}))
 ].sort((a,b)=>a.date.localeCompare(b.date)||a.reference.localeCompare(b.reference));
 const incomeCents=sum(pay,p=>p.amountCents),expenseCents=sum(paidExpenses,e=>e.grossCents);
 const invoiceRows=inv.filter(i=>i.status!=="draft"&&(matches(i.issuedOn)||payIds.has(i.id))).map(i=>({
  id:i.id,number:i.number||"Rechnung #"+i.id,issuedOn:i.issuedOn,dueOn:i.dueOn,customer:snapName(i),status:i.status,
  grossCents:i.grossCents,vatCents:i.vatCents,taxMode:i.taxMode,paidCents:balances.get(i.id)||0,
  balanceCents:i.status==="void"?0:Math.max(0,i.grossCents-(balances.get(i.id)||0))
 })).sort((a,b)=>(a.issuedOn||"").localeCompare(b.issuedOn||"")||a.id-b.id);
 const expenseRows=es.filter(e=>matches(e.issuedOn)||matches(e.paidOn)).sort((a,b)=>a.issuedOn.localeCompare(b.issuedOn)||a.id-b.id);
 const invoiceIds=new Set(invoiceRows.map(i=>i.id)),expenseIds=new Set(expenseRows.map(e=>e.id));
 const documents=docs.filter(d=>(d.relatedType==="invoice"&&invoiceIds.has(d.relatedId))||(d.relatedType==="expense"&&expenseIds.has(d.relatedId)))
 .map(({id,relatedType,relatedId,filename,mimeType,size})=>({id,relatedType,relatedId,filename,mimeType,size}));
 const categories=Array.from(new Set(paidExpenses.map(e=>e.category))).sort().map(category=>({category,amountCents:sum(paidExpenses.filter(e=>e.category===category),e=>e.grossCents)}));
 const months=Array.from({length:12},(_,i)=>i+1).filter(m=>!period.month||m===period.month).map(month=>{
  const key=String(period.year)+"-"+String(month).padStart(2,"0");
  const inc=sum(pay.filter(p=>p.paidOn.startsWith(key)),p=>p.amountCents),out=sum(paidExpenses.filter(e=>e.paidOn?.startsWith(key)),e=>e.grossCents);
  return {month,incomeCents:inc,expenseCents:out,cashflowCents:inc-out};
 });
 const methods=["cash","card","bank"].map(method=>({method,incomeCents:sum(pay.filter(p=>p.method===method),p=>p.amountCents),expenseCents:sum(paidExpenses.filter(e=>e.method===method),e=>e.grossCents)}));
 return {...period,entries,incomeCents,expenseCents,cashflowCents:incomeCents-expenseCents,
  vatEstimateCents:sum(entries,e=>e.vatCents),invoiceRows,expenseRows,documents,categories,months,methods,
  issuedGrossCents:sum(invoiceRows.filter(i=>matches(i.issuedOn)&&i.status!=="void"),i=>i.grossCents),
  openCents:sum(invoiceRows,i=>i.balanceCents),unpaidExpensesCents:sum(expenseRows.filter(e=>!e.paidOn),e=>e.grossCents)};
}
export type AccountingReport=ReturnType<typeof buildAccounting>;
