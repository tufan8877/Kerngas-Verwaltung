import type {Express,Request,Response,NextFunction} from "express";
import {desc,eq,sql} from "drizzle-orm";
import {db} from "./db";
import {settings,testCases} from "../shared/schema";
import {addTestPayment,buildTestInvoice,testCustomer,testInvoiceNumber,testInvoiceSchema,testOrderNumber,testOrderSchema,testPaymentSchema,voidTestInvoice,type TestCaseData} from "../shared/test-mode";
import {makeInvoicePdf,makeOrderPdf,sendPdf} from "./pdf";

let initialization:Promise<unknown>|undefined;
// Additive, lazily initialized table. Real tables and numbering are never changed.
function ensureTestTable(){
 if(!initialization)initialization=db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(768421913)`);
  await tx.execute(sql`CREATE TABLE IF NOT EXISTS kg_test_cases (id serial PRIMARY KEY, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await tx.execute(sql`ALTER TABLE kg_test_cases ENABLE ROW LEVEL SECURITY`);
 }).catch(e=>{initialization=undefined;throw e;});
 return initialization;
}
class TestError extends Error{constructor(message:string,public status=400){super(message);}}
const wrap=(f:(req:Request,res:Response)=>Promise<unknown>)=>async(req:Request,res:Response,next:NextFunction)=>{
 try{try{await ensureTestTable();}catch(e){console.error("Testbereich nicht verfügbar",e instanceof Error?e.name:"DB");throw new TestError("Testbereich konnte nicht eingerichtet werden. Bitte Datenbankrechte prüfen.",503);}
 await f(req,res);
 }catch(e){if(e instanceof TestError)return res.status(e.status).json({message:e.message});next(e);}
};
const id=(s:string)=>{const n=Number(s);if(!Number.isSafeInteger(n)||n<1||n>2147483647)throw new TestError("Ungültige Test-ID");return n;};
const today=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});
async function find(n:number){const [row]=await db.select().from(testCases).where(eq(testCases.id,n));if(!row)throw new TestError("Testauftrag nicht gefunden",404);return row;}
async function change(n:number,update:(d:TestCaseData)=>TestCaseData|Promise<TestCaseData>){
 return db.transaction(async tx=>{
  const [row]=await tx.select().from(testCases).where(eq(testCases.id,n)).for("update");
  if(!row)throw new TestError("Testauftrag nicht gefunden",404);
  const data=await update(row.data);const [saved]=await tx.update(testCases).set({data}).where(eq(testCases.id,n)).returning();return saved;
 });
}
function invoiceOf(d:TestCaseData){if(!d.invoice)throw new TestError("Testrechnung nicht gefunden",404);return d.invoice;}
export function registerTestMode(app:Express){
 app.get("/api/test-cases",wrap(async(_req,res)=>{res.json(await db.select().from(testCases).orderBy(desc(testCases.id)));}));
 app.post("/api/test-cases",wrap(async(req,res)=>{
  const p=testOrderSchema.safeParse(req.body);if(!p.success)return res.status(400).json({message:"Bitte die Testauftragsdaten prüfen."});
  if(p.data.serviceDate>today())return res.status(400).json({message:"Leistungsdatum darf nicht in der Zukunft liegen."});
  const [row]=await db.insert(testCases).values({data:{order:p.data,invoice:null,invoiceVersion:0}}).returning();res.status(201).json(row);
 }));
 app.post("/api/test-cases/:id/invoice",wrap(async(req,res)=>{
  const p=testInvoiceSchema.safeParse(req.body);if(!p.success)return res.status(400).json({message:"Bitte die Testrechnungspositionen prüfen."});
  // Read only: a copy of the visual company information; no real records are modified.
  const [s]=await db.select().from(settings).where(eq(settings.id,1));
  const company={companyName:s?.companyName||"KERNGAS Gasgeräteservice",address:s?.address||"Musteradresse, 1010 Wien",phone:s?.phone||"",email:s?.email||"",uid:s?.uid||"",footer:"Ausschließlich zu Testzwecken"};
  const row=await change(id(req.params.id),d=>{
   if(d.invoice)throw new TestError("Für diesen Testauftrag existiert bereits eine Testrechnung.",409);
   return {...d,invoiceVersion:d.invoiceVersion+1,invoice:buildTestInvoice(p.data,today(),company)};
  });res.status(201).json(row);
 }));
 app.post("/api/test-cases/:id/payment",wrap(async(req,res)=>{
  const p=testPaymentSchema.safeParse(req.body);if(!p.success)return res.status(400).json({message:"Ungültige Testzahlung."});
  const row=await change(id(req.params.id),d=>{try{return {...d,invoice:addTestPayment(invoiceOf(d),p.data)};}catch(e){throw new TestError(e instanceof Error?e.message:"Ungültige Testzahlung");}});res.json(row);
 }));
 app.post("/api/test-cases/:id/void",wrap(async(req,res)=>{
  const row=await change(id(req.params.id),d=>{try{return {...d,invoice:voidTestInvoice(invoiceOf(d))};}catch(e){throw new TestError(e instanceof Error?e.message:"Storno nicht möglich");}});res.json(row);
 }));
 app.delete("/api/test-cases/:id/invoice",wrap(async(req,res)=>{
  const row=await change(id(req.params.id),d=>{invoiceOf(d);return {...d,invoice:null};});res.json(row);
 }));
 app.delete("/api/test-cases/:id",wrap(async(req,res)=>{
  if(req.body?.confirmation!=="TESTAUFTRAG")throw new TestError("Bestätigung erforderlich.");
  const [row]=await db.delete(testCases).where(eq(testCases.id,id(req.params.id))).returning({id:testCases.id});
  if(!row)throw new TestError("Testauftrag nicht gefunden",404);res.json({ok:true});
 }));
 app.get("/api/test-cases/:id/invoice.pdf",wrap(async(req,res)=>{
  const row=await find(id(req.params.id)),file=await testInvoiceFile(row);
  sendPdf(res,file.content,file.filename,req.query.preview==="1");
 }));
 app.get("/api/test-cases/:id/order.pdf",wrap(async(req,res)=>{
  const row=await find(id(req.params.id)),file=await testOrderFile(row);
  sendPdf(res,file.content,file.filename,req.query.preview==="1");
 }));
}
type TestRow=Awaited<ReturnType<typeof find>>;
async function testInvoiceFile(row:TestRow){
 const i=invoiceOf(row.data),number=testInvoiceNumber(row.id,row.data.invoiceVersion);
 const invoice={...i,isTest:true,number,orderNumber:testOrderNumber(row.id),customerSnapshot:{name:testCustomer.name,address:testCustomer.street+", "+testCustomer.postalCode+" "+testCustomer.city}};
 return {filename:number+".pdf",content:Buffer.from(await makeInvoicePdf(invoice,i.items,testCustomer,i.companySnapshot,row.data.order.serviceDate,i.payments))};
}
async function testOrderFile(row:TestRow){
 const o=row.data.order,number=testOrderNumber(row.id);
 const order={...o,isTest:true,reportNumber:number,scheduledOn:o.serviceDate,status:"done",technician:"Testtechniker",materialNotes:"Nur Testdaten – kein tatsächlicher Serviceeinsatz."};
 return {filename:number+".pdf",content:Buffer.from(await makeOrderPdf(order,testCustomer,{manufacturer:o.device}))};
}
// The email route may look up only the isolated test table; the same marked PDFs as downloads.
export async function loadTestMailDocuments(selection:{caseId:number;order:boolean;invoice:boolean}){
 await ensureTestTable();
 const [row]=await db.select().from(testCases).where(eq(testCases.id,selection.caseId));
 if(!row||(selection.invoice&&!row.data.invoice))return null;
 const files=[];
 if(selection.order)files.push(await testOrderFile(row));
 if(selection.invoice)files.push(await testInvoiceFile(row));
 return files;
}
