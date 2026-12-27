import type {Express,Request,Response,NextFunction} from "express";
import {z} from "zod";
import {eq,desc} from "drizzle-orm";
import {db} from "./db";
import {customers,orders,invoices,invoiceItems,invoiceSequences,payments,expenses,settings,contracts,devices,auditEvents,attachments} from "../shared/schema";
import {makeInvoicePdf,sendPdf} from "./pdf";
import {mayDeleteDraft,validServiceDate,invoiceServiceInfo} from "../shared/document-guards";
import {PDFDocument} from "pdf-lib";
import {buildAccounting,parsePeriod,type Period} from "./accounting-report";
import {makeAccountingPdf,type ReportSection,type DocumentResult} from "./accounting-pdf";

type H=(req:Request,res:Response,next:NextFunction)=>Promise<unknown>;
const wrap=(f:H)=>(req:Request,res:Response,next:NextFunction)=>{Promise.resolve(f(req,res,next)).catch(next);};
const id=(s:string)=>{const n=Number(s);if(!Number.isSafeInteger(n)||n<1)throw new Error("Ungueltige ID");return n;};
const today=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});
const date=z.string().refine(validServiceDate,{message:"Ungültiges Datum"});
const serviceDateSchema=date.refine(d=>d<=today(),{message:"Leistungsdatum darf nicht in der Zukunft liegen"});
const euro=(n:number)=>(n/100).toFixed(2);
const safeJson=(s:string|null)=>{try{return JSON.parse(s||"{}")}catch{return {}}};
const settingSchema=z.object({
 companyName:z.string().min(2).max(200),address:z.string().max(400),phone:z.string().max(100),
 email:z.string().max(200),website:z.string().max(200),iban:z.string().max(100),bic:z.string().max(50),
 uid:z.string().max(50),taxMode:z.enum(["unset","regular","small_business"]),
 invoicePrefix:z.preprocess(v=>typeof v==="string"?(v.trim().toUpperCase()||"KG"):v,z.string().regex(/^[A-Z0-9-]{1,10}$/)),footer:z.string().max(500)
}).strict();
const defaults={companyName:"KERNGAS Gasgeraeteservice",address:"",phone:"",email:"",website:"kerngas.at",iban:"",bic:"",uid:"",taxMode:"unset" as const,invoicePrefix:"KG",footer:""};
const draftSchema=z.object({
 customerId:z.coerce.number().int().positive(),orderId:z.coerce.number().int().positive(),
 notes:z.string().max(2000).optional(),serviceDate:serviceDateSchema,
 method:z.enum(["cash","card","bank","open"]).default("open"),
 items:z.array(z.object({description:z.string().trim().min(2).max(700),
 quantity:z.number().positive().max(9999),unitPrice:z.number().min(0).max(1e7)}).strict()).min(1).max(80)
}).strict();
const paymentSchema=z.object({amountCents:z.coerce.number().int().positive(),paidOn:date,method:z.enum(["cash","card","bank"]),reference:z.string().max(150).nullable().optional()}).strict();
const expenseSchema=z.object({
 supplier:z.string().trim().min(2).max(200),description:z.string().trim().min(2).max(400),
 category:z.string().min(2).max(120),issuedOn:date,paidOn:date.nullable().optional(),
 grossCents:z.coerce.number().int().positive(),vatCents:z.coerce.number().int().min(0),
 method:z.enum(["cash","card","bank"]),notes:z.string().max(1000).nullable().optional()
}).strict().refine(x=>x.vatCents<=x.grossCents,{message:"Vorsteuer kann nicht groesser als Brutto sein"});
async function audit(req:Request,entity:string,entityId:number,action:string,summary=""){await db.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity,entityId,action,summary});}
async function loadInvoices(){
 const list=await db.select().from(invoices).orderBy(desc(invoices.id));
 const allPayments=await db.select().from(payments);
 const byInvoice=new Map<number,number>();
 for(const p of allPayments)byInvoice.set(p.invoiceId,(byInvoice.get(p.invoiceId)||0)+p.amountCents);
 return list.map(i=>({...i,paidCents:byInvoice.get(i.id)||0,balanceCents:Math.max(0,i.grossCents-(byInvoice.get(i.id)||0))}));
}
async function accounting(period:Period){
 const [ps,es,inv,docs]=await Promise.all([db.select().from(payments),db.select().from(expenses),db.select().from(invoices),db.select().from(attachments)]);
 return {report:buildAccounting(period,inv,ps,es,docs),ps,inv,docs};
}
const requestedPeriod=(req:Request)=>parsePeriod(req.query.year,req.query.month,Number(today().slice(0,4)));
const requestedReserve=(req:Request)=>{const n=Number(req.query.reserve);return req.query.reserve!==undefined&&Number.isFinite(n)&&n>=0&&n<=100?n:undefined;};
async function fetchAccountingAttachment(path:string){
 const base=String(process.env.SUPABASE_URL||"").replace(/\/$/,""),token=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!token)throw new Error("Storage nicht eingerichtet");
 if(!/^(invoice|expense)\/\d+\/[a-f0-9-]+\.(pdf|jpg|png|webp)$/.test(path))throw new Error("Ungültiger Belegpfad");
 const r=await fetch(base+"/storage/v1/object/kerngas-private/"+path,{headers:{apikey:token,Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error("Beleg nicht verfügbar");
 const bytes=new Uint8Array(await r.arrayBuffer());
 if(bytes.length>8*1024*1024)throw new Error("Beleg zu groß");
 return bytes;
}
export function registerBilling(app:Express){
 app.get("/api/settings",wrap(async(_req,res)=>{const [s]=await db.select().from(settings).where(eq(settings.id,1));res.json(s||{id:1,...defaults});}));
 app.put("/api/settings",wrap(async(req,res)=>{const parsed=settingSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({message:"Ungültige Firmeneinstellungen: "+parsed.error.issues.map(x=>x.path.join(".")+": "+x.message).join("; ")});const p=parsed.data;const row=await db.transaction(async tx=>{const [saved]=await tx.insert(settings).values({id:1,...p}).onConflictDoUpdate({target:settings.id,set:p}).returning();await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"settings",entityId:1,action:"updated",summary:""});return saved;});res.json(row);}));

 app.delete("/api/invoices/:id/test",wrap(async(req,res)=>{
 if(!["ENTWURF","TESTRECHNUNG"].includes(req.body?.confirmation))return res.status(400).json({message:"Bestätigung erforderlich."});
 const n=id(req.params.id);const removed=await db.transaction(async tx=>{
  const [inv]=await tx.select().from(invoices).where(eq(invoices.id,n)).for("update");if(!inv)return "missing";
  const ps=await tx.select().from(payments).where(eq(payments.invoiceId,n));
  const docs=await tx.select().from(attachments).where(eq(attachments.relatedId,n));
  if(!mayDeleteDraft(inv,ps.length>0,docs.some(a=>a.relatedType==="invoice")))return "protected";
  await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId,n));await tx.delete(invoices).where(eq(invoices.id,n));
  await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"invoice",entityId:n,action:"draft_deleted",summary:"Nicht ausgestellter Entwurf"});return "deleted";
  });if(removed==="missing")return res.status(404).json({message:"Rechnung nicht gefunden"});
  if(removed==="protected")return res.status(409).json({message:"Nur nicht ausgestellte Entwürfe ohne Zahlungen und Dokumente können gelöscht werden."});
  return res.json({ok:true});
 }));
 app.get("/api/invoices",wrap(async(_req,res)=>res.json(await loadInvoices())));
 app.post("/api/invoices",wrap(async(req,res)=>{
  const parsed=draftSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({message:"Bitte Rechnungsdaten prüfen: "+parsed.error.issues.map(x=>x.path.join(".")+": "+x.message).join("; ")});const p=parsed.data;
  const [customer]=await db.select().from(customers).where(eq(customers.id,p.customerId));if(!customer)return res.status(404).json({message:"Kunde nicht gefunden"});
  if(p.orderId){const [o]=await db.select().from(orders).where(eq(orders.id,p.orderId));if(!o||o.customerId!==p.customerId)return res.status(400).json({message:"Auftrag gehoert nicht zum Kunden"});}
  const [setting]=await db.select().from(settings).where(eq(settings.id,1));
  const rows=p.items.map(item=>{
   const quantityHundredths=Math.round(item.quantity*100);const unitPriceCents=Math.round(item.unitPrice*100);
   const totalCents=Math.round(quantityHundredths*unitPriceCents/100);
   if(!Number.isSafeInteger(totalCents)||quantityHundredths<1)throw new Error("Ungueltige Rechnungsposition");
   return {description:item.description,quantityHundredths,unitPriceCents,totalCents};
  });
  const initialNetCents=rows.reduce((s,r)=>s+r.totalCents,0);
  const taxMode=setting?.taxMode||"unset";
  const initialVatCents=taxMode==="regular"?Math.round(initialNetCents*.2):0;
  if(!setting||!["regular","small_business"].includes(setting.taxMode)||!setting.address.trim())return res.status(400).json({message:"Bitte zuerst Firmenadresse und Steuerregelung in den Einstellungen speichern."});
  const issued=today(),method=p.method,serviceDate=p.serviceDate;
  const invoice=await db.transaction(async tx=>{
   const [created]=await tx.insert(invoices).values({customerId:p.customerId,orderId:p.orderId||null,notes:p.notes||"",
    taxMode,netCents:initialNetCents,vatCents:initialVatCents,grossCents:initialNetCents+initialVatCents}).returning();
   await tx.insert(invoiceItems).values(rows.map(row=>({invoiceId:created.id,...row})));
   const inv=created;
   const [setting]=await tx.select().from(settings).where(eq(settings.id,1));
   if(!setting||!["regular","small_business"].includes(setting.taxMode)||!setting.address.trim())throw new Error("Firmendaten/Steuerregelung zuerst in Einstellungen vervollstaendigen");
   const [c]=await tx.select().from(customers).where(eq(customers.id,inv.customerId));
   if(!c||!c.street||!c.postalCode||!c.city)throw new Error("Vollstaendige Kundenadresse erforderlich");
   const items=await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId,inv.id));
   const netCents=items.reduce((s,i)=>s+i.totalCents,0);
   const vatCents=setting.taxMode==="regular"?Math.round(netCents*.2):0;
   let number:string|undefined;
    let orderNumber:string|undefined;
    if(inv.orderId){const [order]=await tx.select().from(orders).where(eq(orders.id,inv.orderId)).for("update");
     if(!order||order.customerId!==inv.customerId||order.status==="cancelled")throw new Error("Auftrag nicht verfügbar oder storniert");
     orderNumber=order.number||"A-"+order.id;
     if(order.number){const [used]=await tx.select({id:invoices.id}).from(invoices).where(eq(invoices.number,order.number));if(!used)number=order.number;}}
   if(!number){const year=Number(issued.slice(0,4));
   await tx.insert(invoiceSequences).values({year,lastValue:0}).onConflictDoNothing();
   const [seq]=await tx.select().from(invoiceSequences).where(eq(invoiceSequences.year,year)).for("update");
   const next=seq.lastValue+1;
   await tx.update(invoiceSequences).set({lastValue:next}).where(eq(invoiceSequences.year,year));
   number=issued.slice(0,4)+issued.slice(8,10)+issued.slice(5,7)+String(next).padStart(5,"0");}
   const customerName=c.kind==="business"&&c.companyName?c.companyName:c.name;
   const snapshot={serviceDate,orderNumber:orderNumber||"",name:customerName,address:[c.name!==customerName?c.name:"",c.street,[c.postalCode,c.city].join(" "),c.stair?"Stiege "+c.stair:"",c.door?"Top "+c.door:""].filter(Boolean).join(", ")};
   const due=new Date(issued+"T12:00:00Z");due.setUTCDate(due.getUTCDate()+14);
   const [saved]=await tx.update(invoices).set({number,status:"issued",issuedOn:issued,dueOn:due.toISOString().slice(0,10),
    taxMode:setting.taxMode,netCents,vatCents,grossCents:netCents+vatCents,
    customerSnapshot:JSON.stringify(snapshot),companySnapshot:JSON.stringify(setting)}).where(eq(invoices.id,inv.id)).returning();
   await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"invoice",entityId:saved.id,action:"issued",summary:saved.number||""});
    if(method!=="open"&&saved.grossCents>0){await tx.insert(payments).values({invoiceId:saved.id,amountCents:saved.grossCents,paidOn:issued,method});await tx.update(invoices).set({status:"paid"}).where(eq(invoices.id,saved.id));return {...saved,status:"paid"};}
   return saved;
  });
  res.status(201).json(invoice);
 }));
 app.post("/api/invoices/:id/issue",wrap(async(req,res)=>{
  const invoiceId=id(req.params.id),issued=today();
  const parsed=z.object({method:z.enum(["cash","card","bank","open"]).default("open"),serviceDate:serviceDateSchema}).safeParse(req.body);if(!parsed.success)return res.status(400).json({message:"Bitte ein gültiges Leistungsdatum und Zahlungsstatus angeben."});const {method,serviceDate}=parsed.data;
  const result=await db.transaction(async tx=>{
   const [inv]=await tx.select().from(invoices).where(eq(invoices.id,invoiceId)).for("update");
   if(!inv)throw new Error("Rechnung nicht gefunden");if(inv.status!=="draft")throw new Error("Nur Entwuerfe koennen ausgestellt werden");
   const [setting]=await tx.select().from(settings).where(eq(settings.id,1));
   if(!setting||!["regular","small_business"].includes(setting.taxMode)||!setting.address.trim())throw new Error("Firmendaten/Steuerregelung zuerst in Einstellungen vervollstaendigen");
   const [c]=await tx.select().from(customers).where(eq(customers.id,inv.customerId));
   if(!c||!c.street||!c.postalCode||!c.city)throw new Error("Vollstaendige Kundenadresse erforderlich");
   const items=await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId,invoiceId));
   const netCents=items.reduce((s,i)=>s+i.totalCents,0);
   const vatCents=setting.taxMode==="regular"?Math.round(netCents*.2):0;
   let number:string|undefined;
    let orderNumber:string|undefined;
    if(inv.orderId){const [order]=await tx.select().from(orders).where(eq(orders.id,inv.orderId)).for("update");
     if(!order||order.customerId!==inv.customerId||order.status==="cancelled")throw new Error("Auftrag nicht verfügbar oder storniert");
     orderNumber=order.number||"A-"+order.id;
     if(order.number){const [used]=await tx.select({id:invoices.id}).from(invoices).where(eq(invoices.number,order.number));if(!used)number=order.number;}}
   if(!number){const year=Number(issued.slice(0,4));
   await tx.insert(invoiceSequences).values({year,lastValue:0}).onConflictDoNothing();
   const [seq]=await tx.select().from(invoiceSequences).where(eq(invoiceSequences.year,year)).for("update");
   const next=seq.lastValue+1;
   await tx.update(invoiceSequences).set({lastValue:next}).where(eq(invoiceSequences.year,year));
   number=issued.slice(0,4)+issued.slice(8,10)+issued.slice(5,7)+String(next).padStart(5,"0");}
   const customerName=c.kind==="business"&&c.companyName?c.companyName:c.name;
   const snapshot={serviceDate,orderNumber:orderNumber||"",name:customerName,address:[c.name!==customerName?c.name:"",c.street,[c.postalCode,c.city].join(" "),c.stair?"Stiege "+c.stair:"",c.door?"Top "+c.door:""].filter(Boolean).join(", ")};
   const due=new Date(issued+"T12:00:00Z");due.setUTCDate(due.getUTCDate()+14);
   const [saved]=await tx.update(invoices).set({number,status:"issued",issuedOn:issued,dueOn:due.toISOString().slice(0,10),
    taxMode:setting.taxMode,netCents,vatCents,grossCents:netCents+vatCents,
    customerSnapshot:JSON.stringify(snapshot),companySnapshot:JSON.stringify(setting)}).where(eq(invoices.id,inv.id)).returning();
   await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"invoice",entityId:saved.id,action:"issued",summary:saved.number||""});
    if(method!=="open"&&saved.grossCents>0){await tx.insert(payments).values({invoiceId:saved.id,amountCents:saved.grossCents,paidOn:issued,method});await tx.update(invoices).set({status:"paid"}).where(eq(invoices.id,saved.id));return {...saved,status:"paid"};}
   return saved;
  });
  res.json(result);
 }));
 app.get("/api/invoices/:id/pdf",wrap(async(req,res)=>{
  const [i]=await db.select().from(invoices).where(eq(invoices.id,id(req.params.id)));
  if(!i)return res.status(404).json({message:"Rechnung nicht gefunden"});
  
  const [c]=await db.select().from(customers).where(eq(customers.id,i.customerId));
  const rows=await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId,i.id));
  const order=i.orderId?(await db.select().from(orders).where(eq(orders.id,i.orderId)))[0]:null;
  const linkedNumber=order&&!order.number?(await db.select().from(invoices).where(eq(invoices.orderId,order.id))).filter(x=>x.status!=="draft"&&x.number).sort((a,b)=>a.id-b.id)[0]?.number:undefined;
  const company=i.status==="draft"?(await db.select().from(settings).where(eq(settings.id,1)))[0]:safeJson(i.companySnapshot);const printable=i.status==="draft"?{...i,number:"ENTWURF-"+i.id,customerSnapshot:JSON.stringify({name:c?.name,address:[c?.street,c?.postalCode,c?.city].filter(Boolean).join(" ")}),companySnapshot:JSON.stringify(company||defaults)}:i;const paymentRows=await db.select().from(payments).where(eq(payments.invoiceId,i.id));const service=invoiceServiceInfo(safeJson(printable.customerSnapshot),order?.scheduledOn,order?(order.number||linkedNumber||"A-"+order.id):undefined);sendPdf(res,await makeInvoicePdf({...printable,orderNumber:service.orderNumber},rows,c,company,service.date,paymentRows),(printable.number||"Rechnung")+".pdf");
 }));
 app.get("/api/invoices/:id/items",wrap(async(req,res)=>res.json(await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId,id(req.params.id))))));
 app.post("/api/invoices/:id/payments",wrap(async(req,res)=>{
  const p=paymentSchema.parse(req.body),invoiceId=id(req.params.id);
  const result=await db.transaction(async tx=>{
   const [i]=await tx.select().from(invoices).where(eq(invoices.id,invoiceId)).for("update");
   if(!i||!["issued","paid"].includes(i.status))throw new Error("Rechnung nicht offen oder nicht vorhanden");
   const existing=await tx.select().from(payments).where(eq(payments.invoiceId,invoiceId));
   const paid=existing.reduce((s,x)=>s+x.amountCents,0);
   if(p.amountCents>i.grossCents-paid)throw new Error("Zahlung uebersteigt offenen Betrag");
   const [row]=await tx.insert(payments).values({...p,invoiceId}).returning();
   if(paid+p.amountCents===i.grossCents)await tx.update(invoices).set({status:"paid"}).where(eq(invoices.id,invoiceId));
   await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"invoice",entityId:invoiceId,action:"payment_added",summary:p.method+" "+euro(p.amountCents)});
   return row;
  });
  
  res.status(201).json(result);
 }));
 app.get("/api/payments",wrap(async(_req,res)=>res.json(await db.select().from(payments).orderBy(desc(payments.id)))));
 app.post("/api/invoices/:id/void",wrap(async(req,res)=>{
  const invoiceId=id(req.params.id);
  const result=await db.transaction(async tx=>{
   const [i]=await tx.select().from(invoices).where(eq(invoices.id,invoiceId)).for("update");
   if(!i||i.status!=="issued")throw new Error("Nur ausgestellte, unbezahlte Rechnungen koennen storniert werden");
   const ps=await tx.select().from(payments).where(eq(payments.invoiceId,invoiceId));
   if(ps.length)throw new Error("Rechnung hat Zahlungen. Erst Korrektur/Gutschrift klaeren");
   const [r]=await tx.update(invoices).set({status:"void"}).where(eq(invoices.id,invoiceId)).returning();await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"invoice",entityId:invoiceId,action:"voided",summary:r.number||""});return r;
  });
  res.json(result);
 }));

 app.get("/api/expenses",wrap(async(_req,res)=>res.json(await db.select().from(expenses).orderBy(desc(expenses.id)))));
 app.post("/api/expenses",wrap(async(req,res)=>{const p=expenseSchema.parse(req.body);const [row]=await db.insert(expenses).values({...p,paidOn:p.paidOn||null}).returning();await audit(req,"expense",row.id,"created");res.status(201).json(row);}));
 app.put("/api/expenses/:id",wrap(async(req,res)=>{const p=expenseSchema.innerType().partial().parse(req.body);const [old]=await db.select().from(expenses).where(eq(expenses.id,id(req.params.id)));if(!old)return res.status(404).json({message:"Beleg nicht gefunden"});if((p.vatCents??old.vatCents)>(p.grossCents??old.grossCents))throw new Error("Vorsteuer kann nicht groesser als Brutto sein");const [row]=await db.update(expenses).set(p).where(eq(expenses.id,id(req.params.id))).returning();if(!row)return res.status(404).json({message:"Beleg nicht gefunden"});await audit(req,"expense",row.id,"updated");res.json(row);}));

 app.get("/api/dashboard",wrap(async(_req,res)=>{
  const [cs,ds,os,ct,ivs,ps,es]=await Promise.all([
   db.select().from(customers),db.select().from(devices),db.select().from(orders),db.select().from(contracts),
   db.select().from(invoices),db.select().from(payments),db.select().from(expenses)]);
  const month=today().slice(0,7),paidByInvoice=new Map<number,number>();
  for(const p of ps)paidByInvoice.set(p.invoiceId,(paidByInvoice.get(p.invoiceId)||0)+p.amountCents);
  const openCents=ivs.filter(i=>i.status==="issued").reduce((s,i)=>s+Math.max(0,i.grossCents-(paidByInvoice.get(i.id)||0)),0);
  const incomeCents=ps.filter(p=>p.paidOn.startsWith(month)).reduce((s,p)=>s+p.amountCents,0);
  const expenseCents=es.filter(e=>e.paidOn?.startsWith(month)).reduce((s,e)=>s+e.grossCents,0);
  const soon=today();const limit=new Date(soon+"T12:00:00Z");limit.setUTCDate(limit.getUTCDate()+30);
  const dueContracts=ct.filter(c=>c.status==="active"&&c.nextDueOn<=limit.toISOString().slice(0,10));
  res.json({cashCents:ps.filter(p=>p.method==="cash"&&p.paidOn.startsWith(month)).reduce((s,p)=>s+p.amountCents,0),cardCents:ps.filter(p=>p.method==="card"&&p.paidOn.startsWith(month)).reduce((s,p)=>s+p.amountCents,0),bankCents:ps.filter(p=>p.method==="bank"&&p.paidOn.startsWith(month)).reduce((s,p)=>s+p.amountCents,0),customers:cs.length,devices:ds.length,openOrders:os.filter(o=>!["done","cancelled"].includes(o.status)).length,
   dueContracts:dueContracts.length,openCents,incomeCents,expenseCents,netCashflowCents:incomeCents-expenseCents,
   issuedGrossCents:ivs.filter(i=>["issued","paid"].includes(i.status)&&i.issuedOn?.startsWith(month)).reduce((s,i)=>s+i.grossCents,0),invoiceCount:ivs.filter(i=>["issued","paid"].includes(i.status)).length,activeContracts:ct.filter(c=>c.status==="active").length,recentOrders:os.sort((a,b)=>b.id-a.id).slice(0,6),contractsDue:dueContracts.slice(0,6)});
 }));
 app.get("/api/accounting",wrap(async(req,res)=>{
  const period=requestedPeriod(req);if(!period)return res.status(400).json({message:"Ungültiger Zeitraum"});
  res.json((await accounting(period)).report);
 }));
 app.get("/api/accounting.csv",wrap(async(req,res)=>{
  const period=requestedPeriod(req);if(!period)return res.status(400).json({message:"Ungültiger Zeitraum"});
  const a=(await accounting(period)).report;
  const cell=(s:unknown)=>'"'+String(s??"").replace(/^[\s]*([=+@-])/,"'$&").replace(/"/g,'""')+'"';
  const lines=["Datum;Art;Beleg;Beschreibung;Betrag EUR;USt-Schaetzung EUR;Zahlungsart",
   ...a.entries.map(e=>[e.date,e.type,e.reference,e.description,e.method].map(cell).slice(0,4).concat([euro(e.amountCents).replace(".",","),euro(e.vatCents).replace(".",","),cell(e.method)]).join(";"))];
  res.setHeader("Content-Type","text/csv; charset=utf-8");res.setHeader("Content-Disposition",'attachment; filename="Kerngas-Buchhaltung-'+period.key+'.csv"');
  res.send("\uFEFF"+lines.join("\r\n"));
 }));
 app.get("/api/accounting.pdf",wrap(async(req,res)=>{
  const period=requestedPeriod(req);if(!period)return res.status(400).json({message:"Ungültiger Zeitraum"});
  const section=String(req.query.section||"all");
  if(!["all","journal","invoices","expenses"].includes(section))return res.status(400).json({message:"Ungültiger Bericht"});
  const [{report},[company]]=await Promise.all([accounting(period),db.select().from(settings).where(eq(settings.id,1))]);
  sendPdf(res,await makeAccountingPdf(report,company||defaults,section as ReportSection,[],requestedReserve(req)),"Kerngas-"+section+"-"+period.key+".pdf");
 }));
 app.get("/api/accounting/advisor.pdf",wrap(async(req,res)=>{
  const period=requestedPeriod(req);if(!period)return res.status(400).json({message:"Ungültiger Zeitraum"});
  const [{report,inv,ps,docs},[company]]=await Promise.all([accounting(period),db.select().from(settings).where(eq(settings.id,1))]);
  if(report.invoiceRows.length>200||report.documents.length>100||report.documents.reduce((s,d)=>s+d.size,0)>24*1024*1024)
   return res.status(413).json({message:"Export zu groß. Bitte einzelne Monate oder den Übersichtsbericht herunterladen."});
  const result=await PDFDocument.create(),log:DocumentResult[]=[];
  const append=async(bytes:Uint8Array)=>{const src=await PDFDocument.load(bytes);if(src.getPageCount()>200||result.getPageCount()+src.getPageCount()>500)throw new Error("Seitenlimit erreicht");const pages=await result.copyPages(src,src.getPageIndices());pages.forEach(p=>result.addPage(p));};
  const [allCustomers,allOrders,allItems]=await Promise.all([db.select().from(customers),db.select().from(orders),db.select().from(invoiceItems)]);
  const customerMap=new Map(allCustomers.map(c=>[c.id,c])),orderMap=new Map(allOrders.map(o=>[o.id,o])),invoiceMap=new Map(inv.map(i=>[i.id,i]));
  for(const row of report.invoiceRows){
   const i=invoiceMap.get(row.id)!;const o=i.orderId?orderMap.get(i.orderId):undefined;
   try{const service=invoiceServiceInfo(safeJson(i.customerSnapshot),o?.scheduledOn,o?(o.number||"A-"+o.id):undefined);await append(await makeInvoicePdf({...i,orderNumber:service.orderNumber},allItems.filter(x=>x.invoiceId===i.id),customerMap.get(i.customerId),safeJson(i.companySnapshot),service.date,ps.filter(p=>p.invoiceId===i.id)));log.push({label:row.number,status:"Rechnungs-PDF angefügt"});}
   catch{log.push({label:row.number,status:"Rechnungs-PDF konnte nicht angefügt werden; einzeln herunterladen."});}
  }
  for(const d of report.documents){
   const original=docs.find(x=>x.id===d.id)!;const label="Beleg #"+d.id;
   try{
    const bytes=await fetchAccountingAttachment(original.storagePath);
    await result.attach(bytes,label.replace(" ","-")+"-"+d.filename.replace(/[\/\\]/g,"_"),{mimeType:d.mimeType,description:label});
    if(d.mimeType==="application/pdf"){await append(bytes);log.push({label,status:"PDF-Seiten und Originaldatei enthalten"});}
    else if(d.mimeType==="image/jpeg"||d.mimeType==="image/png"){
     if(result.getPageCount()>=500)throw new Error("Seitenlimit erreicht");
     const img=d.mimeType==="image/jpeg"?await result.embedJpg(bytes):await result.embedPng(bytes);
     const page=result.addPage([595,842]),size=img.scale(Math.min(531/img.width,778/img.height,1));page.drawImage(img,{x:(595-size.width)/2,y:(842-size.height)/2,width:size.width,height:size.height});
     log.push({label,status:"Bildseite und Originaldatei enthalten"});
    }else log.push({label,status:"Originaldatei eingebettet (Anlagen im PDF-Reader öffnen), keine Bildseite"});
   }catch{log.push({label,status:"Nicht vollständig darstellbar oder abrufbar; Original im Dokumentenbereich prüfen."});}
  }
  for(const e of report.expenseRows)if(!report.documents.some(d=>d.relatedType==="expense"&&d.relatedId===e.id))log.push({label:"Ausgabe #"+e.id,status:"Kein Originalbeleg hochgeladen"});
  const cover=await PDFDocument.load(await makeAccountingPdf(report,company||defaults,"all",log,requestedReserve(req)));
  const pages=await result.copyPages(cover,cover.getPageIndices());pages.forEach((p,i)=>result.insertPage(i,p));
  sendPdf(res,await result.save(),"Kerngas-Steuerberater-"+period.key+".pdf");
 }));
 app.get("/api/audit",wrap(async(_req,res)=>res.json((await db.select().from(auditEvents).orderBy(desc(auditEvents.id))).slice(0,100))));
}


