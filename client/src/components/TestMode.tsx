import {MailSetup} from "./MailComposer";
import {useEffect,useRef,useState,type FormEvent,type ComponentType} from "react";
import {AlertTriangle,ArrowLeft,Download,FileText,FlaskConical,Plus,Trash2,X} from "lucide-react";
import {testBalance,testInvoiceNumber,testOrderNumber,type TestCase,type TestOrder,type TestInvoiceInput} from "../../../shared/test-mode";

const money=(n:number)=>new Intl.NumberFormat("de-AT",{style:"currency",currency:"EUR"}).format(n/100);
const today=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});
const blankOrder=():TestOrder=>({device:"Junkers HG 15 WK 19 E",type:"Überprüfung",serviceDate:today(),description:"Technische Überprüfung – Test",findings:"",workDone:"",laborMinutes:60,customerSignature:null,technicianSignature:null});
const statusLabel={issued:"Offen",paid:"Bezahlt",void:"Storniert"};
async function api<T>(url:string,method="GET",body?:unknown):Promise<T>{
 const res=await fetch("/api/test-cases"+url,{method,credentials:"same-origin",headers:{"Content-Type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.message||"Testbereich nicht verfügbar.");return data;
}
export function TestMode({onBack,SignatureControl}:{onBack:()=>void;SignatureControl:ComponentType<{value?:string|null;onChange:(v:string|null)=>void}>}){
 const [rows,setRows]=useState<TestCase[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [order,setOrder]=useState<TestOrder>(blankOrder),[selectedId,setSelectedId]=useState<number|null>(null);
 const [tax,setTax]=useState<TestInvoiceInput["taxMode"]>("small_business"),[method,setMethod]=useState<TestInvoiceInput["method"]>("open");
 const [lines,setLines]=useState<TestInvoiceInput["items"]>([]),[payAmount,setPayAmount]=useState(""),[payMethod,setPayMethod]=useState<"cash"|"bank"|"card">("bank");
 const locked=useRef(false);
 const selected=rows.find(r=>r.id===selectedId),invoice=selected?.data.invoice;
 const load=async()=>{setLoading(true);setError("");try{setRows(await api<TestCase[]>(""));}catch(e){setError((e as Error).message);}finally{setLoading(false);}};
 useEffect(()=>{void load();},[]);
 function choose(row:TestCase){
  setSelectedId(row.id);setLines([{description:"Technische Überprüfung einer "+row.data.order.device,quantity:1,unitPrice:179}]);setMethod("open");setPayAmount(row.data.invoice?String(testBalance(row.data.invoice)/100):"");setError("");
 }
 async function run(action:()=>Promise<void>,message:string){
  if(locked.current)return;locked.current=true;setBusy(true);setError("");setNotice("");
  try{await action();setNotice(message);}catch(e){setError((e as Error).message);}finally{locked.current=false;setBusy(false);}
 }
 function update(row:TestCase){setRows(prev=>prev.map(r=>r.id===row.id?row:r));setPayAmount(row.data.invoice?String(testBalance(row.data.invoice)/100):"");}
 function createOrder(e:FormEvent){e.preventDefault();void run(async()=>{const r=await api<TestCase>("","POST",order);setRows(prev=>[r,...prev]);choose(r);},"Test-Serviceauftrag gespeichert.");}
 function createInvoice(e:FormEvent){e.preventDefault();if(!selected)return;void run(async()=>{update(await api<TestCase>("/"+selected.id+"/invoice","POST",{taxMode:tax,method,items:lines}));},"Testrechnung ausgestellt.");}
 function payment(e:FormEvent){e.preventDefault();if(!selected)return;void run(async()=>{update(await api<TestCase>("/"+selected.id+"/payment","POST",{amountCents:Math.round(Number(payAmount)*100),method:payMethod}));},"Testzahlung simuliert.");}
 const changeOrder=(key:keyof TestOrder,v:string|number)=>setOrder(p=>({...p,[key]:v}));
 const changeLine=(index:number,key:"description"|"quantity"|"unitPrice",v:string|number)=>setLines(p=>p.map((l,i)=>i===index?{...l,[key]:v}:l));
 const pdfLinks=(id:number,kind:"invoice"|"order",label:string)=><div className="actions"><a className="mini" href={"/api/test-cases/"+id+"/"+kind+".pdf?preview=1"} target="_blank" rel="noreferrer"><FileText size={15}/> {label} öffnen</a><a className="mini" href={"/api/test-cases/"+id+"/"+kind+".pdf"}><Download size={15}/> PDF</a></div>;
 return <>
  <div className="section-head"><div><p className="eyebrow">KERNGAS / TESTBEREICH</p><h1><FlaskConical size={25}/> Testmodus</h1><p className="subtle">Serviceaufträge und Rechnungen ohne echte Buchung ausprobieren.</p></div><button className="btn ghost" onClick={onBack}><ArrowLeft size={17}/> Echte Verwaltung</button></div>
  <div className="hint" style={{borderColor:"#ed273a",background:"#fff1f2",color:"#9f1239"}}><AlertTriangle size={20}/><div><strong>TESTMODUS – keine echten Geschäftsvorfälle</strong><br/>Alle Vorgänge in diesem Bereich sind löschbar. Sie verwenden ausschließlich einen Musterkunden und eigene TEST-Nummern. Echte Kunden, Aufträge, Rechnungen, Zahlungen und Buchhaltung bleiben unverändert. Test-E-Mails werden tatsächlich verschickt.</div></div>
  {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
  <MailSetup/>
  <div className="panel"><div className="panel-title"><h3>Neuer Test-Serviceauftrag</h3></div><form onSubmit={createOrder}>
   <fieldset disabled={busy||loading} style={{border:0,padding:0,margin:0}}><div className="form-grid">
    <label className="field"><span>Kunde</span><input readOnly value="KERNGAS Testkunde"/></label>
    <label className="field"><span>Gerätebezeichnung *</span><input required maxLength={120} value={order.device} onChange={e=>changeOrder("device",e.target.value)}/></label>
    <label className="field"><span>Auftragsart</span><select value={order.type} onChange={e=>changeOrder("type",e.target.value)}>{["Wartung","Reparatur","Störung","Überprüfung","Sonstiges"].map(t=><option key={t}>{t}</option>)}</select></label>
    <label className="field"><span>Leistungsdatum *</span><input type="date" required max={today()} value={order.serviceDate} onChange={e=>changeOrder("serviceDate",e.target.value)}/></label>
    <label className="field"><span>Arbeitszeit (Min.)</span><input type="number" min={0} max={1440} required value={order.laborMinutes} onChange={e=>changeOrder("laborMinutes",Number(e.target.value))}/></label>
    <label className="field wide"><span>Auftragsbeschreibung</span><textarea rows={2} maxLength={2000} value={order.description} onChange={e=>changeOrder("description",e.target.value)}/></label>
    <label className="field wide"><span>Befund / Messwerte</span><textarea rows={2} maxLength={2000} value={order.findings} onChange={e=>changeOrder("findings",e.target.value)}/></label>
    <label className="field wide"><span>Durchgeführte Arbeiten (Test)</span><textarea rows={3} maxLength={8000} value={order.workDone} onChange={e=>changeOrder("workDone",e.target.value)}/></label>
    <div className="field wide"><span>Testunterschrift Kunde (nur fiktiv)</span><SignatureControl value={order.customerSignature} onChange={v=>setOrder(p=>({...p,customerSignature:v}))}/></div>
    <div className="field wide"><span>Testunterschrift Techniker (nur fiktiv)</span><SignatureControl value={order.technicianSignature} onChange={v=>setOrder(p=>({...p,technicianSignature:v}))}/></div>
   </div><button className="btn primary full" type="submit"><Plus size={16}/> Test-Serviceauftrag erstellen</button></fieldset>
  </form></div>
  <div className="panel"><div className="panel-title"><h3>Test-Serviceaufträge ({rows.length})</h3><button className="mini" disabled={busy||loading} onClick={()=>void load()}>Aktualisieren</button></div>
   {loading?<p>Testbereich wird geladen …</p>:!rows.length?<p className="subtle">Noch keine Testaufträge vorhanden.</p>:<div className="table-scroll"><table><thead><tr><th>Auftragsnummer</th><th>Gerät</th><th>Leistung</th><th>Testrechnung</th><th>Aktionen</th></tr></thead><tbody>
    {rows.map(r=><tr key={r.id}><td><button className="text-button" disabled={busy} onClick={()=>choose(r)}>{testOrderNumber(r.id)}</button></td><td>{r.data.order.device}</td><td>{r.data.order.type}</td><td>{r.data.invoice?<><strong>{testInvoiceNumber(r.id,r.data.invoiceVersion)}</strong><small style={{display:"block"}}>{statusLabel[r.data.invoice.status]}</small></>:"–"}</td><td><div className="actions"><button className="mini important" disabled={busy} onClick={()=>choose(r)}>Öffnen</button>{pdfLinks(r.id,"order","Bericht")}<button className="mini danger" disabled={busy} onClick={()=>{if(confirm("Diesen Testauftrag samt gegebenenfalls vorhandener Testrechnung und Testzahlungen löschen? Echte Daten bleiben unverändert."))void run(async()=>{await api("/"+r.id,"DELETE",{confirmation:"TESTAUFTRAG"});setRows(prev=>prev.filter(x=>x.id!==r.id));if(selectedId===r.id)setSelectedId(null);},"Testauftrag gelöscht.");}}><Trash2 size={15}/> Löschen</button></div></td></tr>)}
   </tbody></table></div>}
  </div>
  {selected&&<div className="panel"><div className="panel-title"><h3>{testOrderNumber(selected.id)} – Testrechnung</h3><button className="mini" onClick={()=>setSelectedId(null)} disabled={busy}><X size={15}/> Schließen</button></div>
   <p className="subtle">KERNGAS Testkunde · {selected.data.order.device} · {selected.data.order.serviceDate}</p>
   {!invoice?<form onSubmit={createInvoice}><fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
    <h3>Rechnungspositionen</h3>{lines.map((l,i)=><div className="invoice-line" key={i}><input aria-label="Leistung" required maxLength={700} value={l.description} onChange={e=>changeLine(i,"description",e.target.value)}/><input aria-label="Menge" type="number" required min=".01" max="999" step=".01" value={l.quantity} onChange={e=>changeLine(i,"quantity",Number(e.target.value))}/><input aria-label="Einzelpreis" type="number" required min="0" max="100000" step=".01" value={l.unitPrice} onChange={e=>changeLine(i,"unitPrice",Number(e.target.value))}/><button type="button" className="icon-btn" disabled={lines.length===1} onClick={()=>setLines(p=>p.filter((_,j)=>j!==i))}><X size={16}/></button></div>)}
    <button type="button" className="text-button" disabled={lines.length>=80} onClick={()=>setLines(p=>[...p,{description:"",quantity:1,unitPrice:0}])}><Plus size={16}/> Weitere Position</button>
    <p className="invoice-sum">Netto: {money(lines.reduce((sum,l)=>sum+Math.round(Math.round(l.quantity*100)*Math.round(l.unitPrice*100)/100),0))}</p>
    <div className="form-grid"><label className="field"><span>Steuermodus (nur Test)</span><select value={tax} onChange={e=>setTax(e.target.value as typeof tax)}><option value="small_business">Kleinunternehmer – ohne USt.</option><option value="regular">20 % USt.</option></select></label>
    <label className="field"><span>Zahlungsstatus (simuliert)</span><select value={method} onChange={e=>setMethod(e.target.value as typeof method)}><option value="open">Offen</option><option value="cash">Bar bezahlt</option><option value="card">Karte bezahlt</option><option value="bank">Überweisung erhalten</option></select></label></div>
    <button className="btn primary full" type="submit">Testrechnung ausstellen</button></fieldset></form>:<>
    <h3>{testInvoiceNumber(selected.id,selected.data.invoiceVersion)} · {statusLabel[invoice.status]}</h3>
    <div className="table-scroll"><table><thead><tr><th>Leistung</th><th>Menge</th><th>Netto</th></tr></thead><tbody>{invoice.items.map((l,i)=><tr key={i}><td>{l.description}</td><td>{l.quantityHundredths/100}</td><td>{money(l.totalCents)}</td></tr>)}</tbody></table></div>
    <p>Netto: {money(invoice.netCents)} · USt.: {money(invoice.vatCents)}</p><h2>Brutto: {money(invoice.grossCents)}</h2><p>Offen: {money(testBalance(invoice))}</p>
    <div className="actions">{pdfLinks(selected.id,"invoice","Testrechnung")}{invoice.status==="issued"&&!invoice.payments.length&&<button className="mini danger" disabled={busy} onClick={()=>void run(async()=>update(await api<TestCase>("/"+selected.id+"/void","POST")),"Testrechnung storniert.")}>Test-Storno</button>}<button className="mini danger" disabled={busy} onClick={()=>{if(confirm("Testrechnung und zugehörige simulierte Zahlungen endgültig löschen?"))void run(async()=>{update(await api<TestCase>("/"+selected.id+"/invoice","DELETE"));},"Testrechnung gelöscht.");}}><Trash2 size={15}/> Testrechnung löschen</button></div>
    {invoice.status==="issued"&&testBalance(invoice)>0&&<form onSubmit={payment} style={{marginTop:20}}><h3>Testzahlung simulieren</h3><div className="form-grid"><label className="field"><span>Betrag (€)</span><input type="number" required min=".01" max={testBalance(invoice)/100} step=".01" value={payAmount} onChange={e=>setPayAmount(e.target.value)}/></label><label className="field"><span>Zahlungsart</span><select value={payMethod} onChange={e=>setPayMethod(e.target.value as typeof payMethod)}><option value="bank">Überweisung</option><option value="cash">Bar</option><option value="card">Karte</option></select></label></div><button className="btn primary full" type="submit" disabled={busy}>Testzahlung speichern</button></form>}
   </>}
  </div>}
  {selected&&<MailSetup key={selected.id+":"+selected.data.invoiceVersion+":"+!!invoice} testCase={{id:selected.id,orderLabel:testOrderNumber(selected.id),invoiceLabel:invoice?testInvoiceNumber(selected.id,selected.data.invoiceVersion):undefined}}/>}
 </>;
}
