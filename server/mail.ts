import {customerNumber} from "../shared/customer-number";
import type {MailReferences} from "../shared/mail-template";
import type {Express,Request,Response,NextFunction} from "express";
import {and,desc,eq,sql} from "drizzle-orm";
import {deviceTitle,maintenanceLimit} from "../shared/dashboard";
import {db} from "./db";
import {customers,orders,devices,invoices,invoiceItems,payments,contracts,auditEvents} from "../shared/schema";
import {makeOrderPdf,makeInvoicePdf} from "./pdf";
import {invoiceServiceInfo} from "../shared/document-guards";
import {mailSchema,fingerprint,priorMailDecision,parseMailLog,validRealInvoice,validRealOrder,recipientAllowed,type MailLog,type MailInput} from "./mail-format";
import {mailConfig,mailPublicStatus,sendCustomerMail} from "./mail-transport";
class MailError extends Error{constructor(message:string,public status=400){super(message);}}
const safeJson=(s:string|null)=>{try{return JSON.parse(s||"{}");}catch{return {};}};
const pdfName=(prefix:string,n:string)=>prefix+n.replace(/[^A-Za-z0-9._-]/g,"_")+".pdf";
const wrap=(f:(req:Request,res:Response)=>Promise<unknown>)=>async(req:Request,res:Response,next:NextFunction)=>{try{await f(req,res);}catch(e){if(e instanceof MailError)return res.status(e.status).json({message:e.message});next(e);}};
const now=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});
async function makeAttachments(p:MailInput){
 const [c]=await db.select().from(customers).where(eq(customers.id,p.customerId));
 if(!c)throw new MailError("Kunde nicht gefunden.",404);
 const files:{filename:string;content:Buffer}[]=[];
 const references:MailReferences={customerNumber:customerNumber(c)};
 const i=p.invoiceId?(await db.select().from(invoices).where(eq(invoices.id,p.invoiceId)))[0]:undefined;
 const o=p.orderId?(await db.select().from(orders).where(eq(orders.id,p.orderId)))[0]:undefined;
 if(p.invoiceId&&(!i||i.customerId!==c.id||!validRealInvoice(i)))throw new MailError("Nur ausgestellte, echte Rechnungen dieses Kunden dürfen versendet werden.");
 if(p.orderId&&(!o||o.customerId!==c.id||!validRealOrder(o)))throw new MailError("Dieser Arbeitsbericht kann nicht versendet werden.");
 if(i&&o&&i.orderId!==o.id)throw new MailError("Rechnung und Arbeitsbericht gehören nicht zum selben Auftrag.");
 if(!recipientAllowed(p,c.email))throw new MailError("Abweichende Empfängeradresse nur beim Rechnungsversand oder bei Wartungserinnerungen aus der Wartungsplanung und mit ausdrücklicher Versandbestätigung zulässig. Die Kundenakte bleibt unverändert.");
 if(i){
  const ps=await db.select().from(payments).where(eq(payments.invoiceId,i.id));
  if(p.kind==="payment_reminder"&&(i.status!=="issued"||!i.dueOn||i.dueOn>=now()||i.grossCents-ps.reduce((s,x)=>s+x.amountCents,0)<=0))throw new MailError("Zahlungserinnerung nur bei überfälliger, offener Rechnung möglich.");
  const linked=i.orderId?(await db.select().from(orders).where(eq(orders.id,i.orderId)))[0]:null;
  const linkedNumber=linked&&!linked.number?(await db.select().from(invoices).where(eq(invoices.orderId,linked.id))).filter(x=>x.status!=="draft"&&x.number).sort((a,b)=>a.id-b.id)[0]?.number:undefined;
  const service=invoiceServiceInfo(safeJson(i.customerSnapshot),linked?.scheduledOn,linked?(linked.number||linkedNumber||"A-"+linked.id):undefined);
  references.invoiceNumber=i.number!;references.orderNumber=service.orderNumber||undefined;
  const items=await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId,i.id));
  files.push({filename:pdfName("Rechnung-",i.number!),content:Buffer.from(await makeInvoicePdf({...i,orderNumber:service.orderNumber},items,c,safeJson(i.companySnapshot),service.date,ps))});
 }
 if(o){
  const d=o.deviceId?(await db.select().from(devices).where(eq(devices.id,o.deviceId)))[0]:null;
  const linked=(await db.select().from(invoices).where(eq(invoices.orderId,o.id))).filter(i=>i.status!=="draft"&&i.number).sort((a,b)=>a.id-b.id);
  const number=o.number||linked[0]?.number||"A-"+o.id;
  references.orderNumber=number;
  files.push({filename:pdfName("Arbeitsbericht-",number),content:Buffer.from(await makeOrderPdf({...o,reportNumber:number},c,d))});
 }
 if(p.contractId){const [contract]=await db.select().from(contracts).where(eq(contracts.id,p.contractId));if(!contract||contract.customerId!==c.id||contract.status!=="active")throw new MailError("Nur aktive Wartungserinnerungen dieses Kunden können versendet werden.");references.contractLabel=contract.title;}
 if(p.deviceId){const [device]=await db.select().from(devices).where(eq(devices.id,p.deviceId));if(!device||device.customerId!==c.id||!device.nextServiceOn||device.nextServiceOn>maintenanceLimit(now()))throw new MailError("Nur fällige Geräte dieses Kunden können erinnert werden.");const active=await db.select({id:contracts.id}).from(contracts).where(and(eq(contracts.deviceId,device.id),eq(contracts.customerId,c.id),eq(contracts.status,"active")));if(active.length)throw new MailError("Für dieses Gerät besteht bereits eine aktive Wartungserinnerung. Bitte die Wartungsplanung verwenden.");references.deviceLabel=deviceTitle(device);}
 if(files.reduce((s,f)=>s+f.content.length,0)>10*1024*1024)throw new MailError("PDF-Anhänge überschreiten 10 MB.",413);
 return {files,references};
}
export function registerMail(app:Express){
 app.get("/api/mail/status",(_req,res)=>res.json(mailPublicStatus()));
 app.get("/api/mail/history/:customerId",wrap(async(req,res)=>{
  const n=Number(req.params.customerId);if(!Number.isSafeInteger(n)||n<1||n>2147483647)throw new MailError("Ungültiger Kunde.");
  const rows=await db.select().from(auditEvents).where(and(eq(auditEvents.entity,"email"),eq(auditEvents.entityId,n))).orderBy(desc(auditEvents.id)).limit(100);
  res.json(rows.flatMap(r=>{const p=parseMailLog(r.summary);return p?[{id:r.id,createdAt:r.createdAt,status:r.action,recipient:p.recipient,subject:p.subject,kind:p.kind,documents:p.documents}]:[];}));
 }));
 app.post("/api/mail/send",wrap(async(req,res)=>{
  const parsed=mailSchema.safeParse(req.body);if(!parsed.success)throw new MailError("Bitte Empfänger, Dokumente, Betreff und Nachricht prüfen und Versand bestätigen.");
  const cfg=mailConfig();if(!cfg)throw new MailError("E-Mail-Versand noch nicht eingerichtet. MAIL_PROVIDER und Zugangsdaten bei Render hinterlegen.",503);
  const p=parsed.data,{files,references}=await makeAttachments(p);
  const metadata:MailLog={requestId:p.requestId,fingerprint:fingerprint(p),recipient:p.recipient,subject:p.subject,kind:p.kind,documents:files.map(f=>f.filename),provider:cfg.provider};
  // Durable outbox marker before contacting the provider. No automatic retries.
  const row=await db.transaction(async tx=>{
   await tx.execute(sql`SELECT pg_advisory_xact_lock(768421914,${p.customerId})`);
   const prior=await tx.select().from(auditEvents).where(and(eq(auditEvents.entity,"email"),eq(auditEvents.entityId,p.customerId))).orderBy(desc(auditEvents.id));
   const decision=priorMailDecision(prior,p);
   if(decision==="same_request")throw new MailError("Dieser Versandauftrag wurde bereits erfasst. Bitte Versandverlauf prüfen.",409);
   if(decision==="pending")throw new MailError("Ein identischer Versand läuft möglicherweise noch. Bitte mindestens fünf Minuten warten und den Versand beim Anbieter prüfen.",409);
   if(decision==="confirm_repeat")throw new MailError("Identische E-Mail bereits erfasst. Für einen erneuten Versand ausdrücklich bestätigen.",409);
   const [created]=await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"email",entityId:p.customerId,action:"pending",summary:JSON.stringify(metadata)}).returning();return created;
  });
  let messageId:string;
  try{const result=await sendCustomerMail(cfg,{recipient:p.recipient,subject:p.subject,body:p.body,attachments:files,requestId:p.requestId,kind:p.kind,references,invoice:!!p.invoiceId,report:!!p.orderId});messageId=result.messageId;}
  catch(e){console.error("E-Mail Versandstatus unklar",{name:e instanceof Error?e.name:"unknown"});await db.update(auditEvents).set({action:"unknown"}).where(eq(auditEvents.id,row.id));throw new MailError("Versand nicht bestätigt. Bitte beim Postfach bzw. Versanddienst prüfen, bevor du erneut sendest.",502);}
  try{await db.update(auditEvents).set({action:"sent",summary:JSON.stringify({...metadata,messageId})}).where(eq(auditEvents.id,row.id));}
  catch{throw new MailError("Versanddienst nahm die Nachricht an, aber das Protokoll konnte nicht aktualisiert werden. Nicht erneut senden; Verlauf beim Anbieter prüfen.",503);}
  res.json({ok:true,message:"E-Mail vom Versanddienst angenommen."});
 }));
}
