import {AdminDevicePass} from "./components/DevicePass";
import {resolveServiceMaintenance} from "../../shared/service-maintenance-overview";
import {ServiceMaintenanceOverview} from "./components/ServiceMaintenanceOverview";
import {MailComposer,MailHistory,MailSetup,type MailContext} from "./components/MailComposer";
import {BackupPanel} from "./components/BackupPanel";
import {customerNumber,findCustomerByNumber,customerAddress} from "../../shared/customer-number";
import {nextStickerMaintenance,stickerInterval,type StickerInterval} from "../../shared/maintenance-sticker";
import {validServiceDate,isSigned,mayDeleteDraft} from "../../shared/document-guards";
import {logoDataUrl} from "../../shared/kerngas-logo";
import React,{Fragment as ReactFragment,useEffect,useMemo,useRef,useState,type PointerEvent} from "react";
import {buildCustomerRecords,searchCustomerRecords,type CustomerRecord} from "./lib/customer-search";
import {invoiceDeviceLabel,defaultInvoiceLine,resolveInvoiceLine,type InvoiceLine} from "./lib/invoice-description";
import {LayoutDashboard,Users,Flame,Wrench,ClipboardList,Receipt,Wallet,FolderOpen,Settings,LogOut,Menu,Plus,Search,Download,FileText,Check,AlertTriangle,X,Edit3,Upload,ChevronRight,RefreshCw,Euro,CalendarDays,HardDrive,ShieldCheck,Mail,QrCode} from "lucide-react";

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
 customers:{title:"Kunden",endpoint:"/customers",columns:[["customerNumber","Kundennummer"],["name","Name"],["kind","Typ"],["street","Straße"],["city","Ort"],["phone","Telefon"]],
 fields:[{key:"kind",label:"Kundentyp",type:"select",options:[["private","Privatkunde"],["business","Geschäftskunde"]]},{key:"name",label:"Name / Ansprechpartner",required:true},
 {key:"companyName",label:"Firma"},{key:"street",label:"Straße und Hausnummer",required:true},{key:"postalCode",label:"PLZ",required:true},{key:"city",label:"Ort",required:true},
 {key:"stair",label:"Stiege"},{key:"door",label:"Tür / Top"},{key:"phone",label:"Telefon",type:"tel"},{key:"email",label:"E-Mail",type:"email"},
 {key:"notes",label:"Notizen",type:"textarea"}]},
 devices:{title:"Gasgeräte",endpoint:"/devices",columns:[["manufacturer","Hersteller"],["model","Modell"],["serialNumber","Seriennummer"],["customerId","Kunde"],["nextServiceOn","Nächste Wartung"]],
 fields:[{key:"customerId",label:"Kunde",type:"customer",required:true},{key:"manufacturer",label:"Hersteller",required:true},{key:"model",label:"Modell"},
 {key:"serialNumber",label:"Seriennummer"},{key:"manufactureYear",label:"Baujahr",type:"number"},{key:"powerKw",label:"Leistung (kW)"},
 {key:"location",label:"Aufstellort"},{key:"lastServiceOn",label:"Letzte Wartung",type:"date"},{key:"nextServiceOn",label:"Nächste Wartung",type:"date"},
 {key:"notes",label:"Technische Hinweise",type:"textarea"}]},
 orders:{title:"Serviceaufträge",endpoint:"/orders",columns:[["id","Auftragsnummer"],["customerId","Kunde"],["customerAddress","Adresse"],["type","Leistung"],["scheduledOn","Termin"],["status","Status"]],
 fields:[{key:"customerId",label:"Kunde",type:"customer",required:true},{key:"deviceId",label:"Gerät",type:"device"},{key:"type",label:"Auftragsart",type:"select",options:[["Wartung","Wartung"],["Reparatur","Reparatur"],["Störung","Störung"],["Überprüfung","Überprüfung"],["Sonstiges","Sonstiges"]]},
 {key:"scheduledOn",label:"Termin",type:"date"},{key:"arrivalFrom",label:"Ankunft von",type:"time"},{key:"arrivalTo",label:"Ankunft bis",type:"time"},{key:"status",label:"Status",type:"select",options:[["open","Offen"],["in_progress","In Arbeit"],["done","Erledigt"],["cancelled","Storniert"]]},
 {key:"technician",label:"Techniker"},{key:"laborMinutes",label:"Arbeitszeit (Minuten)",type:"number"},
 {key:"description",label:"Auftragsbeschreibung",type:"textarea"},{key:"findings",label:"Befund / Messwerte",type:"textarea"},
 {key:"workDone",label:"Durchgeführte Arbeiten",type:"textarea"},{key:"materialNotes",label:"Material / Bemerkungen",type:"textarea"},
 {key:"customerSignature",label:"Unterschrift Kunde",type:"signature"},{key:"technicianSignature",label:"Unterschrift Techniker",type:"signature"}]},
 contracts:{title:"Wartungsplanung",endpoint:"/contracts",columns:[["customerId","Kunde"],["title","Bezeichnung"],["nextDueOn","Nächste Überprüfung"],["feeGrossCents","Preis"],["status","Status"]],
 fields:[{key:"customerId",label:"Kunde",type:"customer",required:true},{key:"deviceId",label:"Gerät",type:"device"},
 {key:"title",label:"Bezeichnung",required:true},{key:"startOn",label:"Planungsbeginn",type:"date",required:true},
 {key:"nextDueOn",label:"Nächste Überprüfung",type:"date",required:true},{key:"intervalMonths",label:"Intervall (Monate)",type:"number"},
 {key:"feeGrossCents",label:"Preis brutto (€)",type:"money"},{key:"status",label:"Status",type:"select",options:[["active","Aktiv"],["paused","Pausiert"],["ended","Beendet"]]},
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
 {key:"invoicePrefix",label:"Rechnungspräfix",help:"Optional, Standard: KG"},{key:"footer",label:"Rechnungsfußtext",type:"textarea"}]}
};
type InspectionItem=readonly [string,string,boolean|"co"|"visual"|"work"|"test"];
type InspectionGroup={title:string;items:readonly InspectionItem[]};
const legacyInspectionGroups:readonly InspectionGroup[]=[
 {title:"Sicherheits- und Dichtheitskontrolle:",items:[
  ["sv","Sicherheitsventil (SV)",false],["flue","Abgasrohr",false],["ag","Ausdehnungsgefäß (AG)",false],
  ["gas","Gasanschluss",true],["heating","Heizungsseitige Anschlüsse",true],["water","Wasserseitige Anschlüsse",true]
 ]},
 {title:"Funktionsüberprüfung:",items:[
  ["ignition","Zündeinrichtung",false],["flame","Flammenüberwachung",false],["pump","Heizungsumwälzpumpe",false],
  ["burner","Brennerfunktion",false],["temperature","Temperaturregelung",false],["thermostat","Raumthermostat",false],
  ["pressure","Heizungsanlagendruck",false],["hotwater","Warmwasserbereitung",false],["operation","Heizbetrieb",false]
 ]}
] as const;
const previousInspectionGroups:readonly InspectionGroup[]=[
 {title:legacyInspectionGroups[0].title,items:[...legacyInspectionGroups[0].items,["flueMonitor","Abgaswächter (Funktionsprüfung)",false],["coAlarm","Kohlenmonoxidmelder (CO-Melder)","co"]]},
 {title:legacyInspectionGroups[1].title,items:[...legacyInspectionGroups[1].items,["ntc","NTC-Fühler",false],["wiring","Elektrische Leitungen / Kabelbaum (Sichtprüfung)","visual"]]}
];
const pressureInspectionGroups:readonly InspectionGroup[]=[
 {title:previousInspectionGroups[0].title,items:previousInspectionGroups[0].items.flatMap(item=>item[0]==="gas"?[item,["gasValve","Gasarmatur (Dichtheitskontrolle)",true] as const]:[item])},
 previousInspectionGroups[1]
];
const inspectionGroups:readonly InspectionGroup[]=[
 {title:pressureInspectionGroups[0].title,items:[...pressureInspectionGroups[0].items,
  ["draftDiverter","Strömungssicherung",false],["flueDamper","Abgasklappen und Sperrschaltungen",false],
  ["gasParts","Gasführende Geräteteile",true],["gasShutoff","Geräteabsperreinrichtung",true],
  ["flueSystem","Abgasführung bis zur Kamineinmündung (Sichtkontrolle)","visual"]
 ]},
 {title:pressureInspectionGroups[1].title,items:[...pressureInspectionGroups[1].items,
  ["flowThermostat","Vorlaufthermostat",false],["exchanger","Wärmetauscher (Sichtprüfung)","visual"],["condensate","Kondensatablauf und -behälter",false]
 ]},
 {title:"Probebetrieb vor der Wartung:",items:[["preHot","Warmwasser-Probebetrieb","test"],["preHeat","Heizungs-Probebetrieb","test"]]},
 {title:"Wartungsarbeiten:",items:[
  ["cleanFlue","Abgasführung bis zur Kamineinmündung gereinigt","work"],["cleanBurner","Zünd- und Hauptbrenner gereinigt","work"],
  ["cleanExchanger","Wärmetauscher und Lamellen gereinigt","work"],["cleanCondensate","Kondensatablauf und -behälter gereinigt","work"],
  ["waterRefill","Heizungsanlage nachgefüllt","work"],["gasAdjustment","Gasmenge bei Bedarf nachjustiert","work"],
  ["wearParts","Verschleißteile ausgetauscht (Details unter Material / Hinweise)","work"],["cleanCover","Gerät und Verkleidung gereinigt","work"]
 ]},
 {title:"Abschlusskontrolle:",items:[
  ["flueMeasurement","Abgaskontrollmessung","work"],["finalFunction","Abschließende Funktionsüberprüfung","test"],
  ["settingsAdjusted","Einstellungen bei Bedarf angepasst","work"],["postHot","Warmwasser-Probebetrieb nach Wartung","test"],
  ["postHeat","Heizungs-Probebetrieb nach Wartung","test"],["operatorInformed","Anlagenbetreiber über Arbeiten / Mängel informiert","work"]
 ]}
];
const extraMeasurementFields=[
 ["lastFlue","Letzte Abgasmessung",""],["gasMeter","Gaszählerstand","m³"],["gasRate","Gemessene Gasmenge","l/min"],["systemPressure","Heizungsanlagendruck","bar"]
] as const;
const maintenanceDateFields=[["lastMaintenance","Letzte Wartung",""],["nextMaintenance","Nächste Wartung",""]] as const;
const hasMaintenanceDates=(r:Inspection)=>maintenanceDateFields.some(([key])=>!!r.extraMeasurements?.[key]);
type PressureStatus="nicht erfasst"|"gemessen"|"nicht gemessen";
type Inspection={device:string;results:Record<string,string>;notes:string;assessment:string;legacy?:boolean;previous?:boolean;pressureOnly?:boolean;extraMeasurements?:Record<string,string>;defects?:string;pressureStatus?:PressureStatus;restPressure?:string;flowPressure?:string};
const groupsFor=(report:Inspection)=>report.legacy?legacyInspectionGroups:report.previous?previousInspectionGroups:report.pressureOnly?pressureInspectionGroups:inspectionGroups;
const itemsFor=(report:Inspection)=>groupsFor(report).flatMap(g=>[...g.items]);
const inspectionItems=inspectionGroups.flatMap(g=>[...g.items]);
export const blankInspection=(legacy=false,previous=false,pressureOnly=false):Inspection=>({device:"",results:{},notes:"",assessment:"",legacy,previous,pressureOnly,extraMeasurements:{},defects:"",pressureStatus:"nicht erfasst",restPressure:"",flowPressure:""});
const hasExtendedSection=(r:Inspection)=>!r.legacy&&!r.previous&&!r.pressureOnly;
const hasPressureSection=(r:Inspection)=>!r.legacy&&!r.previous;
const pressureStatusFor=(r:Inspection)=>r.pressureStatus||"nicht erfasst";
const pressureValue=(v:string|undefined)=>String(v||"").trim().replace(".",",");
const validPressure=(v:string|undefined)=>/^[+-]?\d+(?:[,.]\d+)?$/.test(String(v||"").trim())&&Number.isFinite(Number(String(v).trim().replace(",",".")));
const incompletePressure=(r:Inspection)=>hasPressureSection(r)&&pressureStatusFor(r)==="gemessen"&&(!validPressure(r.restPressure)||!validPressure(r.flowPressure));
const resultOptions=(kind:InspectionItem[2])=>kind==="work"?["nicht erfasst","durchgeführt","nicht durchgeführt","nicht erforderlich","nicht zutreffend"]:kind==="test"?["nicht erfasst","in Ordnung","auffällig","nicht durchgeführt","nicht zutreffend"]:kind==="co"?["nicht erfasst","vorhanden","nicht vorhanden – dem Kunden empfohlen","nicht vorhanden – Empfehlung ausstehend"]:["nicht erfasst",...(kind==="visual"?["optisch in Ordnung","optisch auffällig"]:kind?["dicht","undicht"]:["in Ordnung","defekt"]), "nicht geprüft","nicht zutreffend"];
const resultFor=(report:Inspection,key:string)=>report.results[key]||"nicht erfasst";
function inspectionAssessment(report:Inspection){
 const faults=itemsFor(report).filter(([key])=>["defekt","undicht","optisch auffällig","auffällig"].includes(resultFor(report,key))).map(([,label])=>label);
 const unchecked=itemsFor(report).filter(([key])=>["nicht geprüft","nicht erfasst","nicht durchgeführt"].includes(resultFor(report,key))).length;
 const good=itemsFor(report).filter(([key])=>["in Ordnung","dicht","optisch in Ordnung"].includes(resultFor(report,key))).length;
 const main=faults.length?"Bei der Überprüfung wurden Beanstandungen festgestellt: "+faults.join(", ")+".":good?"Bei den als geprüft dokumentierten Punkten wurden keine Beanstandungen festgestellt.":"Es liegen keine als geprüft dokumentierten Prüfergebnisse vor.";
 const co=resultFor(report,"coAlarm");
 const coNote=report.legacy?"":co==="vorhanden"?" CO-Melder vorhanden; eine Funktionsprüfung des Melders ist damit nicht dokumentiert.":co==="nicht vorhanden – dem Kunden empfohlen"?" Kein CO-Melder vorhanden. Die Anschaffung wurde dem Kunden empfohlen.":co==="nicht vorhanden – Empfehlung ausstehend"?" Kein CO-Melder vorhanden. Die Empfehlung an den Kunden steht noch aus.":"";
 const pressureNote=hasPressureSection(report)?pressureStatusFor(report)==="gemessen"?" Die Druckmesswerte werden ohne automatische Bewertung dokumentiert.":pressureStatusFor(report)==="nicht gemessen"?" Gasarmaturdruck wurde nicht gemessen.":" Gasarmaturdruck ist nicht erfasst.":"";
 return (hasExtendedSection(report)&&report.defects?.trim()&&!faults.length?"Zusätzliche Angaben zu Mängeln sind im Abschnitt Mängel / Beanstandungen dokumentiert.":main)+(unchecked?" "+(unchecked===1?"Ein Prüfpunkt wurde nicht geprüft oder ist noch nicht erfasst.":unchecked+" Prüfpunkte wurden nicht geprüft oder sind noch nicht erfasst.")+" Eine vollständige Beurteilung ist daher nicht möglich.":"")+coNote+pressureNote;
}
function hasInspection(report:Inspection){return !!(report.device.trim()||report.notes.trim()||report.assessment.trim()||itemsFor(report).some(([key])=>resultFor(report,key)!=="nicht erfasst")||(hasPressureSection(report)&&pressureStatusFor(report)!=="nicht erfasst")||(hasExtendedSection(report)&&(report.defects?.trim()||Object.values(report.extraMeasurements||{}).some(v=>v.trim()))));}
export function formatInspection(report:Inspection){
 if(!hasInspection(report))return "";
 return ["Technische Überprüfung – Gerät: "+(report.device.trim()||"nicht angegeben"),
 ...groupsFor(report).map(g=>g.title+"\n"+g.items.map(([key,label])=>"- "+label+" – "+resultFor(report,key)).join("\n")),
 ...(hasPressureSection(report)?["Messwerte – Gasarmaturdruck:\n- Messstatus – "+pressureStatusFor(report)+(pressureStatusFor(report)==="gemessen"?"\n- Ruhedruck – "+pressureValue(report.restPressure)+" mbar\n- Fließdruck – "+pressureValue(report.flowPressure)+" mbar":"")]:[]),
 ...(hasExtendedSection(report)?["Weitere Messwerte / Anlagendaten:\n"+extraMeasurementFields.map(([key,label,unit])=>{const val=String(report.extraMeasurements?.[key]||"").trim();return "- "+label+" – "+(val?(unit?pressureValue(val)+" "+unit:val):"nicht erfasst");}).join("\n")+(hasMaintenanceDates(report)?"\n"+maintenanceDateFields.map(([key,label])=>"- "+label+" – "+(report.extraMeasurements?.[key]||"nicht erfasst")).join("\n"):"")]:[]),
 ...(hasExtendedSection(report)&&report.defects?.trim()?["Mängel / Beanstandungen:\n"+report.defects.trim()]:[]),
 ...(report.notes.trim()?["Weitere Arbeiten / Hinweise:\n"+report.notes.trim()]:[]),
 "Abschließende Beurteilung:\n"+inspectionAssessment(report),
 ...(report.assessment.trim()?["Ergänzende Beurteilung / Maßnahmen:\n"+report.assessment.trim()]:[])].join("\n\n");
}
function parseInspectionVersion(text:string,legacy:boolean,previous=false,pressureOnly=false):Inspection|null{
 const prefix="Technische Überprüfung – Gerät: ";
 if(!text.startsWith(prefix))return null;
 const lines=text.split("\n"),report=blankInspection(legacy,previous,pressureOnly);
 report.device=lines[0].slice(prefix.length);
 for(const [key,label,tight] of itemsFor(report)){
  const start="- "+label+" – ",line=lines.find(l=>l.startsWith(start));
  if(!line)return null;
  const value=line.slice(start.length);
  if(!resultOptions(tight).includes(value))return null;
  report.results[key]=value;
 }
 if(hasPressureSection(report)){
  const heading=lines.indexOf("Messwerte – Gasarmaturdruck:");
  if(heading<0)return null;
  const status=lines[heading+1]?.replace(/^- Messstatus – /,"");
  if(status!=="nicht erfasst"&&status!=="gemessen"&&status!=="nicht gemessen")return null;
  report.pressureStatus=status;
  if(status==="gemessen"){
   const rest=lines[heading+2]?.match(/^- Ruhedruck – (.+) mbar$/),flow=lines[heading+3]?.match(/^- Fließdruck – (.+) mbar$/);
   if(!rest||!flow||!validPressure(rest[1])||!validPressure(flow[1]))return null;
   report.restPressure=rest[1];report.flowPressure=flow[1];
  }
 }
 if(hasExtendedSection(report)){
  const heading=lines.indexOf("Weitere Messwerte / Anlagendaten:");
  if(heading<0)return null;
  for(const [i,[key,label,unit]] of Array.from(extraMeasurementFields.entries())){
   const prefix="- "+label+" – ",line=lines[heading+1+i];
   if(!line?.startsWith(prefix))return null;
   const val=line.slice(prefix.length);
   if(val==="nicht erfasst")continue;
   if(unit&&!val.endsWith(" "+unit))return null;
   report.extraMeasurements![key]=unit?val.slice(0,-unit.length-1):val;
  }
  const dateStart=heading+1+extraMeasurementFields.length;
  if(lines[dateStart]?.startsWith("- Letzte Wartung – ")){
   for(const [i,[key,label]] of Array.from(maintenanceDateFields.entries())){
    const prefix="- "+label+" – ",line=lines[dateStart+i];
    if(!line?.startsWith(prefix))return null;
    const value=line.slice(prefix.length);
    if(value!=="nicht erfasst"){if(!validServiceDate(value))return null;report.extraMeasurements![key]=value;}
   }
  }
  const d=text.indexOf("\n\nMängel / Beanstandungen:\n");
  if(d!==-1){
   const start=d+"\n\nMängel / Beanstandungen:\n".length;
   const next=[text.indexOf("\n\nWeitere Arbeiten / Hinweise:\n",start),text.indexOf("\n\nAbschließende Beurteilung:\n",start)].filter(i=>i>=start).sort((a,b)=>a-b)[0];
   if(next===undefined)return null;report.defects=text.slice(start,next);
  }
 }
 const n=text.indexOf("\n\nWeitere Arbeiten / Hinweise:\n"),a=text.indexOf("\n\nAbschließende Beurteilung:\n");
 const extra=text.indexOf("\n\nErgänzende Beurteilung / Maßnahmen:\n",a);
 if(n!==-1&&a>n)report.notes=text.slice(n+"\n\nWeitere Arbeiten / Hinweise:\n".length,a);
 if(extra!==-1)report.assessment=text.slice(extra+"\n\nErgänzende Beurteilung / Maßnahmen:\n".length);
 return formatInspection(report)===text?report:null;
}
export function parseInspection(text:string):Inspection|null{return parseInspectionVersion(text,false)||parseInspectionVersion(text,false,false,true)||parseInspectionVersion(text,false,true)||parseInspectionVersion(text,true);}
export function InspectionEditor({report,onChange,interval=12}:{report:Inspection;onChange:(r:Inspection)=>void;interval?:StickerInterval}){
 const count=itemsFor(report).filter(([key])=>resultFor(report,key)!=="nicht erfasst").length;
 return <div className="field wide" style={{gap:14}}>
  <div><h3 style={{margin:"0 0 5px"}}>Durchgeführte Arbeiten – Prüfliste</h3><small>{count} von {itemsFor(report).length} Prüfpunkten erfasst. Nur tatsächlich durchgeführte Kontrollen dokumentieren.</small>{(report.legacy||report.previous||report.pressureOnly)&&<div><button type="button" className="text-button" onClick={()=>onChange({...report,legacy:false,previous:false,pressureOnly:false})}>Prüfliste um neue Prüfpunkte erweitern</button></div>}</div>
  <label className="field"><span>Gerätebezeichnung</span><input maxLength={180} placeholder="Hersteller / Modell eingeben" value={report.device} onChange={e=>onChange({...report,device:e.target.value})}/></label>
  {groupsFor(report).map(group=><div key={group.title} style={{border:"1px solid #dfe6ed",borderRadius:12,padding:14,display:"grid",gap:12}}>
   <h4 style={{margin:0}}>{group.title.slice(0,-1)}</h4>
   {group.items.map(([key,label,tight])=><label key={key} className="field inspection-row">
    <div><span style={{fontSize:13}}>{label}</span>{key==="coAlarm"&&<div><small>„Empfohlen“ nur wählen, wenn die Empfehlung tatsächlich ausgesprochen wurde.</small></div>}</div><select style={{color:["defekt","undicht","optisch auffällig","auffällig"].includes(resultFor(report,key))?"#b5202b":undefined}} value={resultFor(report,key)} onChange={e=>onChange({...report,results:{...report.results,[key]:e.target.value}})}>
     {resultOptions(tight).map(v=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}
    </select></label>)}
  </div>)}
  {hasPressureSection(report)&&<div style={{border:"1px solid #dfe6ed",borderRadius:12,padding:14,display:"grid",gap:12}}>
   <h4 style={{margin:0}}>Messwerte – Gasarmaturdruck</h4>
   <label className="field"><span>Messstatus</span><select value={pressureStatusFor(report)} onChange={e=>{const status=e.target.value as PressureStatus;onChange({...report,pressureStatus:status,...(status!=="gemessen"?{restPressure:"",flowPressure:""}:{})});}}><option value="nicht erfasst">Nicht erfasst</option><option value="gemessen">Gemessen</option><option value="nicht gemessen">Nicht gemessen</option></select></label>
   {pressureStatusFor(report)==="gemessen"&&<div className="measurement-grid">
    <label className="field"><span>Ruhedruck (mbar) *</span><input inputMode="decimal" maxLength={20} required value={report.restPressure||""} placeholder="Messwert" onChange={e=>onChange({...report,restPressure:e.target.value})}/></label>
    <label className="field"><span>Fließdruck (mbar) *</span><input inputMode="decimal" maxLength={20} required value={report.flowPressure||""} placeholder="Messwert" onChange={e=>onChange({...report,flowPressure:e.target.value})}/></label>
   </div>}
  </div>}
  {hasExtendedSection(report)&&<>
   <div style={{border:"1px solid #dfe6ed",borderRadius:12,padding:14,display:"grid",gap:12}}>
    <h4 style={{margin:0}}>Weitere Messwerte / Anlagendaten</h4>
    <div className="measurement-grid">{extraMeasurementFields.map(([key,label,unit])=><label key={key} className="field"><span>{label}{unit?" ("+unit+")":""}</span><input type={key==="lastFlue"?"date":"text"} inputMode={unit?"decimal":undefined} maxLength={24} value={report.extraMeasurements?.[key]||""} onChange={e=>onChange({...report,extraMeasurements:{...report.extraMeasurements,[key]:e.target.value}})}/></label>)}</div>
    <div className="measurement-grid">
     <label className="field"><span>Letzte Wartung</span><input type="date" max={dateToday()} value={report.extraMeasurements?.lastMaintenance||""} onChange={e=>{
      const last=e.target.value,old=report.extraMeasurements?.lastMaintenance||"",priorNext=report.extraMeasurements?.nextMaintenance||"";
      const auto=!priorNext||priorNext===nextStickerMaintenance(old,interval);
      onChange({...report,extraMeasurements:{...report.extraMeasurements,lastMaintenance:last,...(auto?{nextMaintenance:nextStickerMaintenance(last,interval)||""}:{})}});
     }}/></label>
     <label className="field"><span>Nächste Wartung</span><input type="date" min={report.extraMeasurements?.lastMaintenance||undefined} value={report.extraMeasurements?.nextMaintenance||""} onChange={e=>onChange({...report,extraMeasurements:{...report.extraMeasurements,nextMaintenance:e.target.value}})}/></label>
    </div>
    <small>Nächste Wartung wird mit {interval} Monaten vorgeschlagen und kann manuell angepasst werden.</small>
    <small>Nur tatsächliche Messwerte eintragen; freie Felder werden als nicht erfasst dokumentiert.</small>
   </div>
   <label className="field"><span>Mängel / Beanstandungen (optional)</span><textarea rows={3} maxLength={1500} value={report.defects||""} onChange={e=>onChange({...report,defects:e.target.value})}/></label>
  </>}
  <label className="field"><span>Weitere Arbeiten / Hinweise</span><textarea rows={3} maxLength={1500} value={report.notes} onChange={e=>onChange({...report,notes:e.target.value})}/></label>
  <div className="field"><span>Abschließende Beurteilung (automatisch)</span><div aria-live="polite" style={{background:"#f3f6f9",borderRadius:10,padding:12,fontSize:14,lineHeight:1.55}}>{inspectionAssessment(report)}</div></div>
  <label className="field"><span>Ergänzende Beurteilung / Maßnahmen (optional)</span><textarea rows={3} maxLength={1500} value={report.assessment} onChange={e=>onChange({...report,assessment:e.target.value})}/></label>
 </div>;
}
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
 const [accountMonth,setAccountMonth]=useState(0),[reportBusy,setReportBusy]=useState(false),[reservePercent,setReservePercent]=useState("");
 const accountRequest=useRef(0);
 const [reportInterval,setReportInterval]=useState<{id:number;interval:StickerInterval}|null>(null);
 const [modal,setModal]=useState<Kind|"invoice"|"payment"|"upload"|null>(null),[draft,setDraft]=useState<Row>({}),[editingId,setEditingId]=useState<number|null>(null);
 const [invoiceLines,setInvoiceLines]=useState<InvoiceLine[]>(()=>[defaultInvoiceLine()]),[selectedInvoice,setSelectedInvoice]=useState<Row|null>(null);
 const [customerId,setCustomerId]=useState<number|null>(null);
 const [detail,setDetail]=useState<Row|null>(null),[detailItems,setDetailItems]=useState<Row[]>([]),[issueMethod,setIssueMethod]=useState("open"),[issueServiceDate,setIssueServiceDate]=useState("");
 const [mailContext,setMailContext]=useState<MailContext|null>(null),[mailVersion,setMailVersion]=useState(0);
 const [testDelete,setTestDelete]=useState<Row|null>(null),[testConfirmation,setTestConfirmation]=useState("");
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [uploadType,setUploadType]=useState("device"),[uploadRelated,setUploadRelated]=useState(""),[uploadFile,setUploadFile]=useState<File|null>(null);
 useEffect(()=>{api("/auth/user").then(v=>setUser(v.email)).catch(()=>setUser(null));},[]);
 useEffect(()=>{if(user)void refresh();},[user,year,accountMonth]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(""),4500);return()=>clearTimeout(t);}},[notice]);
 const customers=lists.customers||[],devices=lists.devices||[],orders=lists.orders||[],contracts=lists.contracts||[],invoices=lists.invoices||[],expenses=lists.expenses||[],attachments=lists.attachments||[];
 const customerRecords=useMemo(()=>buildCustomerRecords(lists),[lists]);
 const matchingCustomers=useMemo(()=>searchCustomerRecords(customerRecords,search),[customerRecords,search]);
 const selectedCustomer=customerRecords.find(r=>r.customer.id===customerId);
 const orderNumber=(o:Row)=>o.number||invoices.filter(i=>i.orderId===o.id&&i.status!=="draft"&&i.number).sort((a,b)=>a.id-b.id)[0]?.number||"A-"+o.id;
 const lookup=(data:Row[],id:any)=>data.find(x=>x.id===Number(id));
 const invoiceOrderQuery=String(draft.orderNumber||"").trim().toUpperCase();
 const invoiceNumberCustomer=modal==="invoice"?findCustomerByNumber(customers,invoiceOrderQuery):undefined;
 const invoiceOrderCandidates=modal==="invoice"&&invoiceOrderQuery?(invoiceNumberCustomer
  ?orders.filter(o=>Number(o.customerId)===Number(invoiceNumberCustomer.id)&&o.status!=="cancelled").sort((a,b)=>b.id-a.id)
  :orders.filter(o=>String(orderNumber(o)).toUpperCase().includes(invoiceOrderQuery))):[];
 const invoiceExactOrders=invoiceOrderCandidates.filter(o=>String(orderNumber(o)).toUpperCase()===invoiceOrderQuery);
 const invoiceOrder=invoiceNumberCustomer?(invoiceOrderCandidates.find(o=>o.id===Number(draft.invoiceOrderId))||(invoiceOrderCandidates.length===1?invoiceOrderCandidates[0]:undefined)):(invoiceExactOrders.length===1?invoiceExactOrders[0]:undefined);
 const invoiceCustomer=invoiceOrder?lookup(customers,invoiceOrder.customerId):invoiceNumberCustomer;
 const invoiceDevice=invoiceDeviceLabel(invoiceOrder,devices,invoiceOrder?parseInspection(String(invoiceOrder.workDone||""))?.device:undefined);
 const resolvedInvoiceLines=invoiceLines.map(line=>resolveInvoiceLine(line,invoiceDevice));
 const missingInvoiceDevice=!!invoiceOrder&&!invoiceDevice&&invoiceLines.some(line=>line.autoDescription);
 const lockedOrder=modal==="orders"&&editingId?lookup(orders,editingId):undefined;
 const signedOrder=lockedOrder&&isSigned(lockedOrder)?lockedOrder:undefined;
 const serviceMaintenance=modal==="orders"?resolveServiceMaintenance({...draft,id:editingId,workDone:draft._inspection?formatInspection(draft._inspection):draft.workDone},lookup(devices,draft.deviceId),contracts,invoices,dateToday()):null;

 const invoiceExisting=invoiceOrder?invoices.filter(i=>i.orderId===invoiceOrder.id&&i.status!=="void"):[];
 const customerName=(id:any)=>{const c=lookup(customers,id);return c?.companyName||c?.name||("#"+id);};
 function openMail(kind:"invoice"|"order"|"payment"|"maintenance"|"device_maintenance",row:Row){
  const c=lookup(customers,row.customerId);if(!c){setError("Kunde nicht gefunden.");return;}
  const real=(i:Row)=>["issued","paid","void"].includes(i.status)&&!!i.number&&!!i.issuedOn&&!/^TEST(?:[-_]|$)/i.test(i.number);
  const targetOrder=kind==="order"?row:kind==="invoice"?lookup(orders,row.orderId):undefined;
  const order=targetOrder&&targetOrder.status!=="cancelled"?{id:targetOrder.id,label:orderNumber(targetOrder)}:undefined;
  const choices=(kind==="invoice"||kind==="payment"?[row]:kind==="order"?invoices.filter(i=>i.orderId===row.id&&i.customerId===c.id):[]).filter(real).map(i=>({id:i.id,label:i.number}));
  setDetail(null);setMailContext({customerId:c.id,customerName:String(c.name||"").trim()||String(c.companyName||"").trim(),company:c.kind==="business"||!!c.companyName,recipient:String(c.email||""),kind:kind==="payment"?"payment_reminder":(kind==="maintenance"||kind==="device_maintenance")?"maintenance_reminder":"documents",invoiceChoices:choices,order,invoiceId:kind==="invoice"||kind==="payment"?row.id:undefined,orderId:kind==="order"?row.id:undefined,contractId:kind==="maintenance"?row.id:undefined,deviceId:kind==="device_maintenance"?row.id:undefined,contractLabel:kind==="maintenance"?row.title:undefined,deviceLabel:kind==="device_maintenance"?deviceLabel(row.id):undefined,due:pretty(kind==="maintenance"?row.nextDueOn:kind==="device_maintenance"?row.nextServiceOn:row.dueOn),balance:cash(row.balanceCents)});
 }
 const canRemind=(i:Row)=>i.status==="issued"&&Number(i.balanceCents)>0&&!!i.dueOn&&i.dueOn<new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});
 const mailButton=(kind:"invoice"|"order"|"payment"|"maintenance"|"device_maintenance",row:Row,label:string)=> <button className="mini" onClick={()=>openMail(kind,row)}><Mail size={15}/> {label}</button>;
 const deviceLabel=(id:any)=>{const d=lookup(devices,id);return d?[d.manufacturer,d.model].map(v=>String(v||"").trim()).filter(Boolean).join(" "):"";};
 const deviceName=(id:any)=>deviceLabel(id)||"–";
 function inspectionForOrder(row:Row,force=false):Inspection|null{
  const report=parseInspection(String(row.workDone||""))||((force||(!row.workDone&&!row.customerSignature&&!row.technicianSignature))?blankInspection():null);
  if(!report)return null;
  if((!report.device.trim()||report.device==="nicht angegeben")&&(!row.customerSignature&&!row.technicianSignature||force))return {...report,device:deviceLabel(row.deviceId)||report.device};
  return report;
 }
 async function refresh(){const request=++accountRequest.current;setLoading(true);try{
  const keys=["customers","devices","orders","contracts","invoices","expenses","attachments","payments"];
  const results=await Promise.allSettled([...keys.map(k=>api("/"+k)),api("/dashboard"),api("/accounting?year="+year+"&month="+accountMonth)]);setLists(old=>({...old,...Object.fromEntries(keys.flatMap((k,i)=>{const r=results[i];return r.status==="fulfilled"?[[k,r.value]]:[];}))}));const d=results[keys.length],a=results[keys.length+1];if(d.status==="fulfilled")setStats(d.value);else setStats({});if(request===accountRequest.current){if(a.status==="fulfilled")setAccounting(a.value);else setAccounting({});}const failed=results.flatMap((r,i)=>r.status==="rejected"?[(keys[i]|| (i===keys.length?"Dashboard":"Buchhaltung"))+": "+r.reason.message]:[]);setError(failed.join(" | "));
 }catch(e:any){setError(e.message);}finally{setLoading(false);}}
 async function run(fn:()=>Promise<any>,success:string|((saved:any)=>string)="Gespeichert"){setBusy(true);setError("");try{const saved=await fn();setNotice(typeof success==="function"?success(saved):success);setModal(null);await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function login(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const u=await api("/auth/login",{method:"POST",body:JSON.stringify({email,password})});setUser(u.email);setPassword("");}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function logout(){await api("/auth/logout",{method:"POST"}).catch(()=>{});setCustomerId(null);setSearch("");setLists({});setStats({});setUser(null);}
 function openNew(kind:Kind){setEditingId(null);const defaults:Row={kind:"private",city:"Wien",status:kind==="orders"?"open":"active",type:"Wartung",
  intervalMonths:12,feeGrossCents:0,category:"Material",method:"bank",issuedOn:dateToday(),startOn:dateToday(),
  nextDueOn:dateToday(),laborMinutes:0,invoicePrefix:"KG",taxMode:"unset"};
  setDraft({...Object.fromEntries(configs[kind].fields.map(f=>[f.key,defaults[f.key]??(f.type==="money"?0:"")])),...(kind==="orders"?{_inspection:blankInspection()}: {})});setModal(kind);setError("");}
 function openEdit(kind:Kind,row:Row){setEditingId(row.id||null);setDraft({...row,...Object.fromEntries(configs[kind].fields.filter(f=>f.type==="money").map(f=>[f.key,Number(row[f.key]||0)/100])),...(kind==="orders"?{_inspection:inspectionForOrder(row)}:{})});setModal(kind);setError("");}
 async function saveEntity(kind:Kind,e:React.FormEvent){e.preventDefault();
 if(kind==="orders"&&signedOrder){
  const patch:Row={};
  if(!signedOrder.customerSignature&&draft.customerSignature)patch.customerSignature=draft.customerSignature;
  if(!signedOrder.technicianSignature&&draft.technicianSignature)patch.technicianSignature=draft.technicianSignature;
  if(["open","in_progress"].includes(signedOrder.status)&&draft.status==="done")patch.status="done";
  if(!Object.keys(patch).length){setModal(null);return;}
  await run(()=>api("/orders/"+signedOrder.id,{method:"PUT",body:JSON.stringify(patch)}),"Arbeitsbericht gespeichert");return;
 }
 if(["orders","devices","contracts"].includes(kind)&&!lookup(customers,draft.customerId)){setError("Bitte eine gültige Kundennummer eingeben.");return;}
 if(["orders","contracts"].includes(kind)&&draft.deviceId&&Number(lookup(devices,draft.deviceId)?.customerId)!==Number(draft.customerId)){setError("Das Gerät gehört nicht zum ausgewählten Kunden.");return;}
 const p:Row={};for(const f of configs[kind].fields){
  let v=draft[f.key];if(f.type==="money")v=Math.round(Number(v||0)*100);
  if(["customer","device","number"].includes(f.type||""))v=v===""||v===null?null:Number(v);
  if(f.type==="date"||f.type==="time")v=v||null;
  if(f.type==="signature")v=v||null;
  p[f.key]=v===undefined?null:v;
 }
 if(kind==="orders"&&draft._inspection){
  const report:Inspection=draft._inspection;
  if(hasExtendedSection(report)&&extraMeasurementFields.some(([key,,unit])=>unit&&report.extraMeasurements?.[key]?.trim()&&!validPressure(report.extraMeasurements[key]))){setError("Bitte die zusätzlichen Messwerte als gültige Zahlen eingeben.");return;}
  const last=report.extraMeasurements?.lastMaintenance||"",next=report.extraMeasurements?.nextMaintenance||"";
  if((last&&(!validServiceDate(last)||last>dateToday()))||(next&&(!validServiceDate(next)||(last&&next<=last)))){setError("Bitte gültige Wartungsdaten eingeben. Die letzte Wartung darf nicht in der Zukunft liegen und die nächste muss danach liegen.");return;}
  if(incompletePressure(report)){setError("Bitte bei Gemessen sowohl Ruhedruck als auch Fließdruck als gültige Messwerte in mbar eingeben.");return;}
  if((hasInspection(report)||draft.status==="done")&&!report.device.trim()){setError("Bitte die Gerätebezeichnung in der Prüfliste eingeben.");return;}
  p.workDone=formatInspection(report);
  if(p.workDone.length>12000){setError("Der Arbeitsbericht ist zu lang. Bitte die zusätzlichen Hinweise kürzen.");return;}
 }
 if(kind==="orders"&&editingId){
  const original=lookup(orders,editingId);
  if(original&&(String(original.workDone||"")!==String(p.workDone||"")||Number(original.customerId)!==Number(p.customerId)||Number(original.deviceId||0)!==Number(p.deviceId||0))&&["customerSignature","technicianSignature"].some(key=>original[key]&&original[key]===p[key])){
   setError("Der Arbeitsbericht wurde geändert. Bitte die vorhandenen Unterschriften löschen und für die geänderte Fassung neu erfassen.");return;
  }
 }
 if(kind==="settings"){setBusy(true);setError("");setNotice("");try{for(const f of configs.settings.fields)p[f.key]=String(draft[f.key]??"");p.invoicePrefix=String(p.invoicePrefix||"KG").trim().toUpperCase()||"KG";p.taxMode=p.taxMode||"unset";const saved=await api("/settings",{method:"PUT",body:JSON.stringify(p)});setDraft(saved);setNotice("Firmeneinstellungen gespeichert");}catch(e:any){setError(e.message);}finally{setBusy(false);}return;}
 const path=configs[kind].endpoint+(editingId?"/"+editingId:"");
 if(kind==="customers"&&!editingId){
  await run(async()=>{const saved=await api(path,{method:"POST",body:JSON.stringify(p)});return saved;},saved=>"Kunde angelegt · Kundennummer: "+customerNumber(saved));return;
 }
 await run(()=>api(path,{method:editingId?"PUT":"POST",body:JSON.stringify(p)}));}
 function field(f:F){const v=draft[f.key]??"",change=(val:any)=>{
  if(modal==="orders"&&f.type==="device"){
   if(String(draft.deviceId||"")===String(val||""))return;
   if(draft._inspection&&(inspectionItems.some(([key])=>resultFor(draft._inspection,key)!=="nicht erfasst")||pressureStatusFor(draft._inspection)==="gemessen")&&!confirm("Gerät wechseln? Die vorhandenen Prüfergebnisse und Messwerte bleiben erhalten. Bitte überprüfe, ob sie zum neu ausgewählten Gerät gehören."))return;
   setDraft(x=>({...x,deviceId:val,...(x._inspection?{_inspection:{...x._inspection,device:deviceLabel(val)}}:{})}));setError("");return;
  }
  setDraft(x=>({...x,[f.key]:val}));
 };let control:React.ReactNode;
  if(modal==="orders"&&signedOrder){
   if(f.type==="signature"&&signedOrder[f.key])return <div key={f.key} className="field wide"><span>{f.label} (gesperrt)</span><img src={signedOrder[f.key]} alt={f.label} style={{maxWidth:320,width:"100%",border:"1px solid #dfe6ed"}}/></div>;
   if(f.key==="status"&&["open","in_progress"].includes(signedOrder.status))return <label key={f.key} className="field"><span>Status</span><select value={v} onChange={e=>change(e.target.value)}><option value={signedOrder.status}>{statuses[signedOrder.status]}</option><option value="done">Erledigt</option></select></label>;
   if(f.type!=="signature"){
    const value=f.key==="customerId"?customerName(v):f.key==="deviceId"?deviceName(v):f.key==="status"?statuses[v]:String(v??"");
    return <label key={f.key} className={"field "+(f.type==="textarea"?"wide":"")}><span>{f.label}</span>{f.type==="textarea"?<textarea readOnly rows={f.key==="workDone"?10:3} value={value||""}/>:<input readOnly value={value||""}/>}</label>;
   }
  }
  if(f.type==="customer"){
   const c=lookup(customers,draft.customerId),query=String(draft._customerNumberQuery??(c?customerNumber(c):""));
   return <div key={f.key} className="field wide" style={{gap:10}}>
    <label className="field"><span>Kundennummer *</span><input required={f.required} value={query} placeholder="Kundennummer eingeben" autoComplete="off" aria-invalid={!!query&&!c} onChange={e=>{
     const q=e.target.value,match=findCustomerByNumber(customers,q);
     setDraft(d=>({...d,_customerNumberQuery:q,customerId:match?.id??"",...(Number(d.customerId)!==Number(match?.id)?{deviceId:"",...(d._inspection&&d.deviceId?{_inspection:{...d._inspection,device:""}}:{})}:{})}));setError("");
    }}/></label>
    {c?<div style={{background:"#f3f6f9",border:"1px solid #dfe6ed",borderRadius:10,padding:14,display:"grid",gap:6}} aria-live="polite">
     <strong>{customerName(c.id)}</strong>{c.companyName&&c.name!==c.companyName&&<small>{c.name}</small>}
     <div><span>Adresse: </span>{customerAddress(c)||"–"}</div><div><span>Telefon: </span>{c.phone||"–"}</div><div><span>E-Mail: </span>{c.email||"–"}</div>
    </div>:<small aria-live="polite">{query?"Keine übereinstimmende Kundennummer gefunden.":"Die Kundendaten werden automatisch übernommen."}</small>}
   </div>;
  }
  if(modal==="orders"&&f.key==="workDone"){
   if(draft._inspection)return <div key={f.key} className="field wide"><InspectionEditor report={draft._inspection} interval={reportInterval?.id===Number(draft.deviceId)?reportInterval.interval:12} onChange={r=>setDraft(d=>({...d,_inspection:r}))}/><button type="button" className="text-button" onClick={()=>{if(incompletePressure(draft._inspection)){setError("Bitte zuerst beide Druckmesswerte eingeben oder den Messstatus ändern.");return;}setDraft(d=>({...d,workDone:formatInspection(d._inspection),_inspection:null}));}}>Als Freitext bearbeiten</button></div>;
   return <div key={f.key} className="field wide"><label className="field"><span>{f.label}</span><textarea rows={8} value={v} onChange={e=>change(e.target.value)}/></label>{(!String(v).trim()||parseInspection(String(v)))&&<button type="button" className="text-button" onClick={()=>setDraft(d=>({...d,_inspection:inspectionForOrder(d,true)}))}>Feste Prüfliste verwenden</button>}</div>;
  }
  if(f.type==="signature")control=<Signature value={v} onChange={change}/>;
  else if(f.type==="textarea")control=<textarea rows={3} value={v} onChange={e=>change(e.target.value)}/>;
  else if(["select","device"].includes(f.type||"")){
   let opts:[string,string][]=[];
   if(f.type==="select")opts=f.options||[];
   if(f.type==="device")opts=devices.filter(d=>!!draft.customerId&&Number(d.customerId)===Number(draft.customerId)).map(d=>[String(d.id),d.manufacturer+" "+d.model+" (#"+d.id+")"]);
   control=<select value={v} required={f.required} disabled={f.type==="device"&&!draft.customerId} onChange={e=>change(e.target.value)}><option value="">{f.type==="device"&&!draft.customerId?"Zuerst Kundennummer eingeben":"Bitte auswählen"}</option>{opts.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select>;
  }else control=<input type={f.type==="money"?"number":f.type||"text"} min={f.type==="number"||f.type==="money"?0:undefined} step={f.type==="money"?"0.01":f.type==="number"?"1":undefined} value={v} required={f.required||(f.type==="time"&&!!draft.scheduledOn)} onChange={e=>change(e.target.value)}/>;
  if(f.type==="signature")return <div key={f.key} className="field wide"><span>{f.label}</span>{control}</div>;
  return <label key={f.key} className={"field "+(f.type==="textarea"||f.type==="signature"?"wide":"")}><span>{f.label}{f.required&&" *"}</span>{control}{f.help&&<small>{f.help}</small>}</label>;
 }
 function display(row:Row,key:string){
  const v=row[key];
  if(key==="customerNumber")return customerNumber(row);
  if(key==="customerAddress"){const c=lookup(customers,row.customerId);return c?customerAddress(c):"–";}
  if(key==="customerId")return customerName(v);
  if(key==="deviceId")return deviceName(v);
  if(key==="status"||key==="kind")return key==="status"?<Badge value={v}/>:v==="private"?"Privat":"Firma";
  if(key.endsWith("Cents"))return cash(v);
  if(key==="id")return "#"+v;
  if(key==="scheduledOn")return appointment(row);
  if(["startOn","nextDueOn","paidOn","issuedOn","scheduledOn","nextServiceOn"].includes(key))return pretty(v);
  return v===null||v===undefined||v===""?"–":String(v);
 }
 function removeEntity(kind:Kind,row:Row){if(busy)return;let suffix="";let message="Datensatz #"+row.id+" wirklich dauerhaft löschen?";if(kind==="customers"){const ds=devices.filter(d=>d.customerId===row.id),os=orders.filter(o=>o.customerId===row.id),cs=contracts.filter(c=>c.customerId===row.id),is=invoices.filter(i=>i.customerId===row.id);if(is.length){setError("Kunde besitzt "+is.length+" Rechnung(en). Diese müssen erhalten bleiben.");return;}message+="\nMitgelöscht werden: "+ds.length+" Geräte, "+os.length+" Aufträge/Serviceberichte, "+cs.length+" Wartungserinnerungen.";suffix="?cascade=true";}if(confirm(message+"\nDiese Aktion kann nicht rückgängig gemacht werden."))void run(()=>api(configs[kind].endpoint+"/"+row.id+suffix,{method:"DELETE"}),"Datensatz gelöscht");}
 function table(kind:Kind){
  const cfg=configs[kind],arr=lists[kind]||[],filtered=kind==="customers"?matchingCustomers.map(r=>r.customer):arr.filter(r=>Object.values(r).some(v=>String(v??"").toLowerCase().includes(search.toLowerCase()))||customerName(r.customerId).toLowerCase().includes(search.toLowerCase())||(()=>{const c=lookup(customers,r.customerId);return !!c&&(customerNumber(c).includes(search.trim())||customerAddress(c).toLowerCase().includes(search.toLowerCase()));})());
  return <><div className="section-head"><div><p className="eyebrow">KERNGAS / VERWALTUNG</p><h1>{cfg.title}</h1><p className="subtle">{arr.length} Einträge verwalten</p></div><div className="actions"><button className="btn primary" onClick={()=>openNew(kind)}><Plus size={18}/> {kind==="contracts"?"Wartungserinnerung erstellen":"Neu anlegen"}</button></div></div>
   <div className="panel"><div className="table-actions"><div className="searchbox"><Search size={17}/><input aria-label="Suchen" placeholder={kind==="customers"?"Name, Adresse, Rechnungsnummer …":"Suchen …"} value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn ghost" onClick={()=>void refresh()}><RefreshCw size={16}/> Aktualisieren</button></div>
   <div className="table-scroll"><table><thead><tr>{cfg.columns.map(([,label])=><th key={label}>{label}</th>)}<th>Aktionen</th></tr></thead><tbody>
   {filtered.map(row=><tr key={row.id}>{cfg.columns.map(([key])=><td key={key}>{kind==="customers"&&key==="name"?<button className="text-button customer-name-button" onClick={()=>openCustomer(row.id)}>{row.companyName||row.name}{row.companyName&&row.name!==row.companyName&&<small className="customer-contact-name">{row.name}</small>}</button>:kind==="orders"&&key==="id"?orderNumber(row):display(row,key)}</td>)}<td><div className="actions">{kind==="customers"&&<button className="mini important" onClick={()=>openCustomer(row.id)}><FolderOpen size={15}/> Kundenakte</button>}<button className="mini" onClick={()=>openEdit(kind,row)}><Edit3 size={15}/> {kind==="orders"&&isSigned(row)?"Geschützt öffnen":"Bearbeiten"}</button>{["customers","devices","orders","contracts"].includes(kind)&&!(kind==="orders"&&isSigned(row))&&<button className="mini danger" disabled={busy} onClick={()=>removeEntity(kind,row)}>Löschen</button>}{kind==="orders"&&<button className="mini" onClick={()=>void downloadPdf("/orders/"+row.id+"/pdf","Arbeitsbericht-"+orderNumber(row)+".pdf")}><Download size={15}/> Bericht {orderNumber(row)}</button>}{kind==="orders"&&row.status!=="cancelled"&&mailButton("order",row,"E-Mail")}{kind==="contracts"&&row.status==="active"&&mailButton("maintenance",row,"Wartung erinnern")}</div></td></tr>)}
   {!filtered.length&&<tr><td className="empty" colSpan={cfg.columns.length+1}>Noch keine passenden Datensätze vorhanden.</td></tr>}</tbody></table></div></div></>;
 }
 async function makeInvoice(e:React.FormEvent){e.preventDefault();
  if(busy)return;
  if(!invoiceOrder||!invoiceCustomer){setError("Bitte eine gültige Auftragsnummer eingeben oder den Serviceauftrag des Kunden auswählen.");return;}
  if(!draft.serviceDate){setError("Bitte das tatsächliche Leistungsdatum angeben.");return;}
  if(missingInvoiceDevice){setError("Bitte die Gerätebezeichnung in der Rechnungsposition ergänzen.");return;}
  if(invoiceExisting.length&&!confirm("Für diesen Serviceauftrag existiert bereits eine Rechnung bzw. ein Entwurf. Trotzdem eine weitere Rechnung ausstellen?"))return;
  await run(()=>api("/invoices",{method:"POST",body:JSON.stringify({customerId:invoiceCustomer.id,orderId:invoiceOrder.id,
   notes:draft.notes||"",serviceDate:draft.serviceDate,method:issueMethod,items:resolvedInvoiceLines.map(x=>({description:x.description,quantity:Number(x.quantity),unitPrice:Number(x.unitPrice)}))})}),"Rechnung ausgestellt");}
 function newInvoice(customer?:Row){setIssueMethod("open");setInvoiceLines([defaultInvoiceLine()]);setDraft({orderNumber:customer?customerNumber(customer):"",invoiceOrderId:"",notes:"",serviceDate:""});setModal("invoice");setError("");}
 function newPayment(i:Row){setSelectedInvoice(i);setDraft({amountCents:(i.balanceCents||0)/100,paidOn:dateToday(),method:"bank",reference:""});setModal("payment");setError("");}
 async function payInvoice(e:React.FormEvent){e.preventDefault();const i=selectedInvoice!;await run(()=>api("/invoices/"+i.id+"/payments",{method:"POST",body:JSON.stringify({...draft,amountCents:Math.round(Number(draft.amountCents)*100)})}),"Zahlung verbucht");}
 async function downloadPdf(path:string,name:string){setError("");try{const r=await fetch("/api"+path,{credentials:"same-origin"});if(!r.ok||!r.headers.get("content-type")?.includes("application/pdf")){const d=await r.json().catch(()=>({}));throw new Error(d.message||"PDF konnte nicht erstellt werden ("+r.status+")");}const url=URL.createObjectURL(await r.blob());const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e:any){setError(e.message);}}
 async function openInvoice(i:Row){setDetail(i);setDetailItems([]);setIssueMethod("open");setIssueServiceDate("");try{setDetailItems(await api("/invoices/"+i.id+"/items"));}catch(e:any){setError(e.message);}}
 function invoiceView(){const onlyOpen=active==="receivables",visibleInvoices=onlyOpen?(stats.openInvoices||[]) as Row[]:invoices;return <><div className="section-head"><div><p className="eyebrow">KERNGAS / FINANZEN</p><h1>{onlyOpen?"Offene Forderungen":"Rechnungen"}</h1><p className="subtle">{onlyOpen?`${visibleInvoices.length} offene Rechnungen · ${cash(stats.openCents)}`:"Entwürfe, offene Posten und Zahlungen"}</p></div><div className="actions"><button className="btn ghost" onClick={()=>navigate(onlyOpen?"invoices":"receivables")}>{onlyOpen?"Alle Rechnungen":"Offene Forderungen"}</button><button className="btn primary" onClick={()=>newInvoice()}><Plus size={18}/> Rechnung erstellen</button></div></div>
 <div className="panel"><div className="table-scroll"><table><thead><tr><th>Nummer</th><th>Kunde</th><th>Datum</th><th>Fällig am</th><th>Netto</th><th>Brutto</th><th>Offen</th><th>Status</th><th>Aktionen</th></tr></thead><tbody>
 {visibleInvoices.map(i=><tr key={i.id}><td className="strong"><button className="text-button" onClick={()=>void openInvoice(i)}>{i.number||"Entwurf #"+i.id}</button></td><td>{customerName(i.customerId)}</td><td>{pretty(i.issuedOn)}</td><td><span className={canRemind(i)?"due":""}>{pretty(i.dueOn)}{canRemind(i)&&<small className="overdue-label">Überfällig</small>}</span></td>
 <td>{cash(i.netCents)}</td><td>{cash(i.grossCents)}</td><td>{i.status==="draft"||i.status==="void"?"–":cash(i.balanceCents)}</td><td><Badge value={i.status}/></td>
 <td><div className="actions">{i.status==="draft"&&<button className="mini important" onClick={()=>{void openInvoice(i);}}><Check size={15}/> Ausstellen</button>}
 <button className="mini" onClick={()=>void openInvoice(i)}>Öffnen</button><button className="mini" onClick={()=>void downloadPdf("/invoices/"+i.id+"/pdf","Rechnung-"+(i.number||i.id)+".pdf")}><Download size={15}/> PDF herunterladen</button>{i.status!=="draft"&&mailButton("invoice",i,"E-Mail")}{canRemind(i)&&mailButton("payment",i,"Zahlung erinnern")}
 {mayDeleteDraft({status:i.status,number:i.number,issuedOn:i.issuedOn},Number(i.paidCents||0)>0,attachments.some(a=>a.relatedType==="invoice"&&a.relatedId===i.id))&&<button className="mini danger" disabled={busy} onClick={()=>{setTestConfirmation("");setTestDelete(i);setError("");}}>Entwurf löschen</button>}{i.status==="issued"&&<button className="mini" onClick={()=>newPayment(i)}><Euro size={15}/> Zahlung</button>}
 {i.status==="issued"&&Number(i.paidCents)===0&&<button className="mini danger" onClick={()=>{if(confirm("Rechnung stornieren? Die Nummer bleibt erhalten."))void run(()=>api("/invoices/"+i.id+"/void",{method:"POST"}),"Rechnung storniert");}}>Storno</button>}
 </div></td></tr>)}{!visibleInvoices.length&&<tr><td colSpan={9} className="empty">{onlyOpen?(!Object.keys(stats).length?"Forderungen werden geladen oder sind momentan nicht verfügbar.":"Keine offenen Forderungen."):"Noch keine Rechnungen vorhanden."}</td></tr>}</tbody></table></div></div>
 <div className="hint"><AlertTriangle size={17}/> Rechtliche Pflichtangaben, Rechnungsabläufe und RKSV-Einsatz vor Produktivbetrieb prüfen.</div></>;}
 const nav=[["dashboard","Übersicht",LayoutDashboard],["customers","Kunden",Users],["devices","Gasgeräte",Flame],["device-pass","QR-Gerätepass",QrCode],["orders","Serviceaufträge",Wrench],["calendar","Terminkalender",CalendarDays],["contracts","Wartungsplanung",ClipboardList],["invoices","Rechnungen",Receipt],["receivables","Offene Forderungen",Euro],["accounting","Buchhaltung",Wallet],["expenses","Ausgaben",Euro],["attachments","Dokumente",FolderOpen],["database","Datenbankverwaltung",HardDrive],["settings","Einstellungen",Settings]] as const;
 function databaseView(){const sections=[["customers","Kunden"],["devices","Gasgeräte"],["orders","Serviceaufträge und Berichte"],["calendar","Termine und Erinnerungen"],["contracts","Wartungsplanung"],["invoices","Rechnungen"],["expenses","Ausgaben"],["attachments","Dokumente"],["accounting","Zahlungen und Buchhaltung"]];return <><div className="section-head"><div><h1>Datenbankverwaltung</h1><p className="subtle">Geschützte Verwaltung der gespeicherten Geschäftsdaten</p></div><button className="btn ghost" onClick={()=>void refresh()}>Aktualisieren</button></div><BackupPanel onRestored={()=>void refresh()}/><div className="metric-grid">{sections.map(([key,label])=><div className="panel" key={key}><h3>{label}</h3><p>{key==="calendar"?orders.filter(o=>o.scheduledOn).length:key==="accounting"?(lists.payments||[]).length:(lists[key]||[]).length} Einträge</p><button className="btn primary" onClick={()=>navigate(key)}>Verwalten</button></div>)}</div><div className="panel"><h3>Änderungsprotokoll</h3><button className="btn" onClick={()=>void api("/audit").then(rows=>setLists(old=>({...old,audit:rows}))).catch(e=>setError(e.message))}>Protokoll laden</button><div className="table-scroll"><table><thead><tr><th>Datum</th><th>Bereich</th><th>ID</th><th>Aktion</th><th>Details</th></tr></thead><tbody>{(lists.audit||[]).map(a=><tr key={a.id}><td>{String(a.createdAt||"").replace("T"," ").slice(0,19)}</td><td>{a.entity}</td><td>{a.entityId}</td><td>{a.action}</td><td>{a.summary}</td></tr>)}</tbody></table></div></div></>;}
 function navigate(k:string){setCustomerId(null);setActive(k);setMobile(false);setSearch("");setError("");if(["dashboard","receivables","contracts"].includes(k))void refresh();if(k==="settings")void api("/settings").then((s:Row)=>setDraft(s)).catch((e:any)=>setError(e.message));}
 function accountView(){
 const monthNames=["Jänner","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
 const key=String(year)+(accountMonth?"-"+String(accountMonth).padStart(2,"0"):""),query="?year="+year+"&month="+accountMonth;
 const a=accounting.key===key?accounting:null;
 const payMethod=(method:string)=>({cash:"Bar",card:"Karte",bank:"Überweisung"} as Record<string,string>)[method]||method;
 const validReserve=reservePercent!==""&&Number(reservePercent)>=0&&Number(reservePercent)<=100;
 const reportQuery=query+(validReserve?"&reserve="+Number(reservePercent):"");
 async function exportReport(section:string){
  setReportBusy(true);try{await downloadPdf(section==="advisor"?"/accounting/advisor.pdf"+reportQuery:"/accounting.pdf"+reportQuery+"&section="+section,"KERNGAS-"+(section==="advisor"?"Steuerberater":section==="all"?"Buchhaltung":section==="journal"?"Buchungsjournal":section==="invoices"?"Rechnungen":"Ausgaben")+"-"+key+".pdf");}
  finally{setReportBusy(false);}
 }
 return <><div className="section-head"><div><p className="eyebrow">KERNGAS / BUCHHALTUNG</p><h1>Buchhaltung & Steuern</h1><p className="subtle">Einnahmen, Ausgaben, Rechnungen und Belege</p></div><div className="actions accounting-filter">
 <label className="field"><span>Jahr</span><select value={year} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:Math.max(new Date().getFullYear()+5,year)-2000+1},(_,i)=>2000+i).reverse().map(y=><option key={y} value={y}>{y}</option>)}</select></label>
 <label className="field"><span>Zeitraum</span><select value={accountMonth} onChange={e=>setAccountMonth(Number(e.target.value))}><option value={0}>Ganzes Jahr</option>{monthNames.map((m,i)=><option key={i} value={i+1}>{m}</option>)}</select></label></div></div>
 <div className="panel accounting-export"><div className="panel-title"><h3>Steuerberater-Export</h3></div><p className="subtle">Gesamt-PDF mit Buchungsjournal, Rechnungs-PDFs und zugeordneten Ausgaben- und Rechnungsbelegen. Fehlende oder nicht darstellbare Originalbelege werden im Exportprotokoll aufgeführt.</p><div className="actions"><button className="btn primary" disabled={reportBusy||!a} onClick={()=>void exportReport("advisor")}><Download size={17}/>{reportBusy?"PDF wird erstellt …":"Steuerberater-Export (PDF)"}</button><button className="btn" disabled={reportBusy||!a} onClick={()=>void exportReport("all")}><FileText size={17}/> Buchhaltungsbericht PDF</button><a className="btn" href={"/api/accounting.csv"+query}><Download size={17}/> CSV exportieren</a></div></div>
 {!a?<div className="panel"><p>{loading?"Buchhaltungsdaten werden geladen …":"Buchhaltungsdaten nicht verfügbar."}</p><button className="btn" onClick={()=>void refresh()}>Erneut laden</button></div>:<>
 <div className="metric-grid"><Metric label="Erhaltene Zahlungen" value={cash(a.incomeCents)}/><Metric label="Bezahlte Ausgaben" value={cash(a.expenseCents)}/><Metric label="Zahlungssaldo" value={cash(a.cashflowCents)}/><Metric label="Ausgestellte Rechnungen" value={cash(a.issuedGrossCents)}/><Metric label="Offene Rechnungen der Auswahl (heute)" value={cash(a.openCents)}/><Metric label="Offene Ausgaben der Auswahl (heute)" value={cash(a.unpaidExpensesCents)}/></div>
 <div className="panel"><div className="panel-title"><h3>Rücklagenplanung (freiwillig)</h3></div><div className="form-grid"><label className="field"><span>Eigener Rücklagensatz in %</span><input type="number" min="0" max="100" step="1" value={reservePercent} placeholder="z. B. 30" onChange={e=>setReservePercent(e.target.value)}/></label><div><p className="subtle">Geplanter Rücklagebetrag</p><h2>{validReserve?cash(Math.round(Math.max(0,a.cashflowCents)*Number(reservePercent)/100)):"–"}</h2></div></div><p className="subtle">Frei gewählter Anteil des positiven Zahlungssaldos. Keine Berechnung der Einkommensteuer oder SVS; tatsächlichen Bedarf mit dem Steuerberater abstimmen.</p></div>
 <div className="panel"><div className="panel-title"><h3>Monatsübersicht {year}</h3></div><div className="table-scroll"><table><thead><tr><th>Monat</th><th>Einnahmen</th><th>Ausgaben</th><th>Zahlungssaldo</th></tr></thead><tbody>{(a.months||[]).map((m:Row)=><tr key={m.month}><td><button className="text-button" onClick={()=>setAccountMonth(m.month)}>{monthNames[m.month-1]}</button></td><td>{cash(m.incomeCents)}</td><td>{cash(m.expenseCents)}</td><td>{cash(m.cashflowCents)}</td></tr>)}</tbody></table></div></div>
 <div className="panel"><div className="panel-title"><h3>Zahlungsarten</h3></div><div className="table-scroll"><table><thead><tr><th>Zahlungsart</th><th>Einnahmen</th><th>Ausgaben</th></tr></thead><tbody>{(a.methods||[]).map((m:Row)=><tr key={m.method}><td>{payMethod(m.method)}</td><td>{cash(m.incomeCents)}</td><td>{cash(m.expenseCents)}</td></tr>)}</tbody></table></div></div>
 <div className="panel"><div className="panel-title"><h3>Buchungsjournal {key}</h3><button className="mini" disabled={reportBusy} onClick={()=>void exportReport("journal")}><Download size={15}/> PDF</button></div><div className="table-scroll"><table><thead><tr><th>Datum</th><th>Art</th><th>Referenz</th><th>Beschreibung</th><th>Zahlungsart</th><th>Betrag</th></tr></thead><tbody>{(a.entries||[]).map((e:Row,i:number)=><tr key={i}><td>{e.date}</td><td>{e.type}</td><td>{e.reference}</td><td>{e.description}</td><td>{payMethod(e.method)}</td><td className={e.amountCents<0?"negative":"positive"}>{cash(e.amountCents)}</td></tr>)}{!a.entries?.length&&<tr><td colSpan={6} className="empty">Keine bezahlten Buchungen im Zeitraum.</td></tr>}</tbody></table></div></div>
 <div className="panel"><div className="panel-title"><h3>Rechnungen</h3><button className="mini" disabled={reportBusy} onClick={()=>void exportReport("invoices")}><Download size={15}/> Übersicht PDF</button></div><div className="table-scroll"><table><thead><tr><th>Rechnungsnummer</th><th>Datum</th><th>Kunde</th><th>Status heute</th><th>Brutto</th><th>Offen heute</th><th>PDF</th></tr></thead><tbody>{(a.invoiceRows||[]).map((i:Row)=><tr key={i.id}><td>{i.number}</td><td>{pretty(i.issuedOn)}</td><td>{i.customer}</td><td><Badge value={i.status}/></td><td>{cash(i.grossCents)}</td><td>{cash(i.balanceCents)}</td><td><button className="mini" onClick={()=>void downloadPdf("/invoices/"+i.id+"/pdf","Rechnung-"+i.number+".pdf")}><Download size={15}/> PDF</button></td></tr>)}{!a.invoiceRows?.length&&<tr><td colSpan={7} className="empty">Keine Rechnungen im Zeitraum.</td></tr>}</tbody></table></div></div>
 <div className="panel"><div className="panel-title"><h3>Bezahlte Ausgaben nach Kategorie</h3></div><div className="table-scroll"><table><thead><tr><th>Kategorie</th><th>Betrag</th></tr></thead><tbody>{(a.categories||[]).map((c:Row)=><tr key={c.category}><td>{c.category}</td><td>{cash(c.amountCents)}</td></tr>)}{!a.categories?.length&&<tr><td colSpan={2} className="empty">Keine bezahlten Ausgaben.</td></tr>}</tbody></table></div></div>
 <div className="panel"><div className="panel-title"><h3>Ausgaben & Originalbelege</h3><button className="mini" disabled={reportBusy} onClick={()=>void exportReport("expenses")}><Download size={15}/> Übersicht PDF</button></div><div className="table-scroll"><table><thead><tr><th>Beleg</th><th>Lieferant / Beschreibung</th><th>Kategorie</th><th>Bezahlt am</th><th>Betrag</th><th>Originalbeleg</th></tr></thead><tbody>{(a.expenseRows||[]).map((e:Row)=>{const docs=(a.documents||[]).filter((d:Row)=>d.relatedType==="expense"&&d.relatedId===e.id);return <tr key={e.id}><td>#{e.id}<br/>{pretty(e.issuedOn)}</td><td>{e.supplier}<br/>{e.description}</td><td>{e.category}</td><td>{e.paidOn?pretty(e.paidOn):"Offen"}</td><td>{cash(e.grossCents)}</td><td>{docs.length?docs.map((d:Row)=><a key={d.id} className="mini" target="_blank" rel="noreferrer" href={"/api/attachments/"+d.id+"/open"}><Download size={15}/>{d.filename}</a>):<button className="mini" onClick={()=>{setUploadType("expense");setUploadRelated(String(e.id));setUploadFile(null);setModal("upload");}}><Upload size={15}/> Beleg hinzufügen</button>}</td></tr>;})}{!a.expenseRows?.length&&<tr><td colSpan={6} className="empty">Keine Ausgaben im Zeitraum.</td></tr>}</tbody></table></div></div>
 <div className="hint"><ShieldCheck size={18}/> Zahlungsdaten nach Zahlungsdatum, Belege nach Ausstellungs- oder Zahlungsdatum. Offene Beträge beziehen sich auf den aktuellen Stand. Die Auswertung ersetzt keine Steuererklärung; Originalbelege und Kontoauszüge weiterhin aufbewahren.</div></>}</>;
 }
 function documentsView(){return <><div className="section-head"><div><p className="eyebrow">KERNGAS / ARCHIV</p><h1>Belege & Bilder</h1><p className="subtle">Geschützte Dokumente in einem privaten Supabase-Storage-Bucket</p></div><button className="btn primary" onClick={()=>{setUploadType("device");setUploadRelated("");setUploadFile(null);setModal("upload");}}><Upload size={18}/> Datei hochladen</button></div>
 <div className="panel"><div className="table-scroll"><table><thead><tr><th>Datei</th><th>Zuordnung</th><th>Größe</th><th>Datum</th><th>Öffnen</th></tr></thead><tbody>{attachments.map(a=><tr key={a.id}><td>{a.filename}</td><td>{a.relatedType} #{a.relatedId}</td><td>{Math.round(a.size/1024)} KB</td><td>{pretty(a.createdAt)}</td><td><a className="mini" target="_blank" rel="noreferrer" href={"/api/attachments/"+a.id+"/open"}><Download size={15}/> Anzeigen</a></td></tr>)}{!attachments.length&&<tr><td colSpan={5} className="empty">Keine Dokumente hochgeladen.</td></tr>}</tbody></table></div></div></>;}
 function settingsView(){const cfg=configs.settings;return <><div className="section-head"><div><p className="eyebrow">KERNGAS / KONFIGURATION</p><h1>Firmeneinstellungen</h1><p className="subtle">Steuermodus vor dem ersten Rechnungsdruck festlegen</p></div></div><MailSetup/><div className="panel settings-panel"><form onSubmit={e=>void saveEntity("settings",e)}><div className="form-grid">{cfg.fields.map(field)}</div><button className="btn primary" disabled={busy} type="submit"><Check size={17}/> Einstellungen speichern</button></form></div><div className="hint"><AlertTriangle size={18}/> Zwischen Kleinunternehmerregelung und regulärer Umsatzbesteuerung nicht nachträglich ohne fachliche Prüfung umschalten. Bereits ausgestellte Rechnungen behalten den jeweils gespeicherten Steuermodus.</div></>;}
 function appointment(o:Row){return pretty(o.scheduledOn)+(o.arrivalFrom&&o.arrivalTo?" · "+o.arrivalFrom+"–"+o.arrivalTo+" Uhr":"");}
 function calendarView(){const upcoming=orders.filter(o=>o.scheduledOn&&!["done","cancelled"].includes(o.status)).sort((a,b)=>(String(a.scheduledOn)+String(a.arrivalFrom||"")).localeCompare(String(b.scheduledOn)+String(b.arrivalFrom||"")));return <><div className="section-head"><h1>Terminkalender</h1><button className="btn primary" onClick={()=>openNew("orders")}>+ Termin / Auftrag</button></div><div className="panel">{upcoming.map(o=><div className="listline" key={o.id}><div><strong>{appointment(o)} · {customerName(o.customerId)}</strong><small>{o.type} · {lookup(customers,o.customerId)?.street}</small></div><button className="mini" onClick={()=>openEdit("orders",o)}>Öffnen</button></div>)}{!upcoming.length&&<p>Keine offenen Termine.</p>}</div></>;}

 function openCustomer(id:number){setCustomerId(id);setMobile(false);window.scrollTo({top:0});}
 function closeCustomer(){setCustomerId(null);window.scrollTo({top:0});}
 function addressOf(c:Row){return customerAddress(c);}
 function customerSearchPanel(){return <section className="panel customer-search-panel">
   <div className="panel-title"><h3>Kunden suchen</h3><button className="text-button" onClick={()=>navigate("customers")}>Alle Kunden <ChevronRight size={15}/></button></div>
   <div className="searchbox customer-searchbox"><Search size={20}/><input aria-label="Kunden suchen" placeholder="Name, Adresse, Rechnungsnummer, Telefon …" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button type="button" className="icon-btn" aria-label="Suche löschen" onClick={()=>setSearch("")}><X size={18}/></button>}</div>
   {search.trim()&&<div className="customer-search-results"><p className="subtle" role="status">{loading?"Kundendaten werden geladen …":matchingCustomers.length+" "+(matchingCustomers.length===1?"Kunde gefunden":"Kunden gefunden")}</p>
   {matchingCustomers.map(r=><button type="button" className="customer-result" key={r.customer.id} onClick={()=>openCustomer(r.customer.id)}><span className="customer-avatar"><Users size={20}/></span><span className="customer-result-info"><strong>{customerName(r.customer.id)}</strong>{r.customer.companyName&&r.customer.name!==r.customer.companyName&&<small>{r.customer.name}</small>}<small>Kundennummer: {customerNumber(r.customer)}</small><small>{addressOf(r.customer)||"Keine Adresse hinterlegt"}</small>{r.customer.phone&&<small>{r.customer.phone}</small>}<span className="customer-result-counts">{r.orders.length} {r.orders.length===1?"Auftrag":"Aufträge"} · {r.invoices.length} {r.invoices.length===1?"Rechnung":"Rechnungen"}</span></span><ChevronRight size={19}/></button>)}
   {!loading&&!matchingCustomers.length&&<p className="customer-empty">Keine passenden Kunden. Prüfe den Suchbegriff oder suche nach einem Teil der Adresse oder Rechnungsnummer.</p>}</div>}
 </section>;}
 function customerProfile(record:CustomerRecord){const c=record.customer;const sortRecent=(a:Row,b:Row)=>Number(b.id)-Number(a.id);const openBalance=record.invoices.filter(i=>i.status==="issued").reduce((sum,i)=>sum+Number(i.balanceCents||0),0);
 const relatedLabel=(a:Row)=>({customer:"Kunde",device:"Gasgerät",order:"Auftrag",invoice:"Rechnung"} as Record<string,string>)[a.relatedType]||a.relatedType;
 return <div className="customer-profile">
  <button className="text-button customer-back" onClick={closeCustomer}>← Zurück {active==="dashboard"?"zur Übersicht":"zur Kundenliste"}</button>
  <div className="section-head"><div><p className="eyebrow">KERNGAS / KUNDENAKTE</p><h1>{customerName(c.id)}</h1><p className="subtle">Kundennummer {customerNumber(c)} · {c.kind==="business"?"Geschäftskunde":"Privatkunde"}</p></div><div className="actions"><button className="btn ghost" onClick={()=>openEdit("customers",c)}><Edit3 size={16}/> Bearbeiten</button><button className="btn primary" onClick={()=>{openNew("orders");setDraft(d=>({...d,customerId:c.id}));}}><Plus size={18}/> Neuer Auftrag</button></div></div>
  <div className="metric-grid three customer-metrics"><Metric label="Serviceaufträge" value={String(record.orders.length)} icon={<Wrench/>}/><Metric label="Rechnungen" value={String(record.invoices.length)} icon={<Receipt/>}/><Metric label="Offene Forderungen" value={cash(openBalance)} icon={<Euro/>}/></div>
  <section className="panel"><div className="panel-title"><h3>Kontaktdaten</h3></div><div className="customer-info-grid">
   <div><small>Name / Ansprechpartner</small><strong>{c.name||"–"}</strong></div>{c.companyName&&<div><small>Firma</small><strong>{c.companyName}</strong></div>}
   <div><small>Adresse</small><strong>{addressOf(c)||"–"}</strong></div><div><small>Telefon</small><strong>{c.phone?<a href={"tel:"+c.phone.replace(/\s/g,"")}>{c.phone}</a>:"–"}</strong></div><div><small>E-Mail</small><strong>{c.email?<a href={"mailto:"+c.email}>{c.email}</a>:"–"}</strong></div>
   {c.notes&&<div className="customer-notes"><small>Notizen</small><strong>{c.notes}</strong></div>}</div></section>
  <section className="panel"><div className="panel-title"><h3>Serviceaufträge und Arbeitsberichte ({record.orders.length})</h3></div>
   {[...record.orders].sort(sortRecent).map(o=><div className="listline customer-history" key={o.id}><div><strong>{orderNumber(o)}</strong></div><div className="actions"><Badge value={o.status}/><button className="mini" onClick={()=>openEdit("orders",o)}>Öffnen</button><button className="mini" onClick={()=>void downloadPdf("/orders/"+o.id+"/pdf","Arbeitsbericht-"+orderNumber(o)+".pdf")}><Download size={15}/> Bericht PDF</button>{o.status!=="cancelled"&&mailButton("order",o,"E-Mail")}</div></div>)}
   {!record.orders.length&&<p className="subtle">Keine Serviceaufträge vorhanden.</p>}</section>
  <section className="panel"><div className="panel-title"><h3>Rechnungen ({record.invoices.length})</h3><button className="text-button" onClick={()=>newInvoice(record.customer)}><Plus size={16}/> Neue Rechnung</button></div>
   {[...record.invoices].sort(sortRecent).map(i=><div className="listline customer-history" key={i.id}><div><button className="text-button customer-invoice-link" onClick={()=>void openInvoice(i)}>{i.number||"Entwurf #"+i.id}</button><small>{pretty(i.issuedOn||i.createdAt)} · Brutto: {cash(i.grossCents)}{i.status==="issued"?" · Offen: "+cash(i.balanceCents):""}</small></div><div className="actions"><Badge value={i.status}/><button className="mini" onClick={()=>void openInvoice(i)}>Öffnen</button><button className="mini" onClick={()=>void downloadPdf("/invoices/"+i.id+"/pdf","Rechnung-"+(i.number||i.id)+".pdf")}><Download size={15}/> PDF</button>{i.status!=="draft"&&mailButton("invoice",i,"E-Mail")}{canRemind(i)&&mailButton("payment",i,"Zahlung erinnern")}</div></div>)}
   {!record.invoices.length&&<p className="subtle">Keine Rechnungen vorhanden.</p>}</section>
  <div className="dual"><section className="panel"><div className="panel-title"><h3>Gasgeräte ({record.devices.length})</h3></div>{[...record.devices].sort(sortRecent).map(d=><div className="listline customer-history" key={d.id}><div><strong>{d.manufacturer} {d.model}</strong><small>{d.serialNumber?"Seriennummer: "+d.serialNumber+" · ":""}Nächste Wartung: {pretty(d.nextServiceOn)}</small></div><button className="mini" onClick={()=>openEdit("devices",d)}>Öffnen</button></div>)}{!record.devices.length&&<p className="subtle">Keine Gasgeräte vorhanden.</p>}</section>
  <section className="panel"><div className="panel-title"><h3>Wartungsplanung ({record.contracts.length})</h3></div>{[...record.contracts].sort(sortRecent).map(x=><div className="listline customer-history" key={x.id}><div><strong>{x.title}</strong><small>Nächste Überprüfung: {pretty(x.nextDueOn)} · {cash(x.feeGrossCents)}</small></div><div className="actions"><Badge value={x.status}/><button className="mini" onClick={()=>openEdit("contracts",x)}>Öffnen</button>{x.status==="active"&&mailButton("maintenance",x,"Wartung erinnern")}</div></div>)}{!record.contracts.length&&<p className="subtle">Keine Wartungserinnerungen vorhanden.</p>}</section></div>
  <section className="panel"><div className="panel-title"><h3>Zahlungen ({record.payments.length})</h3></div>{[...record.payments].sort(sortRecent).map(p=><div className="listline customer-history" key={p.id}><div><strong>{cash(p.amountCents)} · {({bank:"Überweisung",cash:"Bar",card:"Karte"} as Record<string,string>)[p.method]||p.method}</strong><small>{pretty(p.paidOn)} · {lookup(record.invoices,p.invoiceId)?.number||"Rechnung #"+p.invoiceId}{p.reference?" · "+p.reference:""}</small></div></div>)}{!record.payments.length&&<p className="subtle">Keine Zahlungen vorhanden.</p>}</section>
  <section className="panel"><div className="panel-title"><h3>Dokumente und Bilder ({record.attachments.length})</h3></div>{[...record.attachments].sort(sortRecent).map(a=><div className="listline customer-history" key={a.id}><div><strong>{a.filename}</strong><small>{relatedLabel(a)} · {pretty(a.createdAt)}</small></div><a className="mini" target="_blank" rel="noreferrer" href={"/api/attachments/"+a.id+"/open"}><FileText size={15}/> Anzeigen</a></div>)}{!record.attachments.length&&<p className="subtle">Keine Dokumente vorhanden.</p>}</section>
 <MailHistory key={c.id} customerId={c.id} version={mailVersion}/>
 </div>;}

 function contractReminders(){return ((stats.maintenanceDue||[]) as Row[]).filter(item=>item.source==="contract");}
 function maintenanceRows(){
  const entries=contractReminders();
  return <>{entries.map(item=>{const row=lookup(contracts,item.id);
   return <div className="listline reminder-row" key={item.id}><div><strong>{customerName(item.customerId)} · {item.title}</strong><small>Wartungserinnerung{item.deviceId?" · "+deviceName(item.deviceId):""}</small></div><div className="actions reminder-actions"><span className={item.overdue?"due":"reminder-date"}>{pretty(item.dueOn)}{item.overdue&&<small className="overdue-label">Überfällig</small>}</span>{row&&<><button className="mini" onClick={()=>openEdit("contracts",row)}>Öffnen</button>{mailButton("maintenance",row,"Wartung erinnern")}</>}</div></div>;
  })}{!entries.length&&<p className="subtle">{Object.keys(stats).length?"Keine offenen Wartungserinnerungen innerhalb der nächsten 30 Tage.":"Wartungserinnerungen werden geladen oder sind momentan nicht verfügbar."}</p>}</>;
 }
 function receivablesPreview(){const entries=(stats.openInvoices||[]) as Row[];return <div className="panel"><div className="panel-title"><h3>Offene Forderungen</h3><button className="text-button" onClick={()=>navigate("receivables")}>Alle anzeigen <ChevronRight size={15}/></button></div>{entries.slice(0,6).map(i=><div className="listline reminder-row" key={i.id}><div><button className="text-button" onClick={()=>void openInvoice(i)}>{i.number||"Rechnung #"+i.id}</button><small>{customerName(i.customerId)} · {cash(i.balanceCents)}</small></div><div className="actions reminder-actions"><span className={i.overdue?"due":"reminder-date"}>{pretty(i.dueOn)}{i.overdue&&<small className="overdue-label">Überfällig</small>}</span>{canRemind(i)&&mailButton("payment",i,"Zahlung erinnern")}</div></div>)}{!entries.length&&<p className="subtle">Keine offenen Forderungen.</p>}</div>;}
 function dashboard(){if(!Object.keys(stats).length)return <>{customerSearchPanel()}<div className="panel"><h2>Dashboard-Daten nicht verfügbar</h2><p>{loading?"Kennzahlen werden geladen …":error||"Kennzahlen konnten nicht geladen werden."}</p><button className="btn primary" onClick={()=>void refresh()}>Erneut laden</button><button className="btn" onClick={()=>navigate("calendar")}>Terminkalender öffnen</button></div></>;return <><div className="section-head"><div><p className="eyebrow">KERNGAS / COMMAND CENTER</p><h1>Guten Tag!</h1><p className="subtle">Alle wichtigen Betriebskennzahlen auf einen Blick · {dateToday()}</p></div><button className="btn primary" onClick={()=>openNew("customers")}><Plus size={18}/> Neuer Kunde</button></div>
 {customerSearchPanel()}
 <div className="metric-grid"><Metric onClick={()=>navigate("customers")} label="Kunden" value={String(stats.customers||0)} icon={<Users/>}/><Metric onClick={()=>navigate("devices")} label="Gasgeräte" value={String(stats.devices||0)} icon={<Flame/>}/><Metric onClick={()=>navigate("receivables")} label="Offene Forderungen" value={cash(stats.openCents)} icon={<Receipt/>}/><Metric onClick={()=>navigate("contracts")} label="Wartungserinnerungen (30 Tage)" value={String(contractReminders().length)} icon={<CalendarDays/>}/></div>
 <div className="metric-grid"><Metric onClick={()=>navigate("orders")} label="Offene Aufträge" value={String(stats.openOrders??0)}/><Metric onClick={()=>navigate("contracts")} label="Aktive Wartungserinnerungen" value={String(stats.activeContracts??0)}/><Metric onClick={()=>navigate("invoices")} label="Ausgestellte Rechnungen" value={String(stats.invoiceCount??0)}/></div><div className="metric-grid three"><Metric onClick={()=>navigate("accounting")} label="Einnahmen diesen Monat" value={cash(stats.incomeCents)} icon={<Euro/>}/><Metric onClick={()=>navigate("expenses")} label="Bezahlte Ausgaben" value={cash(stats.expenseCents)} icon={<Wallet/>}/><Metric onClick={()=>navigate("accounting")} label="Zahlungssaldo" value={cash(stats.netCashflowCents)} icon={<LayoutDashboard/>}/></div>
 <div className="metric-grid"><Metric onClick={()=>navigate("invoices")} label="Rechnungen diesen Monat (brutto)" value={cash(stats.issuedGrossCents)}/></div><div className="panel"><div className="panel-title"><h3>Termine und Erinnerungen</h3><button className="text-button" onClick={()=>navigate("calendar")}>Kalender öffnen</button></div>{orders.filter(o=>o.scheduledOn&&!["done","cancelled"].includes(o.status)).sort((a,b)=>(String(a.scheduledOn)+String(a.arrivalFrom||"")).localeCompare(String(b.scheduledOn)+String(b.arrivalFrom||""))).slice(0,8).map(o=><div className="listline" key={o.id}><strong>{appointment(o)} · {customerName(o.customerId)} · {o.type}</strong><button className="mini" onClick={()=>openEdit("orders",o)}>Öffnen</button></div>)}</div><div className="dual"><div className="panel"><div className="panel-title"><h3>Letzte Serviceaufträge</h3><button className="text-button" onClick={()=>navigate("orders")}>Alle anzeigen <ChevronRight size={15}/></button></div>{(stats.recentOrders||[]).map((o:Row)=><div className="listline" key={o.id}><div><strong>#{o.id} · {customerName(o.customerId)}</strong><small>{o.type} · {appointment(o)}</small></div><Badge value={o.status}/></div>)}{!stats.recentOrders?.length&&<p className="subtle">Noch keine Einsätze vorhanden.</p>}</div>
 <div className="panel"><div className="panel-title"><h3>Wartungserinnerungen</h3><button className="text-button" onClick={()=>navigate("contracts")}>Wartungsplanung <ChevronRight size={15}/></button></div>{maintenanceRows()}</div></div>{receivablesPreview()}</>;}
 if(user===undefined)return <div className="center-screen"><div className="loader"/><p>KERNGAS wird geladen …</p></div>;
 if(!user)return <div className="login-screen"><div className="login-card"><div className="brand-xl"><img src={logoDataUrl} alt="KERNGAS Gasgeräteservice" style={{width:"100%",maxWidth:260,height:"auto",background:"#fff",borderRadius:5}}/></div><h1>Willkommen zurück</h1><p>Mit deinem Firmenkonto anmelden.</p><form onSubmit={login}><label className="field"><span>E-Mail</span><input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span>Passwort</span><input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<div className="error">{error}</div>}<button disabled={busy} type="submit" className="btn primary full">{busy?"Anmeldung …":"Sicher anmelden"}</button></form><small>KERNGAS · Geschützter Verwaltungsbereich</small></div></div>;
 return <div className="shell">
 {mobile&&<div className="mobile-shade" onClick={()=>setMobile(false)}/>}
 <aside id="app-navigation" className={"sidebar "+(mobile?"opened":"")}><div className="brand"><img src={logoDataUrl} alt="KERNGAS Gasgeräteservice" style={{width:"100%",maxWidth:260,height:"auto",background:"#fff",borderRadius:5}}/></div><p className="nav-caption">VERWALTUNG</p><nav>{nav.map(([key,label,Icon])=><button key={key} className={"nav-item "+(active===key?"current":"")} onClick={()=>navigate(key)}><Icon size={20}/>{label}</button>)}</nav><div className="nav-bottom"><span className="online-dot"/> Verwaltung online <button onClick={logout}><LogOut size={17}/> Abmelden</button></div></aside>
 <div className="app-content"><header className="topbar"><button className="icon-btn mobile-toggle" aria-label="Menü öffnen" aria-expanded={mobile} aria-controls="app-navigation" onClick={()=>setMobile(true)}><Menu size={23}/></button><span className="crumb">KERNGAS <ChevronRight size={14}/> {selectedCustomer?"Kundenakte":nav.find(([k])=>k===active)?.[1]}</span><div className="topright"><span className="topuser"><ShieldCheck size={16}/> Administrator</span><button className="icon-btn" onClick={()=>void refresh()} title="Aktualisieren"><RefreshCw size={18} className={loading?"spinning":""}/></button></div></header>
 <main className="maincontent">{error&&<div role="alert" className="error page-error"><AlertTriangle size={17}/>{error}<button onClick={()=>setError("")}><X size={15}/></button></div>}{notice&&<div role="status" className="success"><Check size={17}/>{notice}</div>}
 {selectedCustomer?customerProfile(selectedCustomer):active==="dashboard"?dashboard():active==="calendar"?calendarView():active==="device-pass"?<AdminDevicePass customers={customers} devices={devices}/>:(active==="invoices"||active==="receivables")?invoiceView():active==="accounting"?accountView():active==="attachments"?documentsView():active==="settings"?settingsView():active==="database"?databaseView():table(active as Kind)}
 <footer className="footer">KERNGAS Service Manager · TypeScript · Render + Supabase <span>Interne Verwaltungssoftware · Vorschauversion</span></footer></main></div>
 {testDelete&&<Modal title="Entwurf endgültig löschen" onClose={()=>{if(!busy)setTestDelete(null);}}><p>Nur nicht ausgestellte Entwürfe ohne Zahlungen oder Dokumente werden gelöscht. Entwurf #{testDelete.id} und seine Positionen werden unwiderruflich entfernt.</p>{error&&<div className="error">{error}</div>}<label className="field"><span>Zur Bestätigung ENTWURF eingeben</span><input value={testConfirmation} onChange={e=>setTestConfirmation(e.target.value)} autoComplete="off"/></label><button className="btn primary" disabled={busy||testConfirmation.trim().toUpperCase()!=="ENTWURF"} onClick={()=>void run(async()=>{await api("/invoices/"+testDelete.id+"/test",{method:"DELETE",body:JSON.stringify({confirmation:"ENTWURF"})});setTestDelete(null);setDetail(null);},"Entwurf gelöscht")}>{busy?"Wird gelöscht …":"Endgültig löschen"}</button></Modal>}
 {mailContext&&<Modal title="E-Mail versenden" onClose={()=>setMailContext(null)}><MailComposer context={mailContext} onSent={()=>setMailVersion(v=>v+1)}/></Modal>}
 {detail&&<Modal title={detail.number||"Rechnungsentwurf"} onClose={()=>setDetail(null)}>{error&&<div className="error">{error}</div>}<img src={logoDataUrl} alt="KERNGAS" style={{width:240,maxWidth:"100%"}}/><p>{customerName(detail.customerId)} · {pretty(detail.issuedOn)} · <Badge value={detail.status}/></p>{lookup(orders,detail.orderId)&&<p>Serviceauftragsnummer: {orderNumber(lookup(orders,detail.orderId)!)}</p>}<div className="table-scroll"><table><thead><tr><th>Leistung</th><th>Menge</th><th>Netto</th></tr></thead><tbody>{detailItems.map(x=><tr key={x.id}><td>{x.description}</td><td>{x.quantityHundredths/100}</td><td>{cash(x.totalCents)}</td></tr>)}</tbody></table></div><p>Netto: {cash(detail.netCents)} · USt.: {cash(detail.vatCents)}</p><h2>Brutto: {cash(detail.grossCents)}</h2><p>Offen: {cash(detail.balanceCents)}</p><div className="actions"><button className="btn primary" onClick={()=>void downloadPdf("/invoices/"+detail.id+"/pdf","Rechnung-"+(detail.number||detail.id)+".pdf")}><Download size={17}/> PDF herunterladen</button>{detail.status!=="draft"&&mailButton("invoice",detail,"E-Mail")}{canRemind(detail)&&mailButton("payment",detail,"Zahlung erinnern")}</div>{detail.status==="draft"&&<><label className="field"><span>Tatsächliches Leistungsdatum *</span><input type="date" required max={dateToday()} value={issueServiceDate} onChange={e=>setIssueServiceDate(e.target.value)}/></label><label className="field"><span>Zahlungsstatus bei Ausstellung</span><select value={issueMethod} onChange={e=>setIssueMethod(e.target.value)}><option value="open">Offen / Rechnung zusenden</option><option value="cash">Bar bezahlt</option><option value="card">Karte bezahlt</option><option value="bank">Überweisung erhalten</option></select></label><button className="btn primary" disabled={busy||!issueServiceDate} onClick={()=>void run(async()=>{await api("/invoices/"+detail.id+"/issue",{method:"POST",body:JSON.stringify({method:issueMethod,serviceDate:issueServiceDate})});setDetail(null);},"Rechnung ausgestellt")}>Rechnung ausstellen</button></>}{detail.status==="issued"&&<button className="btn primary" onClick={()=>{newPayment(detail);setDetail(null);}}>Zahlung erfassen</button>}</Modal>}
 {modal&&<Modal title={modal==="invoice"?"Neue Rechnung":modal==="payment"?"Zahlung erfassen":modal==="upload"?"Dokument hochladen":modal==="contracts"?(editingId?"Wartungserinnerung bearbeiten":"Wartungserinnerung erstellen"):(editingId?"Bearbeiten: ":"Neu: ")+configs[modal].title} onClose={()=>{setModal(null);setError("");}}>
 {error&&<div role="alert" className="error">{error}</div>}
 {modal==="invoice"?<form onSubmit={e=>void makeInvoice(e)}><div className="form-grid"><div className="field wide"><label className="field"><span>Kundennummer oder Auftragsnummer *</span><input aria-label="Kundennummer oder Auftragsnummer" required autoFocus autoComplete="off" placeholder="z. B. K-00008 oder Auftragsnummer" value={draft.orderNumber||""} onChange={e=>{setDraft(d=>({...d,orderNumber:e.target.value,invoiceOrderId:""}));setError("");}}/></label>{invoiceNumberCustomer?<div className="field"><small>Kunde gefunden: {customerNumber(invoiceNumberCustomer)}</small>{invoiceOrderCandidates.length?<label className="field"><span>Serviceauftrag auswählen *</span><select required value={invoiceOrder?.id||""} onChange={e=>{setDraft(d=>({...d,invoiceOrderId:e.target.value}));setError("");}}><option value="">Bitte auswählen</option>{invoiceOrderCandidates.map(o=><option key={o.id} value={o.id}>{orderNumber(o)} · {o.type} · {pretty(o.scheduledOn||o.createdAt)}{invoices.some(i=>i.orderId===o.id&&i.status!=="void")?" · Rechnung vorhanden":""}</option>)}</select></label>:<small>Für diesen Kunden ist kein nicht stornierter Serviceauftrag vorhanden. Bitte zuerst einen Serviceauftrag anlegen.</small>}</div>:invoiceOrderQuery&&!invoiceOrder&&<div aria-live="polite">{invoiceExactOrders.length>1?<small>Die Auftragsnummer ist nicht eindeutig. Bitte den Auftrag in der Auftragsliste prüfen.</small>:invoiceOrderCandidates.length?<><small>Passende Serviceaufträge:</small>{invoiceOrderCandidates.slice(0,8).map(o=><div key={o.id}><button type="button" className="text-button" onClick={()=>{setDraft(d=>({...d,orderNumber:orderNumber(o)}));setError("");}}>{orderNumber(o)} · {customerName(o.customerId)} · {o.type}</button></div>)}</>:<small>Kein Kunde oder Serviceauftrag mit dieser Nummer gefunden.</small>}</div>}</div><label className="field"><span>Kunde (automatisch)</span><input readOnly value={invoiceCustomer?customerName(invoiceCustomer.id):""} placeholder="Wird automatisch übernommen"/></label><label className="field"><span>Serviceauftragsnummer (automatisch)</span><input readOnly value={invoiceOrder?orderNumber(invoiceOrder):""} placeholder="Wird automatisch übernommen"/></label>{invoiceCustomer&&<div className="field wide"><span>Kundenadresse</span><strong>{addressOf(invoiceCustomer)||"–"}</strong></div>}{invoiceExisting.length>0&&<div className="hint field wide"><AlertTriangle size={17}/> Zu diesem Serviceauftrag gibt es bereits eine Rechnung oder einen Entwurf. Bitte prüfen, bevor eine weitere Rechnung ausgestellt wird.</div>}{invoiceOrder&&!invoiceCustomer&&<p className="error">Der Kunde dieses Auftrags konnte nicht geladen werden. Bitte aktualisieren.</p>}<label className="field"><span>Tatsächliches Leistungsdatum *</span><input type="date" required max={dateToday()} value={draft.serviceDate||""} onChange={e=>setDraft(d=>({...d,serviceDate:e.target.value}))}/><small>Datum der erbrachten Leistung, nicht automatisch der geplante Termin.</small></label>{field({key:"notes",label:"Hinweis auf Rechnung",type:"textarea"})}</div><h3>Rechnungspositionen</h3>{missingInvoiceDevice&&<p className="subtle">Kein eindeutiges Gerät gefunden. Bitte die Gerätebezeichnung in der Position selbst ergänzen.</p>}{resolvedInvoiceLines.map((l,i)=><div className="invoice-line" key={i}><input aria-label="Leistung" required value={l.description} placeholder="Leistung" onChange={e=>setInvoiceLines(a=>a.map((v,j)=>j===i?{...v,description:e.target.value,autoDescription:false}:v))}/><input aria-label="Menge" type="number" min=".01" step=".01" required value={l.quantity} onChange={e=>setInvoiceLines(a=>a.map((v,j)=>j===i?{...v,quantity:Number(e.target.value)}:v))}/><input aria-label="Einzelpreis" type="number" min="0" step=".01" required value={l.unitPrice} onChange={e=>setInvoiceLines(a=>a.map((v,j)=>j===i?{...v,unitPrice:Number(e.target.value)}:v))}/><button className="icon-btn" type="button" title="Position entfernen" disabled={invoiceLines.length===1} onClick={()=>setInvoiceLines(a=>a.filter((_,j)=>j!==i))}><X size={17}/></button></div>)}<button className="text-button" type="button" onClick={()=>setInvoiceLines(a=>[...a,{description:"",quantity:1,unitPrice:0}])}><Plus size={16}/> Weitere Position</button><p className="invoice-sum">Netto: {cash(invoiceLines.reduce((s,l)=>s+Math.round(Math.round(Number(l.quantity)*100)*Math.round(Number(l.unitPrice)*100)/100),0))}</p><p className="subtle">Umsatzsteuer und finale Beträge werden beim Ausstellen gemäß den aktuellen Einstellungen berechnet.</p><label className="field"><span>Zahlungsstatus</span><select value={issueMethod} onChange={e=>setIssueMethod(e.target.value)}><option value="open">Offen – Rechnung zusenden</option><option value="cash">Bar bezahlt</option><option value="card">Karte bezahlt</option><option value="bank">Überweisung erhalten</option></select></label><button className="btn primary full" disabled={busy||!invoiceOrder||!invoiceCustomer||missingInvoiceDevice||!draft.serviceDate} type="submit">Rechnung ausstellen und speichern</button></form>
 :modal==="payment"?<form onSubmit={e=>void payInvoice(e)}><p className="subtle">Rechnung {selectedInvoice?.number} · Offen: {cash(selectedInvoice?.balanceCents)}</p><div className="form-grid"><label className="field"><span>Erhaltener Betrag (€)</span><input type="number" min=".01" max={Number(selectedInvoice?.balanceCents||0)/100} step=".01" required value={draft.amountCents} onChange={e=>setDraft(x=>({...x,amountCents:e.target.value}))}/></label>{field({key:"paidOn",label:"Zahlungstag",type:"date",required:true})}{field({key:"method",label:"Zahlungsart",type:"select",options:[["bank","Überweisung"],["card","Karte"],["cash","Bar"]]})}{field({key:"reference",label:"Zahlungsreferenz"})}</div><div className="hint">Barzahlungen können unter die österreichische Registrierkassenpflicht fallen. Dieses Panel ist keine RKSV-Kasse.</div><button className="btn primary full" type="submit" disabled={busy}>Zahlung verbuchen</button></form>
 :modal==="upload"?<form onSubmit={e=>{e.preventDefault();void run(async()=>{if(!uploadFile)throw new Error("Datei auswählen");const form=new FormData();form.append("file",uploadFile);form.append("relatedType",uploadType);form.append("relatedId",uploadRelated);const r=await fetch("/api/attachments",{method:"POST",body:form});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.message||"Upload fehlgeschlagen");}},"Dokument hochgeladen");}}><div className="form-grid"><label className="field"><span>Zuordnen zu</span><select value={uploadType} onChange={e=>{setUploadType(e.target.value);setUploadRelated("");}}>{[["customer","Kunde"],["device","Gerät"],["order","Auftrag"],["invoice","Rechnung"],["expense","Ausgabe"]].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="field"><span>Datensatz</span><select required value={uploadRelated} onChange={e=>setUploadRelated(e.target.value)}><option value="">Bitte wählen</option>{(lists[({customer:"customers",device:"devices",order:"orders",invoice:"invoices",expense:"expenses"} as Record<string,string>)[uploadType]]||[]).map(a=><option key={a.id} value={a.id}>#{a.id} · {a.name||a.manufacturer||a.number||a.supplier||a.type||"Eintrag"}</option>)}</select></label><label className="field wide"><span>Bild / Typenschild / Beleg (max. 8 MB)</span><input type="file" required accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={e=>setUploadFile(e.target.files?.[0]||null)}/></label></div><p className="subtle">Erfordert SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY und einen privaten Storage-Bucket namens kerngas-private.</p><button className="btn primary full" disabled={busy}>Hochladen</button></form>
 :<form onSubmit={e=>void saveEntity(modal,e)}>{signedOrder&&<div className="hint"><ShieldCheck size={18}/> Unterschriebener Arbeitsbericht: Inhalte sind gesperrt. Eine fehlende Unterschrift kann ergänzt und der Auftrag abgeschlossen werden. Für inhaltliche Korrekturen einen separaten Bericht anlegen.</div>}<div className="form-grid">{modal==="orders"&&<div className="hint field wide"><ShieldCheck size={18}/><span><b>Datenschutz beim QR-Gerätepass:</b> Befund, durchgeführte Arbeiten und Material / Bemerkungen können nach Abschluss über einen freigegebenen QR-Code sichtbar sein. Bitte dort nur Gerätedaten erfassen – keine Namen, Adressen, Zugangscodes oder Schlüsselverstecke. Der automatische Filter kann nicht alle privaten Angaben erkennen.</span></div>}{modal==="customers"&&<label className="field wide"><span>Kundennummer</span><input readOnly value={editingId?customerNumber(draft):""} placeholder="Wird beim Speichern automatisch vergeben"/></label>}{configs[modal].fields.map(f=><ReactFragment key={f.key}>{field(f)}{modal==="orders"&&f.key==="deviceId"&&<ServiceMaintenanceOverview key={String(draft.deviceId||"none")} data={serviceMaintenance!} deviceId={lookup(devices,draft.deviceId)&&Number(lookup(devices,draft.deviceId)?.customerId)===Number(draft.customerId)?Number(draft.deviceId):null} onInterval={(id,value)=>setReportInterval({id,interval:stickerInterval(value)})}/>}</ReactFragment>)}</div>{modal==="orders"&&draft.type==="Wartung"&&<div className="hint"><CalendarDays size={18}/>{!draft.deviceId?"Für die automatische Fortschreibung bitte ein gespeichertes Gasgerät auswählen.":draft.scheduledOn&&draft.scheduledOn>dateToday()?"Bei einem Termin in der Zukunft wird die Wartungsfälligkeit nicht automatisch fortgeschrieben.": "Beim erstmaligen Abschluss wird das Termindatum (ohne Termin: heute) als Wartungsdatum verwendet. Die nächste Überprüfung folgt dem eingestellten Wartungsintervall oder 12 Monaten ohne gerätebezogene Wartungsplanung."}</div>}<button className="btn primary full" type="submit" disabled={busy}>{busy?"Speichern …":"Speichern"}</button></form>}
 </Modal>}
 </div>;
}
function Metric({label,value,icon,onClick}:{label:string;value:string;icon?:React.ReactNode;onClick?:()=>void}){const content=<><div className="metric-title">{label}{icon&&<span>{icon}</span>}</div><strong>{value}</strong></>;return onClick?<button type="button" className="metric" style={{textAlign:"left",cursor:"pointer",font:"inherit",color:"inherit"}} onClick={onClick}>{content}</button>:<div className="metric">{content}</div>}
export default App;









