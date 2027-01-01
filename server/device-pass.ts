import type {Express,Request,Response,NextFunction} from "express";
import {randomBytes} from "node:crypto";
import {z} from "zod";
import {pool} from "./db";
import {ensureDevicePassTable} from "./device-pass-db";
import {passTokenPattern,projectService,publicDeviceSchema,supplementSchema,safeSupplement,hasKnownCustomerData,type PublicPass,type OrderProjectionInput} from "../shared/device-pass";
import {viennaDate} from "../shared/dashboard";
const id=(value:string)=>/^\d{1,10}$/.test(value)&&Number(value)>0&&Number(value)<2147483647?Number(value):null;
const unknownPass=(res:Response)=>res.status(404).json({message:"Dieser Gerätepass ist nicht verfügbar."});
const wrap=(f:(req:Request,res:Response)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>void f(req,res).catch(e=>{if(e instanceof z.ZodError)return res.status(400).json({message:"Bitte technische Angaben prüfen."});next(e);});
const selectOrders=`SELECT id,type,status,scheduled_on::text AS "scheduledOn",(created_at AT TIME ZONE 'Europe/Vienna')::date::text AS "createdOn",work_done AS "workDone" FROM public.kg_orders WHERE device_id=$1 AND status='done' ORDER BY COALESCE(scheduled_on,(created_at AT TIME ZONE 'Europe/Vienna')::date) DESC,id DESC`;
async function readHistory(deviceId:number,supplements:Record<string,unknown>){
 const {rows}=await pool.query<OrderProjectionInput>(selectOrders,[deviceId]);const today=viennaDate();
 return rows.map(order=>({orderId:order.id,entry:projectService(order,supplements?.[String(order.id)],today)})).filter((r):r is {orderId:number;entry:NonNullable<typeof r.entry>}=>r.entry!==null);
}
// Token is supplied in the POST body, not the URL path / logs. This endpoint performs NO writes to business data.
// Register exactly this one public endpoint before requireAdmin; all other APIs remain protected.
const limits=new Map<string,{count:number;until:number}>();
export function registerPublicDevicePass(app:Express){
 app.post("/api/public/device-pass",wrap(async(req,res)=>{
  res.setHeader("X-Robots-Tag","noindex, nofollow, noarchive");res.setHeader("Cache-Control","private, no-store");
  const now=Date.now();limits.forEach((v,ip)=>{if(v.until<=now)limits.delete(ip);});
  const ip=req.ip||"unknown",prior=limits.get(ip);if((prior?.count||0)>=60||limits.size>=10000&&!prior)return res.status(429).json({message:"Bitte später erneut versuchen."});limits.set(ip,{count:(prior?.count||0)+1,until:prior?.until||now+60000});
  const token=req.body?.token;if(typeof token!=="string"||!passTokenPattern.test(token))return unknownPass(res);
  // Do not create tables from unauthenticated traffic; nonexistent table means no published passes yet.
  try{
   const {rows:[row]}=await pool.query("SELECT device_id,public_device,supplements FROM kg_pass_private.kg_device_passes WHERE token=$1 AND enabled=1",[token]);
   if(!row)return unknownPass(res);
   const device=publicDeviceSchema.safeParse(row.public_device);if(!device.success)return unknownPass(res);
   const history=(await readHistory(row.device_id,row.supplements)).map(r=>r.entry);
   const result:PublicPass={device:device.data,history};return res.json(result);
  }catch(e:any){if(e.code==="42P01"||e.code==="3F000")return unknownPass(res);throw e;}
 }));
}
const activation=z.object({device:publicDeviceSchema,confirmed:z.literal(true)}).strict();
export function registerAdminDevicePass(app:Express){
 app.get("/api/device-passes/:id",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});await ensureDevicePassTable();
  const {rows:[device]}=await pool.query("SELECT id FROM public.kg_devices WHERE id=$1",[n]);if(!device)return res.status(404).json({message:"Gerät nicht gefunden."});
  const {rows:[pass]}=await pool.query("SELECT token,enabled,public_device,supplements FROM kg_pass_private.kg_device_passes WHERE device_id=$1",[n]);
  const history=await readHistory(n,pass?.supplements||{});res.json({deviceId:n,active:pass?.enabled===1,token:pass?.enabled===1?pass.token:null,device:pass?.public_device||null,history});
 }));
 app.post("/api/device-passes/:id",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});const body=activation.parse(req.body);await ensureDevicePassTable();
  const {rows:[device]}=await pool.query("SELECT id FROM public.kg_devices WHERE id=$1",[n]);if(!device)return res.status(404).json({message:"Gerät nicht gefunden."});
  const token=randomBytes(24).toString("base64url");
  const {rows:[pass]}=await pool.query(`INSERT INTO kg_pass_private.kg_device_passes(device_id,token,enabled,public_device) VALUES($1,$2,1,$3::jsonb)
    ON CONFLICT(device_id) DO UPDATE SET token=CASE WHEN kg_device_passes.enabled=1 THEN kg_device_passes.token ELSE excluded.token END,enabled=1,public_device=excluded.public_device RETURNING token`,[n,token,JSON.stringify(body.device)]);
  res.json({active:true,token:pass.token});
 }));
 app.delete("/api/device-passes/:id",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});await ensureDevicePassTable();
  await pool.query("UPDATE kg_pass_private.kg_device_passes SET enabled=0 WHERE device_id=$1",[n]);res.json({ok:true});
 }));
 app.put("/api/device-passes/:id/supplements/:orderId",wrap(async(req,res)=>{
  const n=id(req.params.id),o=id(req.params.orderId);if(!n||!o)return res.status(400).json({message:"Ungültige Zuordnung."});
  const {confirmed,...rest}=z.object({confirmed:z.literal(true).optional()}).passthrough().parse(req.body);const parsed=supplementSchema.safeParse(rest);if(!parsed.success)return res.status(400).json({message:"Bitte technische Angaben und Datenschutz prüfen. Keine Kontaktdaten verwenden."});const val=safeSupplement(parsed.data);
  if((val.material||val.remarks||val.performedOn)&&confirmed!==true)return res.status(400).json({message:"Bitte Veröffentlichung der technischen Angaben ausdrücklich bestätigen."});
  if(val.performedOn&&val.performedOn>viennaDate())return res.status(400).json({message:"Das Leistungsdatum darf nicht in der Zukunft liegen."});
  if(val.material||val.remarks){
   const {rows:[customer]}=await pool.query(`SELECT c.name,c.company_name,c.street,c.email,c.phone FROM public.kg_orders o JOIN public.kg_customers c ON c.id=o.customer_id WHERE o.id=$1 AND o.device_id=$2 AND o.status='done'`,[o,n]);
   if(!customer)return res.status(404).json({message:"Abgeschlossener Auftrag nicht gefunden."});
   if(hasKnownCustomerData(val.material,customer)||hasKnownCustomerData(val.remarks,customer))return res.status(400).json({message:"Die Angaben enthalten vermutlich Kundendaten. Bitte vor der Freigabe entfernen."});
  }
  await ensureDevicePassTable();
  const {rowCount}=await pool.query(`UPDATE kg_pass_private.kg_device_passes p SET supplements=jsonb_set(p.supplements,ARRAY[$2::integer::text],$3::jsonb,true) WHERE p.device_id=$1 AND p.enabled=1 AND EXISTS(SELECT 1 FROM public.kg_orders WHERE id=$2::integer AND device_id=$1 AND status='done')`,[n,o,JSON.stringify(val)]);
  if(!rowCount)return res.status(404).json({message:"Abgeschlossener Auftrag oder aktiver Gerätepass nicht gefunden."});res.json({ok:true});
 }));
}
