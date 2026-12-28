import type {Express,Request,Response,NextFunction} from "express";
import {z} from "zod";
import {eq,desc,and} from "drizzle-orm";
import {db} from "./db";
import {customers,devices,orders,contracts,auditEvents,invoices,invoiceSequences,attachments} from "../shared/schema";
import {makeOrderPdf,sendPdf} from "./pdf";
import {isSigned,signedOrderChangeAllowed} from "../shared/document-guards";
import {completedMaintenanceDate,maintenanceUpdate,viennaDate} from "../shared/dashboard";

class InputError extends Error {}
type Handler=(req:Request,res:Response,next:NextFunction)=>Promise<unknown>;
const wrap=(fn:Handler)=>(req:Request,res:Response,next:NextFunction)=>{Promise.resolve(fn(req,res,next)).catch(err=>{if(err instanceof InputError)return res.status(400).json({message:err.message});if(err instanceof z.ZodError)return res.status(400).json({message:"Bitte Eingaben prüfen: "+err.issues.map(i=>i.path.join(".")).join(", ")});next(err);});};
const id=(s:string)=>{const n=Number(s);if(!Number.isSafeInteger(n)||n<1)throw new Error("Ungueltige ID");return n;};
const opt=z.string().max(5000).nullable().optional();
const nullableId=z.coerce.number().int().positive().nullable().optional();
const optionalDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const customerSchema=z.object({
 kind:z.enum(["private","business"]).default("private"),name:z.string().trim().min(2).max(180),
 companyName:opt,street:z.string().max(200).default(""),postalCode:z.string().max(20).default(""),city:z.string().max(120).default("Wien"),
 stair:opt,door:opt,phone:opt,email:opt,notes:opt
}).strict();
const deviceSchema=z.object({
 customerId:z.coerce.number().int().positive(),manufacturer:z.string().trim().min(1).max(120),model:z.string().max(120).default(""),
 serialNumber:opt,manufactureYear:z.coerce.number().int().min(1900).max(2200).nullable().optional(),
 powerKw:opt,location:opt,lastServiceOn:optionalDate,nextServiceOn:optionalDate,notes:opt
}).strict();
const sig=z.string().max(290000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).nullable().optional();
const orderSchema=z.object({
 customerId:z.coerce.number().int().positive(),deviceId:nullableId,type:z.string().min(1).max(120).default("Wartung"),
 scheduledOn:optionalDate,arrivalFrom:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),arrivalTo:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),status:z.enum(["open","in_progress","done","cancelled"]).default("open"),
 description:z.string().max(5000).default(""),findings:z.string().max(5000).default(""),workDone:z.string().max(12000).default(""),
 technician:z.string().max(180).default(""),laborMinutes:z.coerce.number().int().min(0).max(999999).default(0),
 materialNotes:opt,customerSignature:sig,technicianSignature:sig
}).strict();
const contractSchema=z.object({
 customerId:z.coerce.number().int().positive(),deviceId:nullableId,title:z.string().min(2).max(180).default("Jaehrliche Wartung"),
 startOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),nextDueOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 intervalMonths:z.coerce.number().int().min(1).max(120).default(12),feeGrossCents:z.coerce.number().int().min(0).default(0),
 status:z.enum(["active","paused","ended"]).default("active"),notes:opt
}).strict();
function validateWindow(p:{scheduledOn?:string|null;arrivalFrom?:string|null;arrivalTo?:string|null}){if(p.scheduledOn&&(!p.arrivalFrom||!p.arrivalTo||p.arrivalFrom>=p.arrivalTo))throw new InputError("Bitte gültiges Ankunftszeitfenster angeben (Von muss vor Bis liegen).");if(!p.scheduledOn&&(p.arrivalFrom||p.arrivalTo))throw new InputError("Bitte Termindatum angeben.");}
async function audit(req:Request,entity:string,entityId:number,action:string){
 await db.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity,entityId,action});
}
async function checkDeviceCustomer(customerId:number,deviceId:number|null|undefined){
 if(!deviceId)return;
 const [d]=await db.select().from(devices).where(eq(devices.id,deviceId));
 if(!d||d.customerId!==customerId)throw new InputError("Das ausgewählte Gerät gehört nicht zu diesem Kunden.");
}
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
async function advanceMaintenance(tx:Tx,req:Request,order:typeof orders.$inferSelect){
 const serviceDate=completedMaintenanceDate(order,viennaDate());
 if(!serviceDate||!order.deviceId)return;
 // The order row is locked by the update transaction; a newly inserted order is private to its transaction.
 const [prior]=await tx.select({id:auditEvents.id}).from(auditEvents).where(and(eq(auditEvents.entity,"order"),eq(auditEvents.entityId,order.id),eq(auditEvents.action,"maintenance_advanced")));
 if(prior)return;
 const [device]=await tx.select().from(devices).where(eq(devices.id,order.deviceId)).for("update");
 if(!device||device.customerId!==order.customerId)return;
 const linked=await tx.select().from(contracts).where(and(eq(contracts.deviceId,device.id),eq(contracts.customerId,device.customerId),eq(contracts.status,"active"))).orderBy(contracts.id).for("update");
 const update=maintenanceUpdate(device,linked,serviceDate);
 if(!update)return;
 await tx.update(devices).set(update.device).where(eq(devices.id,device.id));
 for(const c of update.contracts){
  await tx.update(contracts).set({nextDueOn:c.nextDueOn}).where(eq(contracts.id,c.id));
  await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"contract",entityId:c.id,action:"maintenance_advanced",summary:"Auftrag "+order.id+"; nächste Wartung "+c.nextDueOn});
 }
 await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"order",entityId:order.id,action:"maintenance_advanced",summary:"Wartung "+serviceDate+"; Gerät "+device.id+"; nächste Wartung "+update.device.nextServiceOn});
}
export function registerCrud(app:Express){
 app.get("/api/customers",wrap(async(_req,res)=>res.json(await db.select().from(customers).orderBy(desc(customers.id)))));
 app.post("/api/customers",wrap(async(req,res)=>{const p=customerSchema.parse(req.body);const [row]=await db.insert(customers).values(p).returning();await audit(req,"customer",row.id,"created");res.status(201).json(row);}));
 app.put("/api/customers/:id",wrap(async(req,res)=>{const [row]=await db.update(customers).set(customerSchema.partial().parse(req.body)).where(eq(customers.id,id(req.params.id))).returning();if(!row)return res.status(404).json({message:"Kunde nicht gefunden"});await audit(req,"customer",row.id,"updated");res.json(row);}));

 app.get("/api/devices",wrap(async(_req,res)=>res.json(await db.select().from(devices).orderBy(desc(devices.id)))));
 app.post("/api/devices",wrap(async(req,res)=>{const p=deviceSchema.parse(req.body);const [row]=await db.insert(devices).values(p).returning();await audit(req,"device",row.id,"created");res.status(201).json(row);}));
 app.put("/api/devices/:id",wrap(async(req,res)=>{const p=deviceSchema.partial().parse(req.body);const current=(await db.select().from(devices).where(eq(devices.id,id(req.params.id))))[0];if(!current)return res.status(404).json({message:"Geraet nicht gefunden"});const [row]=await db.update(devices).set(p).where(eq(devices.id,current.id)).returning();await audit(req,"device",row.id,"updated");res.json(row);}));

 app.get("/api/orders",wrap(async(_req,res)=>res.json(await db.select().from(orders).orderBy(desc(orders.id)))));
 app.post("/api/orders",wrap(async(req,res)=>{const p=orderSchema.parse(req.body);validateWindow(p);await checkDeviceCustomer(p.customerId,p.deviceId);const row=await db.transaction(async tx=>{const day=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"}),year=Number(day.slice(0,4));await tx.insert(invoiceSequences).values({year,lastValue:0}).onConflictDoNothing();const [seq]=await tx.select().from(invoiceSequences).where(eq(invoiceSequences.year,year)).for("update");const next=seq.lastValue+1;await tx.update(invoiceSequences).set({lastValue:next}).where(eq(invoiceSequences.year,year));const number=day.slice(0,4)+day.slice(8,10)+day.slice(5,7)+String(next).padStart(5,"0");const [saved]=await tx.insert(orders).values({...p,number}).returning();await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"order",entityId:saved.id,action:"created"});await advanceMaintenance(tx,req,saved);return saved;});res.status(201).json(row);}));
 app.put("/api/orders/:id",wrap(async(req,res)=>{
  const p=orderSchema.partial().parse(req.body),n=id(req.params.id);
  const saved=await db.transaction(async tx=>{
   const [current]=await tx.select().from(orders).where(eq(orders.id,n)).for("update");
   if(!current)return null;
   if(!signedOrderChangeAllowed(current,p))throw new InputError("Unterschriebener Arbeitsbericht ist geschützt. Änderungen nur als gesonderter Korrekturbericht.");
   validateWindow({...current,...p});
   const customerId=p.customerId??current.customerId,deviceId=p.deviceId===undefined?current.deviceId:p.deviceId;
   if(customerId!==current.customerId||deviceId!==current.deviceId){
    const linked=await tx.select({id:invoices.id}).from(invoices).where(eq(invoices.orderId,n));
    if(linked.length)throw new InputError("Kunde und Gerät eines bereits verrechneten Auftrags dürfen nicht geändert werden.");
   }
   if(deviceId){const [device]=await tx.select().from(devices).where(eq(devices.id,deviceId));if(!device||device.customerId!==customerId)throw new InputError("Das ausgewählte Gerät gehört nicht zu diesem Kunden.");}
   if(!Object.keys(p).length)return current;
   const [row]=await tx.update(orders).set(p).where(eq(orders.id,n)).returning();
   await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"order",entityId:n,action:!isSigned(current)&&isSigned(row)?"signed":"updated"});
   if(current.status!=="done"&&row.status==="done")await advanceMaintenance(tx,req,row);
   return row;
  });
  if(!saved)return res.status(404).json({message:"Auftrag nicht gefunden"});
  res.json(saved);
 }));
 app.get("/api/orders/:id/pdf",wrap(async(req,res)=>{const [o]=await db.select().from(orders).where(eq(orders.id,id(req.params.id)));if(!o)return res.status(404).json({message:"Auftrag nicht gefunden"});const [c]=await db.select().from(customers).where(eq(customers.id,o.customerId));const d=o.deviceId?(await db.select().from(devices).where(eq(devices.id,o.deviceId)))[0]:null;const linked=(await db.select().from(invoices).where(eq(invoices.orderId,o.id))).filter(i=>i.status!=="draft"&&i.number).sort((a,b)=>a.id-b.id);const number=o.number||linked[0]?.number||"A-"+o.id;sendPdf(res,await makeOrderPdf({...o,reportNumber:number},c,d),"Kerngas-Arbeitsbericht-"+number+".pdf");}));

 app.get("/api/contracts",wrap(async(_req,res)=>res.json(await db.select().from(contracts).orderBy(desc(contracts.id)))));
 app.post("/api/contracts",wrap(async(req,res)=>{const p=contractSchema.parse(req.body);await checkDeviceCustomer(p.customerId,p.deviceId);const [row]=await db.insert(contracts).values(p).returning();await audit(req,"contract",row.id,"created");res.status(201).json(row);}));
 app.put("/api/contracts/:id",wrap(async(req,res)=>{const p=contractSchema.partial().parse(req.body);const current=(await db.select().from(contracts).where(eq(contracts.id,id(req.params.id))))[0];if(!current)return res.status(404).json({message:"Wartungserinnerung nicht gefunden"});await checkDeviceCustomer(p.customerId??current.customerId,p.deviceId===undefined?current.deviceId:p.deviceId);const [row]=await db.update(contracts).set(p).where(eq(contracts.id,current.id)).returning();await audit(req,"contract",row.id,"updated");res.json(row);}));
 app.delete("/api/customers/:id",wrap(async(req,res)=>{const n=id(req.params.id);try{const result=await db.transaction(async tx=>{
 const [customer]=await tx.select().from(customers).where(eq(customers.id,n)).for("update");if(!customer)return false;
 const ds=await tx.select().from(devices).where(eq(devices.customerId,n));const os=await tx.select().from(orders).where(eq(orders.customerId,n)).for("update");const cs=await tx.select().from(contracts).where(eq(contracts.customerId,n));
 const inv=await tx.select().from(invoices).where(eq(invoices.customerId,n));if(inv.length)throw new InputError("Kunde besitzt Rechnungen. Rechnungsunterlagen müssen erhalten bleiben.");
 const docs=await tx.select().from(attachments);if(docs.some(a=>(a.relatedType==="customer"&&a.relatedId===n)||(a.relatedType==="device"&&ds.some(d=>d.id===a.relatedId))||(a.relatedType==="order"&&os.some(o=>o.id===a.relatedId))||(a.relatedType==="contract"&&cs.some(c=>c.id===a.relatedId))))throw new InputError("Verknüpfte Dokumente müssen zuerst geprüft werden.");
 if(os.some(o=>o.customerSignature||o.technicianSignature))throw new InputError("Unterschriebene Serviceberichte müssen erhalten bleiben.");
 if(req.query.cascade!=="true"&&(ds.length||os.length||cs.length))throw new InputError("Verknüpfte Einträge vorhanden: "+ds.length+" Geräte, "+os.length+" Aufträge, "+cs.length+" Verträge.");
 await tx.delete(contracts).where(eq(contracts.customerId,n));await tx.delete(orders).where(eq(orders.customerId,n));await tx.delete(devices).where(eq(devices.customerId,n));await tx.delete(customers).where(eq(customers.id,n));
 await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"customer",entityId:n,action:"deleted",summary:"Geräte: "+ds.length+", Aufträge: "+os.length+", Verträge: "+cs.length});return true;
 });if(!result)return res.status(404).json({message:"Kunde nicht gefunden"});return res.json({ok:true});}catch(err:any){if(err.code==="23503"||err.cause?.code==="23503")return res.status(409).json({message:"Weitere geschützte Verknüpfungen vorhanden."});throw err;}}));
 app.delete("/api/devices/:id",wrap(async(req,res)=>{const n=id(req.params.id);try{const removed=await db.transaction(async tx=>{const linked=await tx.select().from(attachments).where(eq(attachments.relatedId,n));if(linked.some(a=>a.relatedType==="device"))throw new InputError("Zuerst verknüpfte Dokumente prüfen.");const [row]=await tx.delete(devices).where(eq(devices.id,n)).returning();if(row)await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"device",entityId:n,action:"deleted"});return row;});if(!removed)return res.status(404).json({message:"Datensatz nicht gefunden"});return res.json({ok:true});}catch(err:any){if(err.code==="23503"||err.cause?.code==="23503")return res.status(409).json({message:"Datensatz ist mit anderen Einträgen verknüpft und kann nicht gelöscht werden."});throw err;}}));
 app.delete("/api/orders/:id",wrap(async(req,res)=>{const n=id(req.params.id);try{const removed=await db.transaction(async tx=>{const [current]=await tx.select().from(orders).where(eq(orders.id,n)).for("update");if(!current)return null;if(isSigned(current))throw new InputError("Unterschriebene Arbeitsberichte dürfen nicht gelöscht werden.");const linked=await tx.select().from(attachments).where(eq(attachments.relatedId,n));if(linked.some(a=>a.relatedType==="order"))throw new InputError("Zuerst verknüpfte Dokumente prüfen.");const [row]=await tx.delete(orders).where(eq(orders.id,n)).returning();if(row)await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"order",entityId:n,action:"deleted"});return row;});if(!removed)return res.status(404).json({message:"Datensatz nicht gefunden"});return res.json({ok:true});}catch(err:any){if(err.code==="23503"||err.cause?.code==="23503")return res.status(409).json({message:"Datensatz ist mit anderen Einträgen verknüpft und kann nicht gelöscht werden."});throw err;}}));
 app.delete("/api/contracts/:id",wrap(async(req,res)=>{const n=id(req.params.id);try{const removed=await db.transaction(async tx=>{const linked=await tx.select().from(attachments).where(eq(attachments.relatedId,n));if(linked.some(a=>a.relatedType==="contract"))throw new InputError("Zuerst verknüpfte Dokumente prüfen.");const [row]=await tx.delete(contracts).where(eq(contracts.id,n)).returning();if(row)await tx.insert(auditEvents).values({actor:req.session.adminEmail||"admin",entity:"contract",entityId:n,action:"deleted"});return row;});if(!removed)return res.status(404).json({message:"Datensatz nicht gefunden"});return res.json({ok:true});}catch(err:any){if(err.code==="23503"||err.cause?.code==="23503")return res.status(409).json({message:"Datensatz ist mit anderen Einträgen verknüpft und kann nicht gelöscht werden."});throw err;}}));
}


