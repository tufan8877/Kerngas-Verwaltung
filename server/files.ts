import type {Express,Request,Response,NextFunction} from "express";
import multer from "multer";
import {randomUUID} from "node:crypto";
import {eq,desc} from "drizzle-orm";
import {db} from "./db";
import {attachments,customers,devices,orders,expenses,invoices} from "../shared/schema";

const allowed=new Set(["image/jpeg","image/png","image/webp","application/pdf"]);
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:8*1024*1024},fileFilter:(_req,file,cb)=>cb(null,allowed.has(file.mimetype))});
const base=()=>String(process.env.SUPABASE_URL||"").replace(/\/$/,"");
const token=()=>process.env.SUPABASE_SERVICE_ROLE_KEY||"";
const bucket="kerngas-private";
const wrap=(f:(req:Request,res:Response,next:NextFunction)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>{f(req,res,next).catch(next);};
export function registerFiles(app:Express){
 app.get("/api/attachments",wrap(async(_req,res)=>res.json(await db.select().from(attachments).orderBy(desc(attachments.id)))));
 app.post("/api/attachments",upload.single("file"),wrap(async(req,res)=>{
  if(!base()||!token())return res.status(503).json({message:"Supabase Storage nicht eingerichtet"});
  if(!req.file)return res.status(400).json({message:"Bitte JPG, PNG, WEBP oder PDF bis 8 MB waehlen"});
  const relatedType=String(req.body.relatedType||"");
  const relatedId=Number(req.body.relatedId);
  const tables={customer:customers,device:devices,order:orders,expense:expenses,invoice:invoices} as const;
  if(!(relatedType in tables)||!Number.isSafeInteger(relatedId)||relatedId<1)return res.status(400).json({message:"Ungueltige Zuordnung"});
  const table=tables[relatedType as keyof typeof tables] as any;
  const found=await (db.select() as any).from(table).where(eq(table.id,relatedId));
  if(!found.length)return res.status(404).json({message:"Datensatz nicht gefunden"});
  const ext=({"image/jpeg":".jpg","image/png":".png","image/webp":".webp","application/pdf":".pdf"} as Record<string,string>)[req.file.mimetype];
  const storagePath=relatedType+"/"+relatedId+"/"+randomUUID()+ext;
  const url=base()+"/storage/v1/object/"+bucket+"/"+storagePath;
  const r=await fetch(url,{method:"POST",headers:{apikey:token(),Authorization:"Bearer "+token(),"Content-Type":req.file.mimetype,"x-upsert":"false"},body:new Uint8Array(req.file.buffer)});
  if(!r.ok){console.error("Storage upload:",r.status,await r.text());return res.status(502).json({message:"Upload fehlgeschlagen: Bucket und Zugangsdaten pruefen"});}
  const [row]=await db.insert(attachments).values({relatedType,relatedId,filename:req.file.originalname.slice(0,200),
   storagePath,mimeType:req.file.mimetype,size:req.file.size}).returning();
  res.status(201).json(row);
 }));
 app.get("/api/attachments/:id/open",wrap(async(req,res)=>{
  const [a]=await db.select().from(attachments).where(eq(attachments.id,Number(req.params.id)));
  if(!a)return res.status(404).json({message:"Datei nicht gefunden"});
  if(!base()||!token())return res.status(503).json({message:"Storage nicht eingerichtet"});
  const r=await fetch(base()+"/storage/v1/object/sign/"+bucket+"/"+a.storagePath,{
    method:"POST",headers:{apikey:token(),Authorization:"Bearer "+token(),"Content-Type":"application/json"},
    body:JSON.stringify({expiresIn:120})});
  if(!r.ok)return res.status(502).json({message:"Dateizugriff fehlgeschlagen"});
  const result=await r.json() as {signedURL?:string,signedUrl?:string};
  const link=result.signedURL||result.signedUrl;
  if(!link)return res.status(502).json({message:"Kein signierter Dateilink"});
  res.setHeader("Cache-Control","private, no-store");
  res.redirect(link.startsWith("http")?link:base()+link);
 }));
}
