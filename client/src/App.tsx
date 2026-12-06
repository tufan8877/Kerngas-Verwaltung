import {useEffect,useRef,useState,type PointerEvent} from "react";
import {LayoutDashboard,Users,Flame,Wrench,ClipboardList,Receipt,Wallet,FolderOpen,Settings,LogOut,Menu,Plus,Search,Download,FileText,Check,AlertTriangle,X,Edit3,Upload,ChevronRight,RefreshCw,Euro,CalendarDays,HardDrive,ShieldCheck} from "lucide-react";

type Row=Record<string,any>;
type Kind="customers"|"devices"|"orders"|"contracts"|"expenses"|"settings";
type F={key:string;label:string;type?:string;required?:boolean;options?:[string,string][];help?:string};
const cash=(n:any)=>new Intl.NumberFormat("de-AT",{style:"currency",currency:"EUR"}).format((Number(n)||0)/100);
const dateToday=()=>new Date().toLocaleDateString("sv-SE");
const pretty=(s:any)=>s?String(s).replace("T"," ").slice(0,10):"–";
const cssStatus=(s:string)=>({paid:"good",done:"good",active:"good",issued:"warn",open:"warn",draft:"neutral",void:"bad",cancelled:"bad",ended:"bad"}[s]||"neutral");
const statuses:Record<string,string>={paid:"Bezahlt",issued:"Offen",draft:"Entwurf",void:"Storniert",open:"Offen",in_progress:"In Arbeit",done:"Erledigt",cancelled:"Storniert",active:"Aktiv",paused:"Pausiert",ended:"Beendet"};
async function api(path:string,options:RequestInit={}):Promise<any>{
 const res=await fetch("/api"+path,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(data.message||"Serverfehler ("+res.status+")");
 return data;
}
const configs:Record<Kind,{title:string;fields:F[];columns:[string,string][];endpoint:string}>={
 customers:{title:"Kunden",endpoint:"/customers",columns:[["name","Name"],["kind","Typ"],["street","Straße"],["city","Ort"],["phone","Telefon"]],
 fields:[{key:"kind",label:"Kundentyp",type:"select",options:[["private","Privatkunde"],["business","Geschäftskunde"]]},{key:"name",label:"Name / Ansprechpartner",required:true},
 {key:"companyName",label:"Firma"},{key:"street",label:"Straße und Hausnummer",required:true},{key:"postalCode",label:"PLZ",required:true},{key:"city",label:"Ort",required:true},
 {key:"stair",label:"Stiege"},{key:"door",label:"Tür / Top"},{key:"phone",label:"Telefon",type:"tel"},{key:"email",label:"E-Mail",type:"email"},
 {key:"notes",label:"Notizen",type:"textarea"}]},
 devices:{title:"Gasgeräte",endpoint:"/devices",columns:[["manufacturer","Hersteller"],["model","Modell"],["serialNumber","Seriennummer"],["customerId","Kunde"],["nextServiceOn","Nächste Wartung"]],
 fields:[{key:"customerId",label:"Kunde",type:"customer",required:true},{key:"manufacturer",label:"Hersteller",required:true},{key:"model",label:"Modell"},
 {key:"serialNumber",label:"Seriennummer"},{key:"manufactureYear",label:"Baujahr",type:"number"},{key:"powerKw",label:"Leistung (kW)"},
 {key:"location",label:"Aufstellort"},{key:"lastServiceOn",label:"Letzte Wartung",type:"date"},{key:"nextServiceOn",label:"Nächste Wartung",type:"date"},
 {key:"notes",label:"Technische Hinweise",type:"textarea"}]},
 orders:{title:"Serviceaufträge",endpoint:"/orders",columns:[["id","Nr."],["customerId","Kunde"],["type","Leistung"],["scheduledOn","Termin"],["status","Status"]],
 fields:[{key:"customerId",label:"Kunde",type:"customer",required:true},{key:"deviceId",label:"Gerät",type:"device"},{key:"type",label:"Auftragsart",type:"select",options:[["Wartung","Wartung"],["Reparatur","Reparatur"],["Störung","Störung"],["Überprüfung","Überprüfung"],["Sonstiges","Sonstiges"]]},
 {key:"scheduledOn",label:"Termin",type:"date"},{key:"status",label:"Status",type:"select",options:[["open","Offen"],["in_progress","In Arbeit"],["done","Erledigt"],["cancelled","Storniert"]]},
 {key:"technician",label:"Techniker"},{key:"laborMinutes",label:"Arbeitszeit (Minuten)",type:"number"},
 {key:"description",label:"Auftragsbeschreibung",type:"textarea"},{key:"findings",label:"Befund / Messwerte",type:"textarea"},
 {key:"workDone",label:"Durchgeführte Arbeiten",type:"textarea"},{key:"materialNotes",label:"Material / Hinweise",type:"textarea"},
 {key:"customerSignature",label:"Unterschrift Kunde",type:"signature"},{key:"technicianSignature",label:"Unterschrift Techniker",type:"signature"}]},
 contracts:{title:"Wartungsverträge",endpoint:"/contracts",columns:[["customerId","Kunde"],["title","Vertrag"],["nextDueOn","Nächste Fälligkeit"],["feeGrossCents","Preis"],["status","Status"]],
 fields:[{key:"customerId",label:"Kunde",type:"customer",required:true},{key:"deviceId",label:"Gerät",type:"device"},
 {key:"title",label:"Bezeichnung",required:true},{key:"startOn",label:"Vertragsbeginn",type:"date",required:true},
 {key:"nextDueOn",label:"Nächster Termin",type:"date",required:true},{key:"intervalMonths",label:"Intervall (Monate)",type:"number"},
 {key:"feeGrossCents",label:"Vertragspreis brutto (€)",type:"money"},{key:"status",label:"Status",type:"select",options:[["active","Aktiv"],["paused","Pausiert"],["ended","Beendet"]]},
 {key:"notes",label:"Notizen",type:"textarea"}]},
 expenses:{title:"Ausgaben",endpoint:"/expenses",columns:[["issuedOn","Belegdatum"],["supplier","Lieferant"],["category","Kategorie"],["grossCents","Brutto"],["paidOn","Bezahlt am"]],
 fields:[{key:"supplier",label:"Lieferant",required:true},{key:"description",label:"Beschreibung",required:true},
 {key:"category",label:"Kategorie",type:"select",options:[["Material","Material"],["Werkzeug","Werkzeug"],["Fahrzeug","Fahrzeug"],["Büro","Büro"],["Miete","Miete"],["Versicherung","Versicherung"],["Sonstiges","Sonstiges"]]},
 {key:"issuedOn",label:"Belegdatum",type:"date",required:true},{key:"paidOn",label:"Zahlungsdatum (leer = offen)",type:"date"},
 {key:"grossCents",label:"Bruttobetrag (€)",type:"money",required:true},{key:"vatCents",label:"Enthaltene Umsatzsteuer (€)",type:"money"},
 {key:"method",label:"Zahlungsart",type:"select",options:[["bank","Überweisung"],["card","Karte"],["cash","Bar"]]},
 {key:"notes",label:"Notizen",type:"textarea"}]},
 settings:{title:"Firmeneinstellungen",endpoint:"/settings",columns:[],fields:[
 {key:"companyName",label:"Firmenbezeichnung",required:true},{key:"address",label:"Vollständige Geschäftsanschrift",required:true},
 {key:"phone",label:"Telefon"},{key:"email",label:"Geschäftliche E-Mail",type:"email"},{key:"website",label:"Webseite"},
 {key:"iban",label:"IBAN"},{key:"bic",label:"BIC"},{key:"uid",label:"UID (falls vorhanden)"},
 {key:"taxMode",label:"Steuerliche Behandlung",type:"select",options:[["unset","Noch nicht festgelegt"],["regular","Regelbesteuerung: 20 % USt."],["small_business","Kleinunternehmerregelung: ohne USt."]]},
 {key:"invoicePrefix",label:"Rechnungspräfix"},{key:"footer",label:"Rechnungsfußtext",type:"textarea"}]}
};
function Signature({value,onChange}:{value?:string|null;onChange:(v:string|null)=>void}){
 const ref=useRef<HTMLCanvasElement>(null),active=useRef<number|null>(null),last=useRef<[number,number]>([0,0]),emitted=useRef<string|null>(null);
 useEffect(()=>{const c=ref.current!;if(active.current!==null||value===emitted.current)return;const ctx=c.getContext("2d")!;ctx.clearRect(0,0,c.width,c.height);let cancelled=false;if(value){const img=new Image();img.onload=()=>{if(!cancelled&&active.current===null)ctx.drawImage(img,0,0,c.width,c.height);};img.src=value;}return()=>{cancelled=true;};},[value]);
 const point=(e:PointerEvent<HTMLCanvasElement>):[number,number]=>{const c=e.currentTarget,r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];};
 const stroke=(c:HTMLCanvasElement,p:[number,number],q:[number,number])=>{const ctx=c.getContext("2d")!;ctx.strokeStyle="#10253b";ctx.lineWidth=4;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.stroke();};
 const end=(e:PointerEvent<HTMLCanvasElement>)=>{if(active.current!==e.pointerId)return;active.current=null;const png=e.currentTarget.toDataURL("image/png");emitted.current=png;onChange(png);};
 return <div className="signature"><canvas aria-label="Unterschriftenfeld" ref={ref} width={600} height={180} style={{touchAction:"none",userSelect:"none",display:"block",width:"100%",height:"auto",background:"#fff",border:"1px solid #aab4c0"}} onPointerDown={e=>{e.preventDefault();if(active.current!==null)return;active.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);last.current=point(e);stroke(e.currentTarget,last.current,[last.current[0]+.1,last.current[1]]);}} onPointerMove={e=>{if(active.current!==e.pointerId)return;e.preventDefault();const p=point(e);stroke(e.currentTarget,last.current,p);last.current=p;}} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/><button type="button" className="text-button" onClick={()=>{ref.current?.getContext("2d")?.clearRect(0,0,600,180);emitted.current=null;onChange(null);}}>Unterschrift löschen</button><small>{value?"Unterschrift erfasst – Auftrag speichern.":"Mit Finger, Stift oder Maus unterschreiben."}</small></div>;
}
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div className="modal"><header className="modal-top"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Schließen"><X size={20}/></button></header><div className="modal-body">{children}</div></div></div>}
function Badge({value}:{value:string}){return <span className={"status "+cssStatus(value)}>{statuses[value]||value||"–"}</span>}
function App(){
 const [user,setUser]=useState<string|null|undefined>(undefined),[email,setEmail]=useState(""),[password,setPassword]=useState("");
 const [active,setActive]=useState("dashboard"),[mobile,setMobile]=useState(false),[search,setSearch]=useState("");
 const [lists,setLists]=useState<Record<string,Row[]>>({}),[stats,setStats]=useState<Row>({}),[accounting,setAccounting]=useState<Row>({}),[year,setYear]=useState(new Date().getFullYear());
 const [modal,setModal]=useState<Kind|"invoice"|"payment"|"upload"|null>(null),[draft,setDraft]=useState<Row>({}),[editingId,setEditingId]=useState<number|null>(null);
 const [invoiceLines,setInvoiceLines]=useState([{description:"Thermenwartung",quantity:1,unitPrice:179}]),[selectedInvoice,setSelectedInvoice]=useState<Row|null>(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [uploadType,setUploadType]=useState("device"),[uploadRelated,setUploadRelated]=useState(""),[uploadFile,setUploadFile]=useState<File|null>(null);
 useEffect(()=>{api("/auth/user").then(v=>setUser(v.email)).catch(()=>setUser(null));},[]);
 useEffect(()=>{if(user)void refresh();},[user,year]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(""),4500);return()=>clearTimeout(t);}},[notice]);
 const customers=lists.customers||[],devices=lists.devices||[],orders=lists.orders||[],contracts=lists.contracts||[],invoices=lists.invoices||[],expenses=lists.expenses||[],attachments=lists.attachments||[];
 const lookup=(data:Row[],id:any)=>data.find(x=>x.id===Number(id));
 const customerName=(id:any)=>{const c=lookup(customers,id);return c?.companyName||c?.name||("#"+id);};
 const deviceName=(id:any)=>{const d=lookup(devices,id);return d?d.manufacturer+" "+d.model:"–";};
 async function refresh(){setLoading(true);try{
  const keys=["customers","devices","orders","contracts","invoices","expenses","attachments","payments"];
  const results=await Promise.allSettled([...keys.map(k=>api("/"+k)),api("/dashboard"),api("/accounting?year="+year)]);setLists(old=>({...old,...Object.fromEntries(keys.flatMap((k,i)=>{const r=results[i];return r.status==="fulfilled"?[[k,r.value]]:[];}))}));const d=results[keys.length],a=results[keys.length+1];if(d.status==="fulfilled")setStats(d.value);if(a.status==="fulfilled")setAccounting(a.value);const failed=results.flatMap((r,i)=>r.status==="rejected"?[(keys[i]|| (i===keys.length?"Dashboard":"Buchhaltung"))+": "+r.reason.message]:[]);setError(failed.join(" | "));
 }catch(e:any){setError(e.message);}finally{setLoading(false);}}
 async function run(fn:()=>Promise<any>,success="Gespeichert"){setBusy(true);setError("");try{await fn();setNotice(success);setModal(null);await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function login(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const u=await api("/auth/login",{method:"POST",body:JSON.stringify({email,password})});setUser(u.email);setPassword("");}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function logout(){await api("/auth/logout",{method:"POST"}).catch(()=>{});setUser(null);}
 function openNew(kind:Kind){setEditingId(null);const defaults:Row={kind:"private",city:"Wien",status:kind==="orders"?"open":"active",type:"Wartung",
  intervalMonths:12,feeGrossCents:0,category:"Material",method:"bank",issuedOn:dateToday(),startOn:dateToday(),
  nextDueOn:dateToday(),laborMinutes:0,invoicePrefix:"KG",taxMode:"unset"};
  setDraft(Object.fromEntries(configs[kind].fields.map(f=>[f.key,defaults[f.key]??(f.type==="money"?0:"")])));setModal(kind);setError("");}
 function openEdit(kind:Kind,row:Row){setEditingId(row.id||null);setDraft({...row,...Object.fromEntries(configs[kind].fields.filter(f=>f.type==="money").map(f=>[f.key,Number(row[f.key]||0)/100]))});setModal(kind);setError("");}
 async function saveEntity(kind:Kind,e:React.FormEvent){e.preventDefault();const p:Row={};for(const f of configs[kind].fields){
  let v=draft[f.key];if(f.type==="money")v=Math.round(Number(v||0)*100);
  if(["customer","device","number"].includes(f.type||""))v=v===""||v===null?null:Number(v);
  if(f.type==="date")v=v||null;
  if(f.type==="signature")v=v||null;
  p[f.key]=v===undefined?null:v;
 }
 if(kind==="settings"){await run(()=>api("/settings",{method:"PUT",body:JSON.stringify(p)}));return;}
 const path=configs[kind].endpoint+(editingId?"/"+editingId:"");
 await run(()=>api(path,{method:editingId?"PUT":"POST",body:JSON.stringify(p)}));}
 function field(f:F){const v=draft[f.key]??"",change=(val:any)=>setDraft(x=>({...x,[f.key]:val}));let control:React.ReactNode;
  if(f.type==="signature")control=<Signature value={v} onChange={change}/>;
  else if(f.type==="textarea")control=<textarea rows={3} value={v} onChange={e=>change(e.target.value)}/>;
  else if(["select","customer","device"].includes(f.type||"")){
   let opts:[string,string][]=[];
   if(f.type==="select")opts=f.options||[];
   if(f.type==="customer")opts=customers.map(c=>[String(c.id),c.companyName||c.name]);
   if(f.type==="device")opts=devices.filter(d=>!draft.customerId||Number(d.customerId)===Number(draft.customerId)).map(d=>[String(d.id),d.manufacturer+" "+d.model+" (#"+d.id+")"]);
   control=<select value={v} required={f.required} onChange={e=>change(e.target.value)}><option value="">Bitte auswählen</option>{opts.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select>;
  }else control=<input type={f.type==="money"?"number":f.type||"text"} min={f.type==="number"||f.type==="money"?0:undefined} step={f.type==="money"?"0.01":f.type==="number"?"1":undefined} value={v} required={f.required} onChange={e=>change(e.target.value)}/>;
  if(f.type==="signature")return <div key={f.key} className="field wide"><span>{f.label}</span>{control}</div>;
  return <label key={f.key} className={"field "+(f.type==="textarea"||f.type==="signature"?"wide":"")}><span>{f.label}{f.required&&" *"}</span>{control}{f.help&&<small>{f.help}</small>}</label>;
 }
 function display(row:Row,key:string){
  const v=row[key];
  if(key==="customerId")return customerName(v);
  if(key==="deviceId")return deviceName(v);
  if(key==="status"||key==="kind")return key==="status"?<Badge value={v}/>:v==="private"?"Privat":"Firma";
  if(key.endsWith("Cents"))return cash(v);
  if(key==="id")return "#"+v;
  if(["startOn","nextDueOn","paidOn","issuedOn","scheduledOn","nextServiceOn"].includes(key))return pretty(v);
  return v===null||v===undefined||v===""?"–":String(v);
 }
 function table(kind:Kind){
  const cfg=configs[kind],arr=lists[kind]||[],filtered=arr.filter(r=>Object.values(r).some(v=>String(v??"").toLowerCase().includes(search.toLowerCase()))||customerName(r.customerId).toLowerCase().includes(search.toLowerCase()));
  return <><div className="section-head"><div><p className="eyebrow">KERNGAS / VERWALTUNG</p><h1>{cfg.title}</h1><p className="subtle">{arr.length} Einträge verwalten</p></div><button className="btn primary" onClick={()=>openNew(kind)}><Plus size={18}/> Neu anlegen</button></div>
   <div className="panel"><div className="table-actions"><div className="searchbox"><Search size={17}/><input aria-label="Suchen" placeholder="Suchen …" value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn ghost" onClick={()=>void refresh()}><RefreshCw size={16}/> Aktualisieren</button></div>
   <div className="table-scroll"><table><thead><tr>{cfg.columns.map(([,label])=><th key={label}>{label}</th>)}<th>Aktionen</th></tr></thead><tbody>
   {filtered.map(row=><tr key={row.id}>{cfg.columns.map(([key])=><td key={key}>{display(row,key)}</td>)}<td><div className="actions"><button className="mini" onClick={()=>openEdit(kind,row)}><Edit3 size={15}/> Bearbeiten</button>{kind==="orders"&&<button className="mini" onClick={()=>void downloadPdf("/orders/"+row.id+"/pdf","Arbeitsbericht-"+row.id+".pdf")}><Download size={15}/> Bericht</button>}</div></td></tr>)}
   {!filtered.length&&<tr><td className="empty" colSpan={cfg.columns.length+1}>Noch keine passenden Datensätze vorhanden.</td></tr>}</tbody></table></div></div></>;
 }
 async function makeInvoice(e:React.FormEvent){e.preventDefault();
  const customerId=Number(draft.customerId);if(!customerId){setError("Kunde auswählen");return;}
  await run(()=>api("/invoices",{method:"POST",body:JSON.stringify({customerId,orderId:draft.orderId?Number(draft.orderId):null,
   notes:draft.notes||"",items:invoiceLines.map(x=>({description:x.description,quantity:Number(x.quantity),unitPrice:Number(x.unitPrice)}))})}),"Rechnungsentwurf erstellt");}
 function newInvoice(){setInvoiceLines([{description:"Thermenwartung",quantity:1,unitPrice:179}]);setDraft({customerId:"",orderId:"",notes:""});setModal("invoice");setError("");}
 function newPayment(i:Row){setSelectedInvoice(i);setDraft({amountCents:(i.balanceCents||0)/100,paidOn:dateToday(),method:"bank",reference:""});setModal("payment");setError("");}
 async function payInvoice(e:React.FormEvent){e.preventDefault();const i=selectedInvoice!;await run(()=>api("/invoices/"+i.id+"/payments",{method:"POST",body:JSON.stringify({...draft,amountCents:Math.round(Number(draft.amountCents)*100)})}),"Zahlung verbucht");}
 async function downloadPdf(path:string,name:string){setError("");try{const r=await fetch("/api"+path,{credentials:"same-origin"});if(!r.ok||!r.headers.get("content-type")?.includes("application/pdf")){const d=await r.json().catch(()=>({}));throw new Error(d.message||"PDF konnte nicht erstellt werden ("+r.status+")");}const url=URL.createObjectURL(await r.blob());const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e:any){setError(e.message);}}
 function invoiceView(){return <><div className="section-head"><div><p className="eyebrow">KERNGAS / FINANZEN</p><h1>Rechnungen</h1><p className="subtle">Entwürfe, offene Posten und Zahlungen</p></div><button className="btn primary" onClick={newInvoice}><Plus size={18}/> Rechnung erstellen</button></div>
 <div className="panel"><div className="table-scroll"><table><thead><tr><th>Nummer</th><th>Kunde</th><th>Datum</th><th>Netto</th><th>Brutto</th><th>Offen</th><th>Status</th><th>Aktionen</th></tr></thead><tbody>
 {invoices.map(i=><tr key={i.id}><td className="strong">{i.number||"Entwurf #"+i.id}</td><td>{customerName(i.customerId)}</td><td>{pretty(i.issuedOn)}</td>
 <td>{cash(i.netCents)}</td><td>{cash(i.grossCents)}</td><td>{i.status==="draft"||i.status==="void"?"–":cash(i.balanceCents)}</td><td><Badge value={i.status}/></td>
 <td><div className="actions">{i.status==="draft"&&<button className="mini important" onClick={()=>{if(confirm("Rechnung jetzt rechtsverbindlich nummerieren und ausstellen?"))void run(()=>api("/invoices/"+i.id+"/issue",{method:"POST"}),"Rechnung ausgestellt");}}><Check size={15}/> Ausstellen</button>}
 {i.status!=="draft"&&<button className="mini" onClick={()=>void downloadPdf("/invoices/"+i.id+"/pdf","Rechnung-"+(i.number||i.id)+".pdf")}><Download size={15}/> PDF herunterladen</button>}
 {i.status==="issued"&&<button className="mini" onClick={()=>newPayment(i)}><Euro size={15}/> Zahlung</button>}
 {i.status==="issued"&&Number(i.paidCents)===0&&<button className="mini danger" onClick={()=>{if(confirm("Rechnung stornieren? Die Nummer bleibt erhalten."))void run(()=>api("/invoices/"+i.id+"/void",{method:"POST"}),"Rechnung storniert");}}>Storno</button>}
 </div></td></tr>)}{!invoices.length&&<tr><td colSpan={8} className="empty">Noch keine Rechnungen vorhanden.</td></tr>}</tbody></table></div></div>
 <div className="hint"><AlertTriangle size={17}/> Rechtliche Pflichtangaben, Rechnungsabläufe und RKSV-Einsatz vor Produktivbetrieb prüfen.</div></>;}
 const nav=[["dashboard","Übersicht",LayoutDashboard],["customers","Kunden",Users],["devices","Gasgeräte",Flame],["orders","Serviceaufträge",Wrench],["contracts","Wartungsverträge",ClipboardList],["invoices","Rechnungen",Receipt],["accounting","Buchhaltung",Wallet],["expenses","Ausgaben",Euro],["attachments","Dokumente",FolderOpen],["settings","Einstellungen",Settings]] as const;
 function navigate(k:string){setActive(k);setMobile(false);setSearch("");setError("");if(k==="settings")void api("/settings").then((s:Row)=>setDraft(s)).catch((e:any)=>setError(e.message));}
 function accountView(){return <><div className="section-head"><div><p className="eyebrow">KERNGAS / BUCHHALTUNG</p><h1>Einnahmen & Ausgaben</h1><p className="subtle">Zahlungsbezogene Übersicht, keine automatische Steuererklärung</p></div><div className="actions"><input className="year" type="number" min="2000" max="2200" value={year} onChange={e=>setYear(Number(e.target.value))}/><a className="btn primary" href={"/api/accounting.csv?year="+year}><Download size={17}/> CSV exportieren</a></div></div>
 <div className="metric-grid"><Metric label="Einnahmen" value={cash(accounting.incomeCents)}/><Metric label="Bezahlte Ausgaben" value={cash(accounting.expenseCents)}/><Metric label="Zahlungssaldo" value={cash(accounting.cashflowCents)}/><Metric label="USt.-Hilfswert" value={cash(accounting.vatEstimateCents)}/></div>
 <div className="panel"><h3>Buchungsjournal {year}</h3><div className="table-scroll"><table><thead><tr><th>Datum</th><th>Art</th><th>Referenz</th><th>Beschreibung</th><th>Zahlungsart</th><th>Betrag</th></tr></thead><tbody>{(accounting.entries||[]).map((e:Row,i:number)=><tr key={i}><td>{e.date}</td><td>{e.type}</td><td>{e.reference}</td><td>{e.description}</td><td>{e.method}</td><td className={e.amountCents<0?"negative":"positive"}>{cash(e.amountCents)}</td></tr>)}{!accounting.entries?.length&&<tr><td colSpan={6} className="empty">Keine bezahlten Buchungen im Jahr {year}.</td></tr>}</tbody></table></div></div>
 <div className="hint"><ShieldCheck size={18}/> Vorsteuer, UVA, Abschreibungen, RKSV und steuerliche Abgrenzungen müssen gesondert geprüft werden. Der USt.-Wert ist ausdrücklich nur eine Orientierung.</div></>;}
 function documentsView(){return <><div className="section-head"><div><p className="eyebrow">KERNGAS / ARCHIV</p><h1>Belege & Bilder</h1><p className="subtle">Geschützte Dokumente in einem privaten Supabase-Storage-Bucket</p></div><button className="btn primary" onClick={()=>{setUploadType("device");setUploadRelated("");setUploadFile(null);setModal("upload");}}><Upload size={18}/> Datei hochladen</button></div>
 <div className="panel"><div className="table-scroll"><table><thead><tr><th>Datei</th><th>Zuordnung</th><th>Größe</th><th>Datum</th><th>Öffnen</th></tr></thead><tbody>{attachments.map(a=><tr key={a.id}><td>{a.filename}</td><td>{a.relatedType} #{a.relatedId}</td><td>{Math.round(a.size/1024)} KB</td><td>{pretty(a.createdAt)}</td><td><a className="mini" target="_blank" rel="noreferrer" href={"/api/attachments/"+a.id+"/open"}><Download size={15}/> Anzeigen</a></td></tr>)}{!attachments.length&&<tr><td colSpan={5} className="empty">Keine Dokumente hochgeladen.</td></tr>}</tbody></table></div></div></>;}
 function settingsView(){const cfg=configs.settings;return <><div className="section-head"><div><p className="eyebrow">KERNGAS / KONFIGURATION</p><h1>Firmeneinstellungen</h1><p className="subtle">Steuermodus vor dem ersten Rechnungsdruck festlegen</p></div></div><div className="panel settings-panel"><form onSubmit={e=>void saveEntity("settings",e)}><div className="form-grid">{cfg.fields.map(field)}</div><button className="btn primary" disabled={busy} type="submit"><Check size={17}/> Einstellungen speichern</button></form></div><div className="hint"><AlertTriangle size={18}/> Zwischen Kleinunternehmerregelung und regulärer Umsatzbesteuerung nicht nachträglich ohne fachliche Prüfung umschalten. Bereits ausgestellte Rechnungen behalten den jeweils gespeicherten Steuermodus.</div></>;}
 function dashboard(){return <><div className="section-head"><div><p className="eyebrow">KERNGAS / COMMAND CENTER</p><h1>Guten Tag!</h1><p className="subtle">Alle wichtigen Betriebskennzahlen auf einen Blick · {dateToday()}</p></div><button className="btn primary" onClick={()=>openNew("orders")}><Plus size={18}/> Neuer Auftrag</button></div>
 <div className="metric-grid"><Metric label="Kunden" value={String(stats.customers||0)} icon={<Users/>}/><Metric label="Gasgeräte" value={String(stats.devices||0)} icon={<Flame/>}/><Metric label="Offene Forderungen" value={cash(stats.openCents)} icon={<Receipt/>}/><Metric label="Fällige Wartungen (30 Tage)" value={String(stats.dueContracts||0)} icon={<CalendarDays/>}/></div>
 <div className="metric-grid three"><Metric label="Einnahmen diesen Monat" value={cash(stats.incomeCents)} icon={<Euro/>}/><Metric label="Bezahlte Ausgaben" value={cash(stats.expenseCents)} icon={<Wallet/>}/><Metric label="Zahlungssaldo" value={cash(stats.netCashflowCents)} icon={<LayoutDashboard/>}/></div>
 <div className="dual"><div className="panel"><div className="panel-title"><h3>Letzte Serviceaufträge</h3><button className="text-button" onClick={()=>navigate("orders")}>Alle anzeigen <ChevronRight size={15}/></button></div>{(stats.recentOrders||[]).map((o:Row)=><div className="listline" key={o.id}><div><strong>#{o.id} · {customerName(o.customerId)}</strong><small>{o.type} · {pretty(o.scheduledOn)}</small></div><Badge value={o.status}/></div>)}{!stats.recentOrders?.length&&<p className="subtle">Noch keine Einsätze vorhanden.</p>}</div>
 <div className="panel"><div className="panel-title"><h3>Demnächst fällige Wartungen</h3><button className="text-button" onClick={()=>navigate("contracts")}>Wartungsverträge <ChevronRight size={15}/></button></div>{(stats.contractsDue||[]).map((c:Row)=><div className="listline" key={c.id}><div><strong>{customerName(c.customerId)}</strong><small>{c.title}</small></div><span className="due">{pretty(c.nextDueOn)}</span></div>)}{!stats.contractsDue?.length&&<p className="subtle">Aktuell keine Wartungen innerhalb der nächsten 30 Tage.</p>}</div></div></>;}
 if(user===undefined)return <div className="center-screen"><div className="loader"/><p>KERNGAS wird geladen …</p></div>;
 if(!user)return <div className="login-screen"><div className="login-card"><div className="brand-xl"><span className="flame"><Flame fill="currentColor" size={27}/></span><div><strong>KERNGAS</strong><small>GASGERÄTESERVICE</small></div></div><h1>Willkommen zurück</h1><p>Mit deinem Firmenkonto anmelden.</p><form onSubmit={login}><label className="field"><span>E-Mail</span><input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span>Passwort</span><input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<div className="error">{error}</div>}<button disabled={busy} type="submit" className="btn primary full">{busy?"Anmeldung …":"Sicher anmelden"}</button></form><small>KERNGAS · Geschützter Verwaltungsbereich</small></div></div>;
 return <div className="shell">
 {mobile&&<div className="mobile-shade" onClick={()=>setMobile(false)}/>}
 <aside className={"sidebar "+(mobile?"opened":"")}><div className="brand"><span className="flame"><Flame fill="currentColor" size={27}/></span><div><strong>KERNGAS</strong><small>GASGERÄTESERVICE</small></div></div><p className="nav-caption">VERWALTUNG</p><nav>{nav.map(([key,label,Icon])=><button key={key} className={"nav-item "+(active===key?"current":"")} onClick={()=>navigate(key)}><Icon size={20}/>{label}</button>)}</nav><div className="nav-bottom"><span className="online-dot"/> Verwaltung online <button onClick={logout}><LogOut size={17}/> Abmelden</button></div></aside>
 <div className="app-content"><header className="topbar"><button className="icon-btn mobile-toggle" onClick={()=>setMobile(true)}><Menu size={23}/></button><span className="crumb">KERNGAS <ChevronRight size={14}/> {nav.find(([k])=>k===active)?.[1]}</span><div className="topright"><span className="topuser"><ShieldCheck size={16}/> Administrator</span><button className="icon-btn" onClick={()=>void refresh()} title="Aktualisieren"><RefreshCw size={18} className={loading?"spinning":""}/></button></div></header>
 <main className="maincontent">{error&&<div role="alert" className="error page-error"><AlertTriangle size={17}/>{error}<button onClick={()=>setError("")}><X size={15}/></button></div>}{notice&&<div role="status" className="success"><Check size={17}/>{notice}</div>}
 {active==="dashboard"?dashboard():active==="invoices"?invoiceView():active==="accounting"?accountView():active==="attachments"?documentsView():active==="settings"?settingsView():table(active as Kind)}
 <footer className="footer">KERNGAS Service Manager · TypeScript · Render + Supabase <span>Interne Verwaltungssoftware · Vorschauversion</span></footer></main></div>
 {modal&&<Modal title={modal==="invoice"?"Rechnungsentwurf":modal==="payment"?"Zahlung erfassen":modal==="upload"?"Dokument hochladen":(editingId?"Bearbeiten: ":"Neu: ")+configs[modal].title} onClose={()=>{setModal(null);setError("");}}>
 {error&&<div role="alert" className="error">{error}</div>}
 {modal==="invoice"?<form onSubmit={e=>void makeInvoice(e)}><div className="form-grid">{field({key:"customerId",label:"Kunde",type:"customer",required:true})}{field({key:"orderId",label:"Serviceauftrag (optional)",type:"select",options:orders.filter(o=>!draft.customerId||Number(o.customerId)===Number(draft.customerId)).map(o=>[String(o.id),"#"+o.id+" · "+o.type])})}{field({key:"notes",label:"Hinweis auf Rechnung",type:"textarea"})}</div><h3>Rechnungspositionen</h3>{invoiceLines.map((l,i)=><div className="invoice-line" key={i}><input aria-label="Leistung" required value={l.description} placeholder="Leistung" onChange={e=>setInvoiceLines(a=>a.map((v,j)=>j===i?{...v,description:e.target.value}:v))}/><input aria-label="Menge" type="number" min=".01" step=".01" required value={l.quantity} onChange={e=>setInvoiceLines(a=>a.map((v,j)=>j===i?{...v,quantity:Number(e.target.value)}:v))}/><input aria-label="Einzelpreis" type="number" min="0" step=".01" required value={l.unitPrice} onChange={e=>setInvoiceLines(a=>a.map((v,j)=>j===i?{...v,unitPrice:Number(e.target.value)}:v))}/><button className="icon-btn" type="button" title="Position entfernen" disabled={invoiceLines.length===1} onClick={()=>setInvoiceLines(a=>a.filter((_,j)=>j!==i))}><X size={17}/></button></div>)}<button className="text-button" type="button" onClick={()=>setInvoiceLines(a=>[...a,{description:"",quantity:1,unitPrice:0}])}><Plus size={16}/> Weitere Position</button><p className="invoice-sum">Netto: {cash(invoiceLines.reduce((s,l)=>s+Math.round(Math.round(Number(l.quantity)*100)*Math.round(Number(l.unitPrice)*100)/100),0))}</p><p className="subtle">Umsatzsteuer und finale Beträge werden beim Ausstellen gemäß den aktuellen Einstellungen berechnet.</p><button className="btn primary full" disabled={busy} type="submit">Entwurf speichern</button></form>
 :modal==="payment"?<form onSubmit={e=>void payInvoice(e)}><p className="subtle">Rechnung {selectedInvoice?.number} · Offen: {cash(selectedInvoice?.balanceCents)}</p><div className="form-grid"><label className="field"><span>Erhaltener Betrag (€)</span><input type="number" min=".01" max={Number(selectedInvoice?.balanceCents||0)/100} step=".01" required value={draft.amountCents} onChange={e=>setDraft(x=>({...x,amountCents:e.target.value}))}/></label>{field({key:"paidOn",label:"Zahlungstag",type:"date",required:true})}{field({key:"method",label:"Zahlungsart",type:"select",options:[["bank","Überweisung"],["card","Karte"],["cash","Bar"]]})}{field({key:"reference",label:"Zahlungsreferenz"})}</div><div className="hint">Barzahlungen können unter die österreichische Registrierkassenpflicht fallen. Dieses Panel ist keine RKSV-Kasse.</div><button className="btn primary full" type="submit" disabled={busy}>Zahlung verbuchen</button></form>
 :modal==="upload"?<form onSubmit={e=>{e.preventDefault();void run(async()=>{if(!uploadFile)throw new Error("Datei auswählen");const form=new FormData();form.append("file",uploadFile);form.append("relatedType",uploadType);form.append("relatedId",uploadRelated);const r=await fetch("/api/attachments",{method:"POST",body:form});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.message||"Upload fehlgeschlagen");}},"Dokument hochgeladen");}}><div className="form-grid"><label className="field"><span>Zuordnen zu</span><select value={uploadType} onChange={e=>{setUploadType(e.target.value);setUploadRelated("");}}>{[["customer","Kunde"],["device","Gerät"],["order","Auftrag"],["invoice","Rechnung"],["expense","Ausgabe"]].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="field"><span>Datensatz</span><select required value={uploadRelated} onChange={e=>setUploadRelated(e.target.value)}><option value="">Bitte wählen</option>{(lists[({customer:"customers",device:"devices",order:"orders",invoice:"invoices",expense:"expenses"} as Record<string,string>)[uploadType]]||[]).map(a=><option key={a.id} value={a.id}>#{a.id} · {a.name||a.manufacturer||a.number||a.supplier||a.type||"Eintrag"}</option>)}</select></label><label className="field wide"><span>Bild / Typenschild / Beleg (max. 8 MB)</span><input type="file" required accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={e=>setUploadFile(e.target.files?.[0]||null)}/></label></div><p className="subtle">Erfordert SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY und einen privaten Storage-Bucket namens kerngas-private.</p><button className="btn primary full" disabled={busy}>Hochladen</button></form>
 :<form onSubmit={e=>void saveEntity(modal,e)}><div className="form-grid">{configs[modal].fields.map(field)}</div><button className="btn primary full" type="submit" disabled={busy}>{busy?"Speichern …":"Speichern"}</button></form>}
 </Modal>}
 </div>;
}
function Metric({label,value,icon}:{label:string;value:string;icon?:React.ReactNode}){return <div className="metric"><div className="metric-title">{label}{icon&&<span>{icon}</span>}</div><strong>{value}</strong></div>}
export default App;
