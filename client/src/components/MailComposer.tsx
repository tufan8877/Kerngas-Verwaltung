import {useEffect,useRef,useState,type FormEvent} from "react";
import {Mail,Send,AlertTriangle,RefreshCw} from "lucide-react";
import {defaultMailBody,defaultMailSubject,type MailKind} from "../../../shared/mail-template";
type Kind=MailKind;
export type MailContext={customerId:number;customerName:string;company?:boolean;recipient:string;kind:Kind;invoiceChoices:{id:number;label:string}[];order?:{id:number;label:string};invoiceId?:number;orderId?:number;contractId?:number;contractLabel?:string;due?:string;balance?:string};
type Status={configured:boolean;provider:string|null;from:string|null};
type Log={id:number;createdAt:string;status:string;recipient:string;subject:string;kind:string;documents:string[]};
async function call<T>(path:string,body?:unknown):Promise<T>{
 const r=await fetch("/api/mail/"+path,{credentials:"same-origin",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"E-Mail-Funktion nicht verfügbar.");return d;
}
export function MailComposer({context:c,onSent}:{context:MailContext;onSent:()=>void}){
 const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[sent,setSent]=useState(false);
 const [invoiceId,setInvoiceId]=useState<number|undefined>(c.invoiceId),[report,setReport]=useState(!!c.orderId),[resend,setResend]=useState(false),[confirmed,setConfirmed]=useState(false);
 const [recipient,setRecipient]=useState(c.recipient);
 const recipientEditable=c.kind==="documents"&&!!invoiceId;
 const target=(recipientEditable?recipient:c.recipient).trim();
 const alternate=recipientEditable&&target.toLowerCase()!==c.recipient.trim().toLowerCase();
 const initialSubject=defaultMailSubject(c.kind,c.invoiceChoices.find(i=>i.id===c.invoiceId)?.label,!!c.orderId,c.order?.label);
 const [subject,setSubject]=useState(initialSubject),[subjectEdited,setSubjectEdited]=useState(false);
 const [body,setBody]=useState(()=>defaultMailBody({kind:c.kind,customerName:c.customerName,company:c.company,invoiceNumber:c.invoiceChoices[0]?.label,contractLabel:c.contractLabel,due:c.due,balance:c.balance}));
 useEffect(()=>{if(!subjectEdited)setSubject(defaultMailSubject(c.kind,c.invoiceChoices.find(i=>i.id===invoiceId)?.label,report,report?c.order?.label:undefined));},[c,invoiceId,report,subjectEdited]);
 const lock=useRef(false);
 useEffect(()=>{call<Status>("status").then(setStatus).catch(e=>setError(e.message));},[]);
 function send(e:FormEvent){e.preventDefault();if(lock.current||!status?.configured||!confirmed||sent||!target)return;
  lock.current=true;setBusy(true);setError("");setNotice("");
  void call<{message:string}>("send",{customerId:c.customerId,recipient:target,alternateRecipientConfirmed:alternate&&confirmed,kind:c.kind,invoiceId,orderId:c.kind==="documents"&&report?c.order?.id:undefined,contractId:c.contractId,subject,body,requestId:crypto.randomUUID(),resend,confirmed:true})
   .then(r=>{setSent(true);setNotice(r.message+" Die Zustellung ins Kundenpostfach ist damit noch nicht bestätigt.");onSent();})
   .catch(e=>{setError(e.message);setConfirmed(false);onSent();}).finally(()=>{lock.current=false;setBusy(false);});
 }
 const missing=!target;
 return <form onSubmit={send}><fieldset disabled={busy||sent} style={{border:0,padding:0,margin:0}}>
  {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
  {status&&!status.configured&&<div className="hint"><AlertTriangle size={18}/> E-Mail-Versand noch nicht eingerichtet. SMTP oder Brevo in den Render-Umgebungsvariablen konfigurieren.</div>}
  {missing&&!recipientEditable&&<div className="hint"><AlertTriangle size={18}/> Keine E-Mail-Adresse hinterlegt. {c.kind==="documents"&&c.invoiceChoices.length>0?"Bitte eine Rechnung auswählen und eine Empfängeradresse eingeben oder die Kundenakte bearbeiten.":"Bitte zuerst die Kundenakte bearbeiten."}</div>}
  <div className="form-grid"><label className="field"><span>Absender</span><input readOnly value={status?.from||"Noch nicht eingerichtet"}/></label>
   <label className="field"><span>{recipientEditable?"Empfänger-E-Mail-Adresse *":"Empfänger (Kundenakte)"}</span><input type="email" required={recipientEditable} maxLength={254} readOnly={!recipientEditable} value={recipientEditable?recipient:c.recipient} placeholder={recipientEditable?"name@beispiel.at":"Keine E-Mail-Adresse"} onChange={e=>{setRecipient(e.target.value);setConfirmed(false);}}/>{recipientEditable&&<small>Nur für diese E-Mail änderbar. Die gespeicherte Kundenadresse bleibt unverändert.</small>}</label>
   {alternate&&target&&<div className="field wide"><div className="hint"><AlertTriangle size={18}/> Abweichende Empfängeradresse. Bitte prüfen, ob der Empfänger die Rechnung und gegebenenfalls den Arbeitsbericht erhalten darf.</div>{c.recipient&&<button type="button" className="mini" onClick={()=>{setRecipient(c.recipient);setConfirmed(false);}}>Gespeicherte Kundenadresse verwenden</button>}</div>}
   <label className="field wide"><span>Betreff *</span><input required maxLength={180} value={subject} onChange={e=>{setSubject(e.target.value);setSubjectEdited(true);setConfirmed(false);}}/></label>
   <label className="field wide"><span>Nachricht *</span><textarea rows={9} required maxLength={10000} value={body} onChange={e=>{setBody(e.target.value);setConfirmed(false);}}/></label>
  </div>
  {c.kind==="documents"&&<><h3>PDF-Anhänge</h3>{c.invoiceChoices.length>0&&<label className="field"><span>Rechnung</span><select value={invoiceId||""} onChange={e=>{setInvoiceId(e.target.value?Number(e.target.value):undefined);if(!e.target.value)setRecipient(c.recipient);setConfirmed(false);}}><option value="">Keine Rechnung</option>{c.invoiceChoices.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label>}
  {c.order&&<label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={report} onChange={e=>{setReport(e.target.checked);setConfirmed(false);}}/> Arbeitsbericht {c.order.label} anhängen</label>}</>}
  {c.kind==="payment_reminder"&&<p>PDF-Anhang: Rechnung {c.invoiceChoices[0]?.label}</p>}
  <div className="hint">Das KERNGAS-Logo, die Firmensignatur und die zutreffenden Kunden- und Dokumentnummern werden automatisch ergänzt. Nur echte, gespeicherte Dokumente werden versendet.</div>
  <label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={resend} onChange={e=>{setResend(e.target.checked);setConfirmed(false);}}/> Erneuten Versand ausdrücklich erlauben (Versandverlauf bzw. Anbieter vorher prüfen)</label>
  <label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {alternate?<>Abweichende Empfängeradresse {target||"–"}, Nachricht und Anhänge geprüft; ich bin zum Versand an diese Adresse berechtigt.</>:<>Empfänger, Nachricht und Anhänge geprüft – Versand an {target||"die Kundenadresse"} bestätigen.</>}</label>
  <button type="submit" className="btn primary full" disabled={busy||sent||!status?.configured||missing||!confirmed||(c.kind==="documents"&&!invoiceId&&!report)}><Send size={17}/> {busy?"E-Mail wird versendet …":sent?"Vom Versanddienst angenommen":"E-Mail versenden"}</button>
 </fieldset></form>;
}
export function MailHistory({customerId,version}:{customerId:number;version:number}){
 const [rows,setRows]=useState<Log[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const reload=()=>{setLoading(true);setError("");call<Log[]>("history/"+customerId).then(setRows).catch(e=>setError(e.message)).finally(()=>setLoading(false));};
 useEffect(()=>{reload();},[customerId,version]);
 const labels:Record<string,string>={pending:"Versand offen / unklar",sent:"Vom Versanddienst angenommen",failed:"Fehlgeschlagen",unknown:"Nicht bestätigt"};
 return <section className="panel"><div className="panel-title"><h3><Mail size={18}/> E-Mail-Versandverlauf</h3><button className="mini" onClick={reload}><RefreshCw size={15}/> Aktualisieren</button></div>
 {error&&<div className="error">{error}</div>}{loading?<p>Versandverlauf wird geladen …</p>:!rows.length?<p className="subtle">Noch keine E-Mails aus der Verwaltung versendet.</p>:rows.map(r=><div className="listline" key={r.id}><div><strong>{r.subject}</strong><small>{new Date(r.createdAt).toLocaleString("de-AT",{timeZone:"Europe/Vienna"})} · {r.recipient}</small><small>{r.documents.join(" · ")}</small></div><strong>{labels[r.status]||r.status}</strong></div>)}
 </section>;
}
export function MailSetup({testCase}:{testCase?:{id:number;orderLabel:string;invoiceLabel?:string}}={}){
 const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
 const [recipient,setRecipient]=useState(""),[order,setOrder]=useState(true),[invoice,setInvoice]=useState(!!testCase?.invoiceLabel),[previewKind,setPreviewKind]=useState<Kind>("documents");
 const lock=useRef(false);
 useEffect(()=>{call<Status>("status").then(s=>{setStatus(s);setRecipient(s.from||"");}).catch(e=>setError(e.message));},[]);
 function sendTest(e:FormEvent){
  e.preventDefault();
  if(lock.current||!status?.configured||!confirmed||!recipient.trim()||(previewKind==="documents"&&testCase&&!order&&!invoice)||(previewKind==="payment_reminder"&&!testCase?.invoiceLabel))return;
  lock.current=true;setBusy(true);setError("");setNotice("");setConfirmed(false);
  void call<{message:string}>("test",{confirmed:true,recipient:recipient.trim(),previewKind,...(testCase&&previewKind!=="maintenance_reminder"?{documents:{caseId:testCase.id,order:previewKind==="documents"&&order,invoice:previewKind==="payment_reminder"||invoice}}:{})}).then(r=>setNotice(r.message)).catch(e=>setError(e.message)).finally(()=>{lock.current=false;setBusy(false);});
 }
 return <div className="panel"><h3><Mail size={18}/> {testCase?"Testunterlagen per E-Mail senden":"E-Mail-Versand"}</h3>
  {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="success" role="status">{notice}</p>}
  {status?.configured?<><p>Absender: {status.from} ({status.provider==="smtp"?"SMTP":"Brevo HTTPS"}).</p><p className="subtle">Echte E-Mail mit {testCase?"gekennzeichneten Testunterlagen":"gekennzeichnetem Muster-PDF"}. Nur an eine Adresse senden, deren Inhaber dem Test zugestimmt hat. Keine echten Geschäftsvorfälle werden erstellt.</p>
   <form onSubmit={sendTest}><fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
   <label className="field"><span>Empfänger-E-Mail-Adresse *</span><input type="email" required maxLength={254} value={recipient} placeholder="name@beispiel.at" onChange={e=>{setRecipient(e.target.value);setConfirmed(false);setNotice("");}}/></label>
   <label className="field" style={{margin:"12px 0"}}><span>E-Mail-Vorlage testen</span><select value={previewKind} onChange={e=>{setPreviewKind(e.target.value as Kind);setConfirmed(false);setNotice("");}}><option value="documents">Rechnung / Arbeitsbericht</option>{testCase?.invoiceLabel&&<option value="payment_reminder">Zahlungserinnerung</option>}<option value="maintenance_reminder">Wartungserinnerung</option></select></label>
   {previewKind==="payment_reminder"&&<p>PDF-Anhang: Testrechnung {testCase?.invoiceLabel}</p>}
   {previewKind==="maintenance_reminder"&&<p>Wartungserinnerung ohne PDF-Anhang (fiktive Daten).</p>}
   {previewKind==="documents"&&testCase&&<><h3>PDF-Anhänge</h3><label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={order} onChange={e=>{setOrder(e.target.checked);setConfirmed(false);}}/> Test-Arbeitsbericht {testCase.orderLabel}</label>
   {testCase.invoiceLabel&&<label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={invoice} onChange={e=>{setInvoice(e.target.checked);setConfirmed(false);}}/> Testrechnung {testCase.invoiceLabel}</label>}</>}
   <label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Testversand an {recipient.trim()||"die eingegebene Adresse"} bestätigen</label>
   <button type="submit" className="btn primary" disabled={busy||!confirmed||!recipient.trim()||!!(previewKind==="documents"&&testCase&&!order&&!invoice)}><Send size={17}/> {busy?"Test-E-Mail wird versendet …":"Test-E-Mail senden"}</button></fieldset></form></>:status?<p className="subtle">Noch nicht eingerichtet. Zugangsdaten ausschließlich bei Render unter Environment hinterlegen. SMTP: MAIL_PROVIDER, MAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD. Alternativ: MAIL_PROVIDER=brevo, MAIL_FROM, BREVO_API_KEY.</p>:!error?<p className="subtle">Versandkonfiguration wird geprüft …</p>:null}</div>;
}
