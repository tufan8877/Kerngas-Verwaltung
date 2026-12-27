import {useState,useRef,type FormEvent} from "react";
import {Download,ShieldCheck,HardDrive,AlertTriangle,Upload,LockKeyhole} from "lucide-react";

const labels:Record<string,string>={kg_customers:"Kunden",kg_devices:"Gasgeräte",kg_orders:"Serviceaufträge / Arbeitsberichte",kg_contracts:"Wartungsverträge",kg_invoices:"Rechnungen",kg_invoice_items:"Rechnungspositionen",kg_invoice_sequences:"Nummernkreise",kg_payments:"Zahlungen",kg_expenses:"Ausgaben",kg_settings:"Firmeneinstellungen",kg_attachments:"Dokumente",kg_audit_events:"Änderungsprotokoll"};
type Preview={createdAt:string;counts:Record<string,number>;fileCount:number;targetEmpty:boolean};
const phrase="LEERE DATENBANK WIEDERHERSTELLEN";
async function responseError(r:Response){const d=await r.json().catch(()=>({}));return new Error(d.message||"Vorgang fehlgeschlagen ("+r.status+").");}
export function BackupPanel({onRestored}:{onRestored:()=>void}){
 const [password,setPassword]=useState(""),[repeat,setRepeat]=useState("");
 const [file,setFile]=useState<File|null>(null),[restorePassword,setRestorePassword]=useState(""),[confirmation,setConfirmation]=useState("");
 const [preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const locked=useRef(false),fileInput=useRef<HTMLInputElement>(null);
 async function run(name:string,action:()=>Promise<void>){if(locked.current)return;locked.current=true;setBusy(name);setError("");setNotice("");try{await action();}catch(e){setError((e as Error).message);}finally{locked.current=false;setBusy("");}}
 function exportBackup(e:FormEvent){e.preventDefault();if(password!==repeat){setError("Passwörter stimmen nicht überein.");return;}void run("export",async()=>{
  const r=await fetch("/api/backup/export",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})});
  if(!r.ok||!r.headers.get("content-type")?.includes("application/octet-stream"))throw await responseError(r);
  const filename=r.headers.get("content-disposition")?.match(/filename=([A-Za-z0-9._-]+)/)?.[1]||"KERNGAS-Backup.kgbackup";
  const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  setPassword("");setRepeat("");setNotice("Sicherungsdatei erstellt. Bitte kontrolliere die Downloads und bewahre die Datei getrennt vom Server auf.");
 });}
 function formData(){if(!file)throw new Error("Bitte eine Sicherungsdatei wählen.");const data=new FormData();data.append("backup",file);data.append("password",restorePassword);return data;}
 function inspect(e:FormEvent){e.preventDefault();setPreview(null);setConfirmation("");void run("inspect",async()=>{
  const r=await fetch("/api/backup/inspect",{method:"POST",credentials:"same-origin",body:formData()});if(!r.ok)throw await responseError(r);setPreview(await r.json());setNotice("Sicherung erfolgreich entschlüsselt und auf Vollständigkeit geprüft. Es wurden noch keine Daten übernommen.");
 });}
 function restore(e:FormEvent){e.preventDefault();if(!preview?.targetEmpty||confirmation!==phrase)return;if(!confirm("Sicherung wirklich in die leere Datenbank übernehmen? Die Prüfung erfolgt serverseitig erneut."))return;
 void run("restore",async()=>{const form=formData();form.append("confirmation",confirmation);const r=await fetch("/api/backup/restore",{method:"POST",credentials:"same-origin",body:form});if(!r.ok)throw await responseError(r);
  setPreview(null);setFile(null);setRestorePassword("");setConfirmation("");if(fileInput.current)fileInput.current.value="";setNotice("Wiederherstellung abgeschlossen. Prüfe Kundenakten, Rechnungen und Dokumente in der Verwaltung.");onRestored();
 });}
 return <div className="panel" style={{marginBottom:20}}>
  <div className="panel-title"><h3><HardDrive size={19}/> Datensicherung und Wiederherstellung</h3></div>
  <div className="hint"><ShieldCheck size={19}/><div>Verschlüsselte Sicherung der Geschäftsdaten einschließlich Rechnungen, Nummernkreisen, Arbeitsberichten, Unterschriften, Firmeneinstellungen und gespeicherten Dateien. Keine Zugangsdaten oder Testdaten.</div></div>
  {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
  <form onSubmit={exportBackup}><fieldset disabled={!!busy} style={{border:0,padding:0,margin:0}}>
   <h3><LockKeyhole size={17}/> Sicherung erstellen</h3><p className="subtle">Mindestens 12 Zeichen. Bewahre das Passwort separat auf – ohne Passwort ist die Sicherung nicht wiederherstellbar.</p>
   <div className="form-grid"><label className="field"><span>Sicherungspasswort *</span><input type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <label className="field"><span>Passwort wiederholen *</span><input type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={repeat} onChange={e=>setRepeat(e.target.value)}/></label></div>
   <button className="btn primary" type="submit"><Download size={17}/> {busy==="export"?"Sicherung wird erstellt …":"Verschlüsselte Sicherung herunterladen"}</button>
   <p className="subtle">Manueller Download · bis 12 MB Datenbankdaten und 12 MB gespeicherte Dokumente. Bei Überschreitung wird keine Teilsicherung erstellt. Für größere Datenbestände ist eine externe Vollsicherung nötig.</p>
  </fieldset></form>
  <hr style={{border:0,borderTop:"1px solid #dfe6ed",margin:"24px 0"}}/>
  <form onSubmit={inspect}><fieldset disabled={!!busy} style={{border:0,padding:0,margin:0}}>
   <h3><Upload size={18}/> Sicherung überprüfen / wiederherstellen</h3>
   <p className="subtle">Eine Prüfung ist jederzeit möglich. Eine Wiederherstellung ist ausschließlich auf einer neuen, leeren KERNGAS-Datenbank möglich.</p>
   <div className="form-grid"><label className="field"><span>Sicherungsdatei (.kgbackup) *</span><input type="file" ref={fileInput} accept=".kgbackup" required onChange={e=>{setFile(e.target.files?.[0]||null);setPreview(null);setConfirmation("");}}/></label><label className="field"><span>Sicherungspasswort *</span><input type="password" autoComplete="off" required minLength={12} maxLength={256} value={restorePassword} onChange={e=>{setRestorePassword(e.target.value);setPreview(null);setConfirmation("");}}/></label></div>
   <button className="btn ghost" type="submit"><ShieldCheck size={17}/> {busy==="inspect"?"Sicherung wird geprüft …":"Sicherung überprüfen"}</button>
  </fieldset></form>
  {preview&&<div style={{marginTop:18}}>
   <h3>Sicherung vom {new Date(preview.createdAt).toLocaleString("de-AT",{timeZone:"Europe/Vienna"})}</h3>
   <div className="table-scroll"><table><thead><tr><th>Bereich</th><th>Datensätze</th></tr></thead><tbody>{Object.entries(preview.counts).map(([k,n])=><tr key={k}><td>{labels[k]||k}</td><td>{n}</td></tr>)}</tbody></table></div>
   {!preview.targetEmpty?<div className="hint"><AlertTriangle size={18}/> Wiederherstellung gesperrt: Diese Datenbank enthält bereits Geschäftsdaten. Die Prüfung hat nichts verändert.</div>:
   <form onSubmit={restore}><div className="hint"><AlertTriangle size={18}/> Ziel ist derzeit leer. Die Datenbank wird unmittelbar vor der Übernahme erneut geprüft.</div><label className="field"><span>Zur Bestätigung eingeben: {phrase}</span><input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" disabled={!!busy}/></label><button className="btn primary" type="submit" disabled={!!busy||confirmation!==phrase}>{busy==="restore"?"Wiederherstellung läuft …":"Sicherung wiederherstellen"}</button></form>}
  </div>}
  <div className="hint" style={{marginTop:20}}><AlertTriangle size={18}/><div>Empfehlung: Nach jedem Arbeitstag eine Sicherung herunterladen und zusätzlich auf einem verschlüsselten externen Datenträger aufbewahren. Automatische externe Sicherungen sind noch nicht eingerichtet.</div></div>
 </div>;
}
