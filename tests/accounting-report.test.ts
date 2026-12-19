import {strict as assert} from "node:assert";
import {test} from "node:test";
import {PDFDocument} from "pdf-lib";
import {buildAccounting,parsePeriod} from "../server/accounting-report";
import {makeAccountingPdf} from "../server/accounting-pdf";
import type {invoices,payments,expenses,attachments} from "../shared/schema";
const invoice=(id:number,issuedOn:string,grossCents:number,status="issued")=>({id,number:"R-"+id,issuedOn,grossCents,status,taxMode:"small_business",vatCents:0,customerSnapshot:JSON.stringify({name:"Testkunde "+id})} as typeof invoices.$inferSelect);
const payment=(invoiceId:number,paidOn:string,amountCents:number)=>({invoiceId,paidOn,amountCents,method:"bank"} as typeof payments.$inferSelect);
const expense=(id:number,issuedOn:string,paidOn:string|null,grossCents:number)=>({id,issuedOn,paidOn,grossCents,vatCents:0,method:"cash",supplier:"Testlieferant",description:"Material",category:"Material"} as typeof expenses.$inferSelect);
const doc=(id:number,relatedType:string,relatedId:number)=>({id,relatedType,relatedId,filename:"beleg.pdf",mimeType:"application/pdf",size:123} as typeof attachments.$inferSelect);
test("Monat, Jahr, Teilzahlung, Jahreswechsel und Storno",()=>{
 const inv=[invoice(1,"2026-12-30",17900),invoice(2,"2027-01-02",20000),invoice(3,"2027-01-03",9000,"void"),invoice(4,"2027-01-04",4000,"draft")];
 const ps=[payment(1,"2026-12-30",5000),payment(1,"2027-01-02",12900),payment(2,"2027-01-06",2000)];
 const es=[expense(1,"2026-12-30","2027-01-03",4500),expense(2,"2027-01-03",null,3000),expense(3,"2027-02-01","2027-02-03",800)];
 const docs=[doc(1,"expense",1),doc(2,"invoice",1),doc(3,"customer",1),doc(4,"expense",3)];
 const jan=buildAccounting(parsePeriod(2027,1,2027)!,inv,ps,es,docs);
 assert.equal(jan.incomeCents,14900);assert.equal(jan.expenseCents,4500);assert.equal(jan.cashflowCents,10400);
 assert.equal(jan.openCents,18000);assert.equal(jan.issuedGrossCents,20000);assert.equal(jan.unpaidExpensesCents,3000);
 assert.deepEqual(jan.documents.map(d=>d.id),[1,2]);assert.equal(jan.invoiceRows.length,3);assert.equal(jan.months.length,1);
 const year=buildAccounting(parsePeriod(2027,0,2027)!,inv,ps,es,docs);
 assert.equal(year.expenseCents,5300);assert.equal(year.months.length,12);assert.equal(year.months.reduce((s,m)=>s+m.cashflowCents,0),year.cashflowCents);
 assert.equal(parsePeriod(2027,13,2027),null);assert.equal(parsePeriod(2027.1,0,2027),null);
});
test("PDF-Übersicht, Einzelberichte, leeres Jahr und Seitenwechsel",async()=>{
 const period=parsePeriod(2027,0,2027)!;
 const inv=Array.from({length:110},(_,i)=>invoice(i+1,"2027-01-01",100,"paid"));
 const ps=inv.map(i=>payment(i.id,"2027-01-01",100));
 const data=buildAccounting(period,inv,ps,[],[]);
 for(const section of ["all","journal","invoices","expenses"] as const){
  const pdf=await PDFDocument.load(await makeAccountingPdf(data,{companyName:"KERNGAS Test",address:"Teststraße 1, Wien"},section,[],30));assert(pdf.getPageCount()>0);
  if(section==="journal"||section==="invoices")assert(pdf.getPageCount()>1);
 }
 const blank=buildAccounting(period,[],[],[],[]);
 assert((await PDFDocument.load(await makeAccountingPdf(blank,{companyName:"KERNGAS",address:"Wien"}))).getPageCount()>0);
});
