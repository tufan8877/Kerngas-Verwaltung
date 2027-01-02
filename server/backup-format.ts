import {reportedStickerKey} from "../shared/maintenance-sticker";
import {createCipheriv,createDecipheriv,randomBytes,scrypt} from "node:crypto";
import {publicDeviceSchema,supplementSchema} from "../shared/device-pass";
import {getTableColumns,getTableName} from "drizzle-orm";
import {customers,devices,orders,contracts,invoices,invoiceItems,invoiceSequences,payments,expenses,settings,attachments,auditEvents} from "../shared/schema";

export const backupTables:{name:string;columns:string[];serial:boolean;key:string}[]=[customers,devices,orders,contracts,invoices,invoiceItems,invoiceSequences,payments,expenses,settings,attachments,auditEvents].map(table=>({
 name:getTableName(table),columns:Object.values(getTableColumns(table)).map(c=>c.name),serial:table!==settings&&table!==invoiceSequences,
 key:table===invoiceSequences?"year":"id"
}));
backupTables.push({name:"kg_device_passes",columns:["device_id","token","enabled","public_device","supplements","created_at"],serial:false,key:"device_id"});
export const MAX_BACKUP_BYTES=32*1024*1024;
export const MAX_DATABASE_BYTES=12*1024*1024;
export const MAX_ATTACHMENT_BYTES=12*1024*1024;
export const backupMagic=Buffer.from("KERNGAS-BACKUP-1\n","ascii");
export const validPassword=(v:unknown):v is string=>typeof v==="string"&&v.length>=12&&v.length<=256;
type Row=Record<string,unknown>;
export type BackupPayload={version:1;createdAt:string;tables:Record<string,Row[]>;serials:Record<string,number>;files:{id:number;data:string}[]};
function derive(password:string,salt:Buffer):Promise<Buffer>{
 return new Promise((resolve,reject)=>scrypt(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
}
export async function encryptBackup(payload:BackupPayload,password:string){
 if(!validPassword(password))throw new Error("Passwort: mindestens 12 Zeichen.");
 const clear=Buffer.from(JSON.stringify(payload));if(clear.length>MAX_BACKUP_BYTES-100)throw new Error("Sicherung überschreitet das Größenlimit.");
 const salt=randomBytes(16),iv=randomBytes(12),key=await derive(password,salt),header=Buffer.concat([backupMagic,salt,iv]);
 try{const cipher=createCipheriv("aes-256-gcm",key,iv);cipher.setAAD(header);const encrypted=Buffer.concat([cipher.update(clear),cipher.final()]);return Buffer.concat([header,cipher.getAuthTag(),encrypted]);}
 finally{key.fill(0);clear.fill(0);}
}
export async function decryptBackup(bytes:Buffer,password:string):Promise<BackupPayload>{
 const offset=backupMagic.length,headerEnd=offset+28;
 if(!validPassword(password)||bytes.length>MAX_BACKUP_BYTES||bytes.length<=headerEnd+16||!bytes.subarray(0,offset).equals(backupMagic))throw new Error("Ungültige KERNGAS-Sicherungsdatei oder Passwort.");
 const key=await derive(password,bytes.subarray(offset,offset+16));
 let plain:Buffer|undefined;
 try{const decipher=createDecipheriv("aes-256-gcm",key,bytes.subarray(offset+16,headerEnd));decipher.setAAD(bytes.subarray(0,headerEnd));decipher.setAuthTag(bytes.subarray(headerEnd,headerEnd+16));plain=Buffer.concat([decipher.update(bytes.subarray(headerEnd+16)),decipher.final()]);return validateBackup(JSON.parse(plain.toString("utf8")));}
 catch{throw new Error("Passwort falsch oder Sicherungsdatei beschädigt bzw. nicht kompatibel.");}
 finally{key.fill(0);plain?.fill(0);}
}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const positiveId=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>0&&v<2147483647;
export function validateBackup(input:unknown):BackupPayload{
 const bad=()=>{throw new Error("Ungültige oder nicht kompatible Sicherungsdaten.");};
 if(!object(input)||input.version!==1||typeof input.createdAt!=="string"||!Number.isFinite(Date.parse(input.createdAt))||!object(input.tables)||!object(input.serials)||!Array.isArray(input.files))throw new Error("Ungültige Sicherungsdaten.");
 // Earlier encrypted backups predate device passes; restore them with an empty pass table.
 const p=input as BackupPayload;
 if(!Object.hasOwn(p.tables,"kg_device_passes"))p.tables={...p.tables,kg_device_passes:[]};
 if(Object.keys(p.tables).length!==backupTables.length||Object.keys(p.serials).length!==backupTables.filter(t=>t.serial).length)bad();
 for(const t of backupTables){
  const rows=p.tables[t.name];if(!Array.isArray(rows))bad();
  const ids=new Set<number>();let max=0;
  for(const row of rows){
   if(!object(row)||Object.keys(row).length!==t.columns.length||!t.columns.every(c=>Object.hasOwn(row,c)))bad();
   const id=row[t.key];if(!positiveId(id)||ids.has(id as number))bad();ids.add(id as number);max=Math.max(max,id as number);
  }
  if(t.serial&&(!positiveId(p.serials[t.name])||p.serials[t.name]<max))bad();
 }
 const passTokens=new Set<string>();
 for(const row of p.tables.kg_device_passes){
  const token=row.token;if(typeof token!=="string"||!/^[A-Za-z0-9_-]{32}$/.test(token)||passTokens.has(token)||![0,1].includes(row.enabled as number)||!p.tables.kg_devices.some(d=>d.id===row.device_id))bad();
  passTokens.add(token as string);
  if(!publicDeviceSchema.safeParse(row.public_device).success||!object(row.supplements)||Object.entries(row.supplements).some(([key,value])=>key==="_stickerIntervalMonths"?value!==6&&value!==12:key==="_stickerOverride"?typeof value!=="string"||reportedStickerKey(...(value.split("|") as [string,string]))!==value:!supplementSchema.safeParse(value).success))bad();
 }
 if(p.tables.kg_settings.some(r=>r.id!==1))bad();
 const refs:Record<string,string>={customer:"kg_customers",device:"kg_devices",order:"kg_orders",expense:"kg_expenses",invoice:"kg_invoices"};
 const attachmentMap=new Map(p.tables.kg_attachments.map(r=>[r.id,r]));
 const seen=new Set<number>();let fileBytes=0;
 for(const f of p.files){
  if(!object(f)||!positiveId(f.id)||seen.has(f.id)||typeof f.data!=="string"||!(/^[A-Za-z0-9+/]*={0,2}$/).test(f.data)||f.data.length%4!==0)bad();
  const a=attachmentMap.get(f.id);if(!a)throw new Error("Datei ohne Dokumentzuordnung.");
  const ref=refs[String(a.related_type)];if(!ref||!p.tables[ref].some(r=>r.id===a.related_id))bad();
  const mime=String(a.mime_type);
  if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(mime))bad();
  const b=Buffer.from(f.data,"base64");fileBytes+=b.length;
  if(b.length!==a.size||b.length>8*1024*1024||fileBytes>MAX_ATTACHMENT_BYTES||b.length===0)bad();
  seen.add(f.id);
 }
 if(seen.size!==attachmentMap.size)bad();
 return p;
}
export function backupSummary(p:BackupPayload){return {createdAt:p.createdAt,counts:Object.fromEntries(backupTables.map(t=>[t.name,p.tables[t.name].length])),fileCount:p.files.length};}
