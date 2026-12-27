import {z} from "zod";
import {validServiceDate} from "./document-guards";
export const testCustomer={name:"KERNGAS Testkunde",street:"Musterstraße 1",postalCode:"1010",city:"Wien",phone:"",email:""};
const testSignature=z.string().max(290000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).nullable().optional();
export const testOrderSchema=z.object({
 device:z.string().trim().min(1).max(120),type:z.enum(["Wartung","Reparatur","Störung","Überprüfung","Sonstiges"]),
 serviceDate:z.string().refine(validServiceDate),description:z.string().max(2000),findings:z.string().max(2000),
 workDone:z.string().max(8000),laborMinutes:z.number().int().min(0).max(1440),customerSignature:testSignature,technicianSignature:testSignature
}).strict();
export type TestOrder=z.infer<typeof testOrderSchema>;
export const testInvoiceSchema=z.object({
 taxMode:z.enum(["regular","small_business"]),method:z.enum(["open","cash","bank","card"]),
 items:z.array(z.object({description:z.string().trim().min(2).max(700),quantity:z.number().min(.01).max(999),unitPrice:z.number().min(0).max(100000)}).strict()).min(1).max(80)
}).strict();
export type TestInvoiceInput=z.infer<typeof testInvoiceSchema>;
export const testPaymentSchema=z.object({amountCents:z.number().int().min(1),method:z.enum(["cash","bank","card"])}).strict();
export type TestPayment=z.infer<typeof testPaymentSchema>;
export type TestInvoice={
 status:"issued"|"paid"|"void";issuedOn:string;dueOn:string;taxMode:TestInvoiceInput["taxMode"];
 netCents:number;vatCents:number;grossCents:number;items:{description:string;quantityHundredths:number;unitPriceCents:number;totalCents:number}[];
 payments:TestPayment[];companySnapshot:Record<string,string>
};
export type TestCaseData={order:TestOrder;invoice:TestInvoice|null;invoiceVersion:number};
export type TestCase={id:number;data:TestCaseData;createdAt:string};
export const testOrderNumber=(id:number)=>"TEST-A-"+String(id).padStart(5,"0");
export const testInvoiceNumber=(id:number,version:number)=>"TEST-R-"+String(id).padStart(5,"0")+"-"+String(version).padStart(2,"0");
export function buildTestInvoice(input:TestInvoiceInput,issuedOn:string,company:Record<string,string>):TestInvoice{
 const items=input.items.map(item=>{
  const quantityHundredths=Math.round(item.quantity*100),unitPriceCents=Math.round(item.unitPrice*100);
  return {description:item.description,quantityHundredths,unitPriceCents,totalCents:Math.round(quantityHundredths*unitPriceCents/100)};
 });
 const netCents=items.reduce((sum,i)=>sum+i.totalCents,0),vatCents=input.taxMode==="regular"?Math.round(netCents*.2):0,grossCents=netCents+vatCents;
 const due=new Date(issuedOn+"T12:00:00Z");due.setUTCDate(due.getUTCDate()+14);
 const payments:TestPayment[]=input.method!=="open"&&grossCents>0?[{method:input.method,amountCents:grossCents}]:[];
 // Never use real banking details in a test PDF.
 const companySnapshot={...company,iban:"AT00 0000 0000 0000 0000",bic:"TESTAT00"};
 return {status:payments.length?"paid":"issued",issuedOn,dueOn:due.toISOString().slice(0,10),taxMode:input.taxMode,netCents,vatCents,grossCents,items,payments,companySnapshot};
}
export function testBalance(invoice:TestInvoice){return invoice.status==="void"?0:invoice.grossCents-invoice.payments.reduce((sum,p)=>sum+p.amountCents,0);}
export function addTestPayment(invoice:TestInvoice,payment:TestPayment):TestInvoice{
 if(invoice.status!=="issued"||!Number.isSafeInteger(payment.amountCents)||payment.amountCents<=0||payment.amountCents>testBalance(invoice))throw new Error("Zahlung übersteigt den offenen Testbetrag oder Testrechnung ist nicht offen.");
 return {...invoice,payments:[...invoice.payments,payment],status:payment.amountCents===testBalance(invoice)?"paid":"issued"};
}
export function voidTestInvoice(invoice:TestInvoice):TestInvoice{
 if(invoice.status!=="issued"||invoice.payments.length)throw new Error("Nur unbezahlte offene Testrechnungen können storniert werden.");
 return {...invoice,status:"void"};
}
