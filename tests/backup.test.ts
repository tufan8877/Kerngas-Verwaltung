import {test} from "node:test";
import {strict as assert} from "node:assert";
import {backupTables,backupSummary,validateBackup,encryptBackup,decryptBackup,validPassword,type BackupPayload} from "../server/backup-format";
const password="ein-langes-Testpasswort-2026";
function fixture():BackupPayload{
 const tables=Object.fromEntries(backupTables.map(t=>[t.name,[]]));
 const serials=Object.fromEntries(backupTables.filter(t=>t.serial).map(t=>[t.name,1]));
 const p:BackupPayload={version:1,createdAt:"2026-12-27T18:00:00.000Z",tables,serials,files:[]};
 function row(table:string,values:Record<string,unknown>){const t=backupTables.find(t=>t.name===table)!;return {...Object.fromEntries(t.columns.map(c=>[c,null])),...values};}
 p.tables.kg_customers.push(row("kg_customers",{id:1,name:"Testkunde"}));
 p.tables.kg_orders.push(row("kg_orders",{id:1,customer_id:1,customer_signature:"data:image/png;base64,AAAA"}));
 const file=Buffer.from("%PDF-1.4 Test");
 p.tables.kg_attachments.push(row("kg_attachments",{id:1,related_type:"order",related_id:1,mime_type:"application/pdf",size:file.length,storage_path:"order/1/abcd.pdf"}));
 p.files.push({id:1,data:file.toString("base64")});
 p.tables.kg_invoice_sequences.push({year:2026,last_value:73});
 p.serials.kg_customers=42;
 return p;
}
test("backup covers production data, serial high-water marks and files, not login credentials or tests",()=>{
 const p=fixture();assert.deepEqual(validateBackup(p),p);
 assert.equal(backupSummary(p).counts.kg_orders,1);assert.equal(backupSummary(p).fileCount,1);
 assert.ok(!backupTables.some(t=>t.name==="kg_user_sessions"||t.name==="kg_test_cases"));
 assert.equal(p.serials.kg_customers,42);
 assert.equal(p.tables.kg_invoice_sequences[0].last_value,73);
});
test("backup is encrypted, authenticated, and preserves data on round trip",async()=>{
 const p=fixture(),a=await encryptBackup(p,password),b=await encryptBackup(p,password);
 assert.ok(!a.equals(b));assert.ok(!a.includes(Buffer.from("Testkunde")));assert.ok(!a.includes(Buffer.from("customer_signature")));
 assert.deepEqual(await decryptBackup(a,password),p);
 await assert.rejects(decryptBackup(a,"falsches-Passwort-2026"));
 const corrupt=Buffer.from(a);corrupt[corrupt.length-1]^=1;await assert.rejects(decryptBackup(corrupt,password));
 await assert.rejects(decryptBackup(a.subarray(0,a.length-5),password));
 assert.equal(validPassword("kurz"),false);
 await assert.rejects(encryptBackup(p,"kurz"));
});
test("rejects incomplete attachments, unknown tables, duplicate IDs and invalid sequence positions",()=>{
 const missing=fixture();missing.files=[];assert.throws(()=>validateBackup(missing));
 const wrong=fixture();wrong.files[0].data=Buffer.from("other").toString("base64");assert.throws(()=>validateBackup(wrong));
 const badLink=fixture();badLink.tables.kg_attachments[0].related_id=2;assert.throws(()=>validateBackup(badLink));
 const extra=fixture();extra.tables.kg_test_cases=[];assert.throws(()=>validateBackup(extra));
 const duplicate=fixture();duplicate.tables.kg_customers.push(duplicate.tables.kg_customers[0]);assert.throws(()=>validateBackup(duplicate));
 const badSerial=fixture();badSerial.serials.kg_customers=0;assert.throws(()=>validateBackup(badSerial));
 const missingColumn=fixture();delete missingColumn.tables.kg_orders[0].customer_signature;assert.throws(()=>validateBackup(missingColumn));
});
test("older backups restore without a devices-pass table and new backups preserve private tokens",()=>{
 const old=fixture();delete old.tables.kg_device_passes;assert.deepEqual(validateBackup(old).tables.kg_device_passes,[]);
 const p=fixture();const t=backupTables.find(t=>t.name==="kg_devices")!;p.tables.kg_devices.push({...Object.fromEntries(t.columns.map(c=>[c,null])),id:1,customer_id:1});
 p.tables.kg_device_passes.push({device_id:1,token:"a".repeat(32),enabled:1,public_device:{manufacturer:"Vaillant",model:"VCW",year:null,powerKw:24},supplements:{},created_at:"2026-12-29T12:00:00Z"});
 assert.deepEqual(validateBackup(p),p);
 const pass=p.tables.kg_device_passes[0];
 pass.supplements={_stickerIntervalMonths:6};assert.deepEqual(validateBackup(p),p);
 pass.supplements={_stickerIntervalMonths:12,_stickerOverride:"2027-01-02|2027-07-14"};assert.deepEqual(validateBackup(p),p);
 pass.supplements={_stickerIntervalMonths:12,_stickerOverride:"invalid"};assert.throws(()=>validateBackup(p));
 pass.supplements={_stickerIntervalMonths:9};assert.throws(()=>validateBackup(p));
 pass.supplements={};p.tables.kg_device_passes[0].device_id=2;assert.throws(()=>validateBackup(p));
});
