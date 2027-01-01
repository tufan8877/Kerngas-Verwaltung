import type {Express,Request,Response,NextFunction} from "express";
import type {PoolClient} from "pg";
import multer from "multer";
import {randomUUID} from "node:crypto";
import {pool} from "./db";
import {ensureDevicePassTable} from "./device-pass-db";
import {backupTables,backupSummary,decryptBackup,encryptBackup,validateBackup,validPassword,MAX_BACKUP_BYTES,MAX_DATABASE_BYTES,MAX_ATTACHMENT_BYTES,type BackupPayload} from "./backup-format";

class BackupError extends Error{constructor(message:string,public status=400){super(message);}}
const names=backupTables.map(t=>t.name);
const qualified=(name:string)=>(name==="kg_device_passes"?"kg_pass_private.":"public.")+name; // only hardcoded table names
const base=()=>String(process.env.SUPABASE_URL||"").replace(/\/$/,"");
const token=()=>process.env.SUPABASE_SERVICE_ROLE_KEY||"";
const bucket="kerngas-private";
function storageUrl(path:string){return base()+"/storage/v1/object/"+bucket+"/"+path.split("/").map(encodeURIComponent).join("/");}
function storageHeaders(){if(!base()||!token())throw new BackupError("Supabase Storage nicht eingerichtet.",503);return {apikey:token(),Authorization:"Bearer "+token()};}
async function sequence(client:PoolClient,table:string){
 const {rows:[r]}=await client.query("SELECT pg_get_serial_sequence($1,'id') AS name",[qualified(table)]);
 if(typeof r?.name!=="string"||!/^public\.[a-z_][a-z0-9_]*$/.test(r.name))throw new BackupError("ID-Sequenz fehlt oder ist nicht kompatibel.",409);
 const {rows:[s]}=await client.query("SELECT last_value::text AS value FROM "+r.name);
 const value=Number(s?.value);
 if(!Number.isSafeInteger(value)||value<1||value>=2147483647)throw new BackupError("ID-Sequenz ist nicht kompatibel.",409);
 return {name:r.name,value};
}
async function snapshot():Promise<BackupPayload>{
 await ensureDevicePassTable();
 const c=await pool.connect();const payload:BackupPayload={version:1,createdAt:new Date().toISOString(),tables:{},serials:{},files:[]};
 try{
  await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  let bytes=0;
  for(const t of backupTables){
   const {rows:[size]}=await c.query("SELECT COALESCE(sum(octet_length(to_jsonb(t)::text)),0)::text AS bytes FROM "+qualified(t.name)+" t");
   bytes+=Number(size.bytes);if(bytes>MAX_DATABASE_BYTES)throw new BackupError("Datenbank zu groß für den Download. Bitte eine vollständige externe Sicherung verwenden.",413);
   const {rows}=await c.query("SELECT to_jsonb(t) AS row FROM "+qualified(t.name)+" t ORDER BY "+t.key);
   payload.tables[t.name]=rows.map(r=>r.row);
   if(t.serial){const s=await sequence(c,t.name);payload.serials[t.name]=Math.max(s.value,Number(rows.at(-1)?.row.id||0));}
  }
  await c.query("COMMIT");
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e;}finally{c.release();}
 const docs=payload.tables.kg_attachments;
 let total=0;for(const a of docs){const size=Number(a.size);if(!Number.isSafeInteger(size)||size<=0||size>8*1024*1024)throw new BackupError("Ungültige Dokumentgröße in Datenbank.",409);total+=size;}
 if(total>MAX_ATTACHMENT_BYTES)throw new BackupError("Dokumente überschreiten 12 MB. Bitte externe Vollsicherung verwenden.",413);
 for(const a of docs){
  const path=String(a.storage_path);
  if(!/^(customer|device|order|expense|invoice)\/[1-9]\d*\/[a-f0-9-]+\.(jpg|png|webp|pdf)$/.test(path))throw new BackupError("Dokumentpfad nicht kompatibel; Sicherung abgebrochen.",409);
  const r=await fetch(storageUrl(path),{headers:storageHeaders(),signal:AbortSignal.timeout(20000)});
  if(!r.ok||!r.body)throw new BackupError("Ein Dokument konnte nicht gesichert werden. Es wurde keine unvollständige Sicherung erstellt.",502);
  const reader=r.body.getReader(),chunks:Buffer[]=[];let n=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>Number(a.size))throw new BackupError("Dokumentgröße stimmt nicht überein.",409);chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  if(n!==Number(a.size))throw new BackupError("Dokumentgröße stimmt nicht überein.",409);
  payload.files.push({id:Number(a.id),data:Buffer.concat(chunks).toString("base64")});
 }
 return validateBackup(payload);
}
async function emptyTarget(c:PoolClient){
 for(const name of names){const {rows:[r]}=await c.query("SELECT EXISTS(SELECT 1 FROM "+qualified(name)+") AS present");if(r.present)return false;}
 return true;
}
async function restore(payload:BackupPayload){
 await ensureDevicePassTable();
 const c=await pool.connect(),uploaded:string[]=[];
 let committed=false,commitStarted=false;
 try{
  await c.query("BEGIN");
  await c.query("SET LOCAL lock_timeout='5s'");
  await c.query("LOCK TABLE "+names.map(qualified).join(",")+" IN SHARE ROW EXCLUSIVE MODE");
  if(!await emptyTarget(c))throw new BackupError("Wiederherstellung gesperrt: Die Zieldatenbank enthält bereits Firmendaten. Verwende eine neue, leere KERNGAS-Datenbank.",409);
  // Restore in dependency order. Existing files are never overwritten.
  const data=payload.tables;
  for(const t of backupTables){
   let rows=data[t.name];
   if(t.name==="kg_attachments"){
    const files=new Map(payload.files.map(f=>[f.id,f.data]));
    const restored:typeof rows=[];
    for(const a of rows){
     const ext=({"image/jpeg":".jpg","image/png":".png","image/webp":".webp","application/pdf":".pdf"} as Record<string,string>)[String(a.mime_type)];
     const path=String(a.related_type)+"/"+a.related_id+"/"+randomUUID()+ext;
     const r=await fetch(storageUrl(path),{method:"POST",headers:{...storageHeaders(),"Content-Type":String(a.mime_type),"x-upsert":"false"},body:new Uint8Array(Buffer.from(files.get(Number(a.id))!,"base64")),signal:AbortSignal.timeout(20000)});
     if(!r.ok)throw new BackupError("Dokument-Wiederherstellung fehlgeschlagen. Datenbank wurde nicht übernommen.",502);
     uploaded.push(path);restored.push({...a,storage_path:path});
    }
    rows=restored;
   }
   if(rows.length){
    const columns=t.columns.join(",");
    await c.query("INSERT INTO "+qualified(t.name)+" ("+columns+") SELECT "+columns+" FROM jsonb_populate_recordset(NULL::"+qualified(t.name)+",$1::jsonb)",[JSON.stringify(rows)]);
   }
  }
  // PostgreSQL sequences aren't transactional. Only advance them; never reset them.
  for(const t of backupTables.filter(t=>t.serial)){
   const current=await sequence(c,t.name);
   await c.query("SELECT setval($1::regclass,$2,true)",[current.name,Math.max(current.value,payload.serials[t.name])]);
  }
  commitStarted=true;await c.query("COMMIT");committed=true;
 }catch(e){
  await c.query("ROLLBACK").catch(()=>{});
  // If COMMIT outcome is uncertain, retain uploaded objects rather than risking broken references.
  if(!committed&&!commitStarted)for(const path of uploaded){try{await fetch(storageUrl(path),{method:"DELETE",headers:storageHeaders(),signal:AbortSignal.timeout(5000)});}catch{/* unreferenced private file may need later cleanup */}}
  throw e;
 }finally{c.release();}
}
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_BACKUP_BYTES,files:1,fields:3,parts:4,fieldSize:1024}}).single("backup");
let busy=false;
function exclusive(f:(req:Request,res:Response)=>Promise<unknown>,multipart=false){
 return async(req:Request,res:Response,_next:NextFunction)=>{
  if(busy)return res.status(409).json({message:"Eine Sicherung oder Prüfung läuft bereits. Bitte warten."});
  busy=true;
  try{
   if(multipart)await new Promise<void>((resolve,reject)=>upload(req,res,e=>e?reject(new BackupError("Sicherungsdatei ungültig oder zu groß.",413)):resolve()));
   await f(req,res);
  }catch(e){
   if(e instanceof BackupError)return res.status(e.status).json({message:e.message});
   console.error("Sicherungsfehler",{name:e instanceof Error?e.name:"unknown",code:(e as {code?:string})?.code});
   return res.status(500).json({message:"Sicherung oder Wiederherstellung fehlgeschlagen. Bitte Datenbank und Storage prüfen."});
  }finally{busy=false;}
 };
}
async function parseUpload(req:Request){
 if(!req.file||!validPassword(req.body?.password))throw new BackupError("Sicherungsdatei und Passwort (mindestens 12 Zeichen) erforderlich.");
 try{return await decryptBackup(req.file.buffer,req.body.password);}catch(e){throw new BackupError(e instanceof Error?e.message:"Ungültige Sicherung.");}
}
export function registerBackup(app:Express){
 app.post("/api/backup/export",exclusive(async(req,res)=>{
  if(!validPassword(req.body?.password))throw new BackupError("Das Sicherungspasswort muss mindestens 12 Zeichen haben.");
  const p=await snapshot(),file=await encryptBackup(p,req.body.password);
  res.setHeader("Content-Type","application/octet-stream");res.setHeader("Content-Disposition","attachment; filename=KERNGAS-Backup-"+p.createdAt.replace(/[:.]/g,"-")+".kgbackup");res.send(file);
 }));
 app.post("/api/backup/inspect",exclusive(async(req,res)=>{
  const p=await parseUpload(req);await ensureDevicePassTable();const c=await pool.connect();
  try{res.json({...backupSummary(p),targetEmpty:await emptyTarget(c)});}finally{c.release();}
 },true));
 app.post("/api/backup/restore",exclusive(async(req,res)=>{
  if(req.body?.confirmation!=="LEERE DATENBANK WIEDERHERSTELLEN")throw new BackupError("Ausdrückliche Bestätigung erforderlich.");
  const p=await parseUpload(req);await restore(p);res.json({ok:true,...backupSummary(p)});
 },true));
}
