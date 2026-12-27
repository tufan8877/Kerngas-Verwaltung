import {test} from "node:test";
import {strict as assert} from "node:assert";
import {testOrderSchema,testInvoiceSchema,testOrderNumber,testInvoiceNumber,buildTestInvoice,addTestPayment,voidTestInvoice,testBalance,testCustomer} from "../shared/test-mode";
import {makeInvoicePdf,makeOrderPdf} from "../server/pdf";
import {PDFDocument} from "pdf-lib";
const input=testInvoiceSchema.parse({taxMode:"regular",method:"open",items:[{description:"Testleistung",quantity:1,unitPrice:179}]});
const order={device:"Testgerät",type:"Überprüfung",serviceDate:"2026-12-27",description:"Test",findings:"",workDone:"Test",laborMinutes:60};
const company={companyName:"KERNGAS",iban:"REAL-IBAN",bic:"REAL-BIC"};
test("test identifiers and payloads are separated from actual IDs",()=>{
 assert.equal(testOrderNumber(1),"TEST-A-00001");
 assert.equal(testInvoiceNumber(1,2),"TEST-R-00001-02");
 assert.ok(testOrderSchema.safeParse(order).success);
 assert.equal(testOrderSchema.safeParse({...order,customerId:7}).success,false);
 assert.equal(testInvoiceSchema.safeParse({...input,orderId:7}).success,false);
 assert.ok(testOrderSchema.safeParse({...order,customerSignature:"data:image/png;base64,AAAA"}).success);
 assert.equal(testOrderSchema.safeParse({...order,customerSignature:"https://example.com"}).success,false);
});
test("test invoice totals and fictional bank data",()=>{
 const i=buildTestInvoice(input,"2026-12-27",company);
 assert.equal(i.netCents,17900);assert.equal(i.vatCents,3580);assert.equal(i.grossCents,21480);
 assert.equal(i.dueOn,"2027-01-10");
 assert.notEqual(i.companySnapshot.iban,company.iban);
 assert.notEqual(i.companySnapshot.bic,company.bic);
 const k=buildTestInvoice({...input,taxMode:"small_business",method:"cash"},"2026-12-27",company);
 assert.equal(k.grossCents,17900);assert.equal(k.status,"paid");assert.equal(testBalance(k),0);
});
test("simulated payments and cancellation respect invoice status",()=>{
 const i=buildTestInvoice(input,"2026-12-27",company);
 const partial=addTestPayment(i,{method:"bank",amountCents:10000});
 assert.equal(testBalance(partial),11480);assert.equal(partial.status,"issued");
 assert.throws(()=>voidTestInvoice(partial));assert.throws(()=>addTestPayment(partial,{method:"card",amountCents:11481}));
 const paid=addTestPayment(partial,{method:"card",amountCents:11480});
 assert.equal(paid.status,"paid");assert.equal(testBalance(paid),0);assert.throws(()=>addTestPayment(paid,{method:"cash",amountCents:1}));
 const v=voidTestInvoice(i);assert.equal(v.status,"void");assert.equal(testBalance(v),0);assert.throws(()=>voidTestInvoice(v));
});
test("both test document PDFs can be generated without actual customer information",async()=>{
 const i=buildTestInvoice(input,"2026-12-27",company);
 const pdf=await makeInvoicePdf({...i,isTest:true,number:testInvoiceNumber(1,1),orderNumber:testOrderNumber(1),customerSnapshot:{name:testCustomer.name,address:"Musterstraße 1, 1010 Wien"}},i.items,testCustomer,i.companySnapshot,order.serviceDate,i.payments);
 const report=await makeOrderPdf({...order,isTest:true,reportNumber:testOrderNumber(1),scheduledOn:order.serviceDate,status:"done",technician:"Testtechniker"},testCustomer,{manufacturer:order.device});
 assert.ok((await PDFDocument.load(pdf)).getPageCount()>0);
 assert.ok((await PDFDocument.load(report)).getPageCount()>0);
});
