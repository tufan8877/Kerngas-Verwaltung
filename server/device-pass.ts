import type {Express,Request,Response,NextFunction} from "express";
import {randomBytes} from "node:crypto";
import {z} from "zod";
import {pool} from "./db";
import {ensureDevicePassTable} from "./device-pass-db";
import {passTokenPattern,projectService,projectMaintenance,publicDeviceSchema,type PublicPass,type PublicServiceEntry,type OrderProjectionInput} from "../shared/device-pass";
import {stickerInterval,reportedStickerKey} from "../shared/maintenance-sticker";
import {viennaDate} from "../shared/dashboard";
const id=(value:string)=>/^\d{1,10}$/.test(value)&&Number(value)>0&&Number(value)<2147483647?Number(value):null;
const unknownPass=(res:Response)=>res.status(404).json({message:"Dieser Gerätepass ist nicht verfügbar."});
const wrap=(f:(req:Request,res:Response)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>void f(req,res).catch(e=>{if(e instanceof z.ZodError)return res.status(400).json({message:"Bitte technische Angaben prüfen."});next(e);});
const selectOrders=`SELECT o.id,o.type,o.status,o.scheduled_on::text AS "scheduledOn",(o.created_at AT TIME ZONE 'Europe/Vienna')::date::text AS "createdOn",o.work_done AS "workDone",o.material_notes AS "materialNotes",o.findings,
 jsonb_build_object('name',c.name,'company_name',c.company_name,'street',c.street,'email',c.email,'phone',c.phone,'technician',o.technician,'serial_number',d.serial_number,'order_number',o.number) AS "privacyContext"
 FROM public.kg_orders o JOIN public.kg_customers c ON c.id=o.customer_id JOIN public.kg_devices d ON d.id=o.device_id AND d.customer_id=o.customer_id
 WHERE o.device_id=$1 AND o.status='done' ORDER BY COALESCE(o.scheduled_on,(o.created_at AT TIME ZONE 'Europe/Vienna')::date) DESC,o.id DESC`;
async function readHistory(deviceId:number,supplements:Record<string,unknown>){
 const {rows}=await pool.query<OrderProjectionInput>(selectOrders,[deviceId]);const today=viennaDate();
 return rows.map(order=>({orderId:order.id,entry:projectService(order,supplements?.[String(order.id)],today)})).filter((r):r is {orderId:number;entry:NonNullable<typeof r.entry>}=>r.entry!==null);
}
async function readMaintenance(deviceId:number,history:PublicServiceEntry[]){
 const today=viennaDate();
 const {rows:[data]}=await pool.query(`SELECT d.last_service_on::text AS "lastOn",d.next_service_on::text AS "nextOn",
  (SELECT min(c.next_due_on)::text FROM public.kg_contracts c WHERE c.device_id=d.id AND c.customer_id=d.customer_id AND c.status='active' AND c.start_on<=$2::date) AS "contractDueOn"
  FROM public.kg_devices d WHERE d.id=$1`,[deviceId,today]);
 return projectMaintenance(data||{},history,today);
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
   const maintenance=await readMaintenance(row.device_id,history);
   const result:PublicPass={device:device.data,history,maintenance};return res.json(result);
  }catch(e:any){if(e.code==="42P01"||e.code==="3F000")return unknownPass(res);throw e;}
 }));
}
const activation=z.object({device:publicDeviceSchema,confirmed:z.literal(true)}).strict();
export function registerAdminDevicePass(app:Express){
 app.get("/api/device-passes/:id",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});await ensureDevicePassTable();
  const {rows:[device]}=await pool.query("SELECT id FROM public.kg_devices WHERE id=$1",[n]);if(!device)return res.status(404).json({message:"Gerät nicht gefunden."});
  const {rows:[pass]}=await pool.query("SELECT token,enabled,public_device,supplements FROM kg_pass_private.kg_device_passes WHERE device_id=$1",[n]);
  const history=await readHistory(n,pass?.supplements||{});const maintenance=await readMaintenance(n,history.map(r=>r.entry));res.json({maintenance,stickerInterval:stickerInterval(pass?.supplements?._stickerIntervalMonths),stickerOverride:typeof pass?.supplements?._stickerOverride==="string"?pass.supplements._stickerOverride:null,deviceId:n,active:pass?.enabled===1,token:pass?.enabled===1?pass.token:null,device:pass?.public_device||null,history});
 }));
 app.post("/api/device-passes/:id",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});const body=activation.parse(req.body);await ensureDevicePassTable();
  const {rows:[device]}=await pool.query("SELECT id FROM public.kg_devices WHERE id=$1",[n]);if(!device)return res.status(404).json({message:"Gerät nicht gefunden."});
  const token=randomBytes(24).toString("base64url");
  const {rows:[pass]}=await pool.query(`INSERT INTO kg_pass_private.kg_device_passes(device_id,token,enabled,public_device) VALUES($1,$2,1,$3::jsonb)
    ON CONFLICT(device_id) DO UPDATE SET token=CASE WHEN kg_device_passes.enabled=1 THEN kg_device_passes.token ELSE excluded.token END,enabled=1,public_device=excluded.public_device RETURNING token`,[n,token,JSON.stringify(body.device)]);
  res.json({active:true,token:pass.token});
 }));
 // Store the print preference on the existing private device pass, not on the customer,
 // service report or maintenance contract. Preserve all existing supplement entries and tokens.
 app.patch("/api/device-passes/:id/sticker-interval",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});
  const body=z.object({interval:z.union([z.literal(6),z.literal(12)]),reportedKey:z.string().regex(/^\d{4}-\d{2}-\d{2}\|\d{4}-\d{2}-\d{2}$/).nullable().optional()}).strict().parse(req.body);
  await ensureDevicePassTable();
  const pair=body.reportedKey?.split("|");
  const override=pair&&reportedStickerKey(pair[0],pair[1])===body.reportedKey?body.reportedKey:null;
  const {rowCount}=await pool.query(`UPDATE kg_pass_private.kg_device_passes
    SET supplements=(jsonb_set(COALESCE(supplements,'{}'::jsonb),'{_stickerIntervalMonths}',to_jsonb($2::integer),true)-'_stickerOverride')||CASE WHEN $3::text IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('_stickerOverride',$3::text) END
    WHERE device_id=$1 AND enabled=1`,[n,body.interval,override]);
  if(!rowCount)return res.status(404).json({message:"Bitte zuerst den Gerätepass freigeben."});
  res.json({stickerInterval:body.interval,stickerOverride:override});
 }));
 app.delete("/api/device-passes/:id",wrap(async(req,res)=>{
  const n=id(req.params.id);if(!n)return res.status(400).json({message:"Ungültiges Gerät."});await ensureDevicePassTable();
  await pool.query("UPDATE kg_pass_private.kg_device_passes SET enabled=0 WHERE device_id=$1",[n]);res.json({ok:true});
 }));
}
