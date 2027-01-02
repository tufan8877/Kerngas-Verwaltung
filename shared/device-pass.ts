import {recordedReportMaintenance,stickerNextDate} from "./maintenance-sticker";
import {z} from "zod";
import {validServiceDate} from "./document-guards";
// Public DTO: never use an entire customer, device, order or PDF object here.
export const passTokenPattern=/^[A-Za-z0-9_-]{32}$/;
const label=z.string().trim().min(1).max(120).regex(/^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ._+/'()\-–®]+$/,"Nur Hersteller bzw. Modell, keine persönlichen Angaben.");
export const publicDeviceSchema=z.object({manufacturer:label,model:label.or(z.literal("")),year:z.number().int().min(1900).max(2200).nullable(),powerKw:z.number().finite().positive().max(10000).nullable()}).strict();
export type PublicDevice=z.infer<typeof publicDeviceSchema>;
export const parts=["Zündelektrode","Überwachungselektrode","Zündkabel","Dichtung","Brenner","Wärmetauscher","Ausdehnungsgefäß","Umwälzpumpe","Sicherheitsventil","NTC-Fühler","Temperaturfühler","Gasarmatur","Gebläse","Drucksensor","Wasserschalter","Durchflusssensor","Umschaltventil","Kondensatsiphon","Steuerplatine","Zündtransformator","Filter"] as const;
export const additionalWorks=["Fehlerdiagnose","Reinigung","Wartung","Dichtheitskontrolle","Funktionsprüfung","Abgasmessung","Bauteilwechsel","Störungsbehebung","Anlagendruck geprüft","Einstellungen geprüft","Nachkontrolle"] as const;
// Legacy separately reviewed entries remain readable; new history is derived directly from reports.
const privatePattern=/(?:\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|https?:\/\/|\bwww\.|\b(?:kundennummer|kundenname|adresse|telefonnummer|e-mail|iban|unterschrift)\s*[:=]|(?:\+43|0043)\s*[\d ()/-]{7,}|\b0(?:650|660|664|676|677|680|681|688|699)\s*[\d /-]{6,}|\b[A-Z]{2}\d{2}(?:\s?\d){11,}|\b(?:Herr|Frau)\s+[A-ZÄÖÜ][a-zäöüß]+)/i;
const technicalText=z.string().trim().max(1200).refine(v=>!privatePattern.test(v),"Bitte nur technische Angaben ohne Kontaktdaten oder personenbezogene Informationen eingeben.");
export const supplementSchema=z.object({parts:z.array(z.enum(parts)).max(parts.length),works:z.array(z.enum(additionalWorks)).max(additionalWorks.length),material:technicalText.optional(),remarks:technicalText.optional(),performedOn:z.string().refine(validServiceDate).optional()}).strict();
const normalize=(value:unknown)=>String(value??"").toLocaleLowerCase("de-AT").normalize("NFKC").replace(/[^a-z0-9äöüßà-öø-ÿ]/g,"");
export function hasKnownCustomerData(value:unknown,customer:Record<string,unknown>){
 const text=normalize(value);const words=String(value??"").toLocaleLowerCase("de-AT").normalize("NFKC").split(/[^a-z0-9äöüßà-öø-ÿ]+/);
 const full=[customer.name,customer.company_name,customer.street,customer.email,customer.phone,customer.technician,customer.serial_number,customer.order_number,String(customer.street??"").replace(/\s+\d.*$/,"" )];
 const names=[customer.name,customer.technician,customer.company_name].filter(Boolean).join(" ").split(/[^A-Za-zÀ-ÖØ-öø-ÿäöüß]+/).map(normalize).filter(n=>n.length>=2&&!['gmbh','firma','kunde','kunden','privat','test','demo','techniker','service','kerngas'].includes(n));
 return full.some(v=>{const key=normalize(v);return key.length>=5&&text.includes(key);})||names.some(n=>words.includes(n));
}

export type Supplement=z.infer<typeof supplementSchema>;
export const serviceTypes=["Wartung","Reparatur","Störung","Überprüfung","Sonstiges"] as const;
// Only exact, fixed checklist labels and fixed responses from the service report are public.
// Raw report objects, signatures and customer information are NEVER returned.
export const checklistLabels=["Sicherheitsventil (SV)","Abgasrohr","Ausdehnungsgefäß (AG)","Gasanschluss","Gasarmatur (Dichtheitskontrolle)","Heizungsseitige Anschlüsse","Wasserseitige Anschlüsse","Abgaswächter (Funktionsprüfung)","Kohlenmonoxidmelder (CO-Melder)","Strömungssicherung","Abgasklappen und Sperrschaltungen","Gasführende Geräteteile","Geräteabsperreinrichtung","Abgasführung bis zur Kamineinmündung (Sichtkontrolle)","Zündeinrichtung","Flammenüberwachung","Heizungsumwälzpumpe","Brennerfunktion","Temperaturregelung","Raumthermostat","Heizungsanlagendruck","Warmwasserbereitung","Heizbetrieb","NTC-Fühler","Elektrische Leitungen / Kabelbaum (Sichtprüfung)","Vorlaufthermostat","Wärmetauscher (Sichtprüfung)","Kondensatablauf und -behälter","Warmwasser-Probebetrieb","Heizungs-Probebetrieb","Abgasführung bis zur Kamineinmündung gereinigt","Zünd- und Hauptbrenner gereinigt","Wärmetauscher und Lamellen gereinigt","Kondensatablauf und -behälter gereinigt","Heizungsanlage nachgefüllt","Gasmenge bei Bedarf nachjustiert","Verschleißteile ausgetauscht (Details unter Material / Hinweise)","Gerät und Verkleidung gereinigt","Abgaskontrollmessung","Abschließende Funktionsüberprüfung","Einstellungen bei Bedarf angepasst","Warmwasser-Probebetrieb nach Wartung","Heizungs-Probebetrieb nach Wartung","Anlagenbetreiber über Arbeiten / Mängel informiert"] as const;
const resultLabels=["durchgeführt","nicht durchgeführt","nicht erforderlich","nicht zutreffend","in Ordnung","auffällig","optisch in Ordnung","optisch auffällig","dicht","undicht","nicht geprüft","defekt","vorhanden","nicht vorhanden – dem Kunden empfohlen","nicht vorhanden – Empfehlung ausstehend"] as const;
const sectionHeadings=new Set(["Sicherheits- und Dichtheitskontrolle:","Funktionsüberprüfung:","Probebetrieb vor der Wartung:","Wartungsarbeiten:","Abschlusskontrolle:","Messwerte – Gasarmaturdruck:","Weitere Messwerte / Anlagendaten:"]);
export function safeChecklist(text:unknown){
 if(typeof text!=="string"||!text.startsWith("Technische Überprüfung – Gerät: "))return [];
 const result=new Map<string,string>();let section=false;
 for(const line of text.split("\n").slice(1)){
  if(/^\s*$/.test(line))continue;
  if(sectionHeadings.has(line)){section=true;continue;}
  // Stop permanently as soon as the unstructured part or an unknown section starts.
  if(!line.startsWith("- "))break;
  if(!section)break;
  for(const name of checklistLabels){const prefix="- "+name+" – ";if(line.startsWith(prefix)){const value=line.slice(prefix.length);if((resultLabels as readonly string[]).includes(value)&&!result.has(name))result.set(name,value);break;}}
 }
 return Array.from(result.entries()).map(([label,result])=>({label,result}));
}
export function safeSupplement(value:unknown):Supplement{const p=supplementSchema.safeParse(value);return p.success?{parts:Array.from(new Set(p.data.parts)),works:Array.from(new Set(p.data.works)),...(p.data.material?{material:p.data.material}:{}),...(p.data.remarks?{remarks:p.data.remarks}:{}),...(p.data.performedOn?{performedOn:p.data.performedOn}:{})}:{parts:[],works:[]};}
// These are the specifically designated technical fields of the service report,
 // not the contact/order description, internal notes, or original report. Preserve
 // the technician's wording, including unfamiliar part names and article codes.
 // Only suppress lines with concrete indications of personal or commercial data.
const personalLine=/(?:\b(?:kundennummer|kundenname|kontaktperson|ansprechpartner|ansprechpartnerin|telefon(?:nummer)?|handy(?:nummer)?|anschrift|adresse|e-mail|email|iban|bic|unterschrift|seriennummer|auftragsnummer|rechnungsnummer|bankverbindung|geburtsdatum)\b|\b(?:Herr|Frau|Familie)\s+\S+|\b(?:[A-Za-zÀ-ÖØ-öø-ÿ.-]+(?:straße|strasse|gasse|platz|weg|allee)|(?:Stiege|Tür|Top|Wohnung))\s*\d+|\b(?:[A-Z]{2}\d{2})(?:[ -]?\d){11,}|(?:\+\d{1,3}|00\d{2,3})[ /()-]*\d(?:[ /()-]*\d){6,}|\b0\d{2,5}[ /()-]+\d(?:[ /()-]*\d){5,}|\bK-\d+|\b(?:rechnung|zahlung|preis|kosten|bezahlt)\s*[:=]|€|@|https?:\/\/|\bwww\.)/i;
const potentialName=/(?:\b(?:bei|an|mit|von|für|durch|laut|getauscht|gewechselt|erneuert|informiert)\s+[A-ZÄÖÜ][a-zäöüß-]{2,}\s+[A-ZÄÖÜ][a-zäöüß-]{2,}(?=[.,;]|$))/;
// Building/access information is not part of appliance service history. Avoid a technical
// vocabulary whitelist: ordinary repair terminology, part numbers and fault codes stay intact.
const accessCredential=/(?:\b(?:haus(?:tür|tuer)?|wohnung(?:s)?(?:tür|tuer)?|tür|tuer|tor|lift|eingang(?:s)?|zugang(?:s)?|zutritt(?:s)?|alarm|garagen?|schlüssel|schluessel|tresor|schloss|briefkasten|klingel)[ -]*(?:code|pin|passwort|kennwort|kombination)\b|\b(?:passwort|kennwort|passcode|zugangsdaten|türöffnungscode|tueröffnungscode|türöffnercode|tueröffnercode|codewort)\b|\bpin\s*[:=]\s*\S|\bcode\s*[:=]\s*\d{3,}\b|\b(?:pin|code)\s+\d{3,}\b|\bcode\s+(?:für|fuer|zur|zum|vom|bei)\s+(?:die |den |das )?(?:haustür|haustuer|tür|tuer|haus|zugang|eingang|schlüsselbox|schluesselbox|tresor|garage|alarm)\b)/i;
const accessLocation=/(?:\b(?:briefkasten|fußmatte|fussmatte|schlüssel(?:box|tresor|safe|depot|versteck|übergabe|uebergabe)|schluessel(?:box|tresor|safe|depot|versteck|übergabe|uebergabe))\b|\b(?:haus|wohnungs|tür|tuer)?schl(?:ü|ue)ssel\b.{0,90}\b(?:liegt|befindet|hinterlegt|deponiert|versteckt|hängt|haengt|steckt|abholen|holen|abgegeben|abgelegt|übergeben|uebergeben|bei(?:m)?|unter|neben|im|in der|zu finden|erhältlich)\b|\b(?:holt|hole|abholen|hinterlegt|versteckt|deponiert|übergibt|uebergibt|bringt|abgegeben|abgelegt)\b.{0,80}\b(?:haus|wohnungs|tür|tuer)?schl(?:ü|ue)ssel\b|\b(?:haus|wohnungs|tür|tuer)?schl(?:ü|ue)ssel\s*[:=]|\b(?:haustür|haustuer|wohnungstür|wohnungstuer|eingang|haustor|wohnung)\b.{0,45}\b(?:unversperrt|ungesperrt|offen lassen|nicht versperren|nicht absperren|nicht abgeschlossen|nicht verriegelt)\b|\b(?:zugang|zutritt)\s+(?:über|ueber|durch|via|bei|mit)\b)/i;
const unfinishedAccess=/(?:\b(?:pin|passwort|kennwort|passcode|zugangsdaten|schl(?:ü|ue)ssel|zugang|zutritt|schl(?:ü|ue)sselbox|(?:haus(?:tür|tuer)?|wohnung(?:s)?(?:tür|tuer)?|tür|tuer|tor|lift|eingang(?:s)?|zugang(?:s)?|zutritt(?:s)?|alarm|garagen?|schlüssel|schluessel|tresor|schloss|briefkasten|klingel)[ -]*(?:code|pin|passwort|kennwort|kombination))\s*[:=]\s*$|\b(?:schl(?:ü|ue)ssel|zugang|zutritt)\b.{0,45}\b(?:liegt|befindet|hinterlegt|deponiert|versteckt)\s*$)/i;
export function automaticTechnicalText(value:unknown,customer:Record<string,unknown>):string|undefined{
 if(typeof value!=="string")return undefined;
 // Keep original punctuation, line breaks, unfamiliar technical words and spelling.
 // Avoid silently suppressing material on the basis of a vocabulary or length list.
 const lines=value.replace(/\r\n?/g,"\n").split("\n");
 let skipAccessContinuation=false;
 const visible=lines.filter(line=>{
  const normalized=line.normalize("NFKC");
  if(skipAccessContinuation&&normalized.trim()){
   skipAccessContinuation=false;
   // An access label on its own can introduce a code or location on the next line.
   return false;
  }
  if(accessCredential.test(normalized)||accessLocation.test(normalized)||unfinishedAccess.test(normalized)){
   skipAccessContinuation=unfinishedAccess.test(normalized);
   return false;
  }
  if(privatePattern.test(normalized)||personalLine.test(normalized)||potentialName.test(normalized)||hasKnownCustomerData(normalized,customer))return false;
  return true;
 }).join("\n").replace(/\n{3,}/g,"\n\n").trim();
 return visible||undefined;
}
const remarkSections=new Set(["Mängel / Beanstandungen:","Weitere Arbeiten / Hinweise:","Ergänzende Beurteilung / Maßnahmen:"]);
const reportHeadings=new Set([...Array.from(sectionHeadings),...Array.from(remarkSections),"Abschließende Beurteilung:"]);
export function reportRemarks(work:string|null){
 if(!work)return [];
 if(!work.startsWith("Technische Überprüfung – Gerät: "))return [work];
 const result:string[]=[];let active=false;
 for(const line of work.split(/\r?\n/).slice(1)){
  if(reportHeadings.has(line.trim())){active=remarkSections.has(line.trim());continue;}
  if(active)result.push(line);
 }
 return result;
}
// Copy only the exact, structured equipment measurements from a saved report.
 // No numeric values are invented, evaluated, or extracted from private free text.
 // The household gas meter reading is not an appliance measurement and stays internal.
export type PublicMeasurement={label:string;value:string};
export function safeMeasurements(text:unknown):PublicMeasurement[]{
 if(typeof text!=="string"||!text.startsWith("Technische Überprüfung – Gerät: "))return [];
 const pressure=new Map<string,string>(),extra=new Map<string,string>();
 let section:Map<string,string>|null=null;
 for(const raw of text.split(/\r?\n/).slice(1)){
  const line=raw.trim();
  if(!line)continue;
  // Never interpret lines in the free-text report sections as structured measurements.
  if(remarkSections.has(line)||line==="Abschließende Beurteilung:")break;
  if(line==="Messwerte – Gasarmaturdruck:"){section=pressure;continue;}
  if(line==="Weitere Messwerte / Anlagendaten:"){section=extra;continue;}
  if(sectionHeadings.has(line)){section=null;continue;}
  if(!line.startsWith("- "))break;
  if(!section)continue;
  const m=/^- ([^–]+) – (.+)$/.exec(line);
  if(m&&!section.has(m[1]))section.set(m[1],m[2]);
 }
 const result:PublicMeasurement[]=[];
 const status=pressure.get("Messstatus");
 if(status==="gemessen"||status==="nicht gemessen"||status==="nicht erfasst")result.push({label:"Gasarmaturdruck – Messstatus",value:status});
 const addNumber=(fields:Map<string,string>,label:string,unit:"mbar"|"bar"|"l/min")=>{
  const original=fields.get(label)||"";
  const suffix=" "+unit;if(!original.endsWith(suffix))return;
  const number=original.slice(0,-suffix.length).trim();
  if(/^[+-]?\d{1,8}(?:[.,]\d{1,8})?$/.test(number)&&Number.isFinite(Number(number.replace(",","."))))result.push({label,value:number+suffix});
 };
 if(status==="gemessen"){addNumber(pressure,"Ruhedruck","mbar");addNumber(pressure,"Fließdruck","mbar");}
 addNumber(extra,"Gemessene Gasmenge","l/min");
 addNumber(extra,"Heizungsanlagendruck","bar");
 const flue=extra.get("Letzte Abgasmessung");
 if(flue){
  const german=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(flue);
  const iso=german?german[3]+"-"+german[2].padStart(2,"0")+"-"+german[1].padStart(2,"0"):flue;
  if(validServiceDate(iso))result.push({label:"Letzte Abgasmessung",value:iso.split("-").reverse().join(".")});
 }
 return result;
}
export type PublicMaintenance={lastOn:string|null;nextOn:string|null;reportedNextOn?:string};
export function projectMaintenance(device:{lastOn?:unknown;nextOn?:unknown;contractDueOn?:unknown},history:PublicServiceEntry[],today:string):PublicMaintenance{
 const validPast=(value:unknown):value is string=>typeof value==="string"&&validServiceDate(value)&&value<=today;
 const lastOn=[device.lastOn,...history.filter(e=>e.type==="Wartung").map(e=>e.date),...history.map(e=>e.reportedMaintenance?.lastOn)].filter(validPast).sort().pop()||null;
 // A stored next date is authoritative; never invent an interval or publish a customer-wide reminder.
 const validNext=(value:unknown):value is string=>typeof value==="string"&&validServiceDate(value)&&(!lastOn||value>lastOn);
 const recordedNext=[device.nextOn,device.contractDueOn].filter(validNext).sort()[0]||null;
 // History arrives newest first. Take the next date explicitly documented in the latest
 // completed report containing one, even if its last maintenance field is missing or differs
 // from the device's independently stored last-service date. Never substitute a calculation.
 const reportedNext=history.map(e=>stickerNextDate(e.reportedMaintenance?.nextOn)).find(Boolean)||null;
 return {lastOn,nextOn:reportedNext||recordedNext,...(reportedNext?{reportedNextOn:reportedNext}:{})};
}
export type OrderProjectionInput={id:number;type:string;status:string;scheduledOn:string|null;createdOn:string;workDone:string|null;materialNotes?:string|null;findings?:string|null;privacyContext?:Record<string,unknown>};
export type PublicServiceEntry={date:string|null;recordedDate:string|null;type:typeof serviceTypes[number];checks:{label:string;result:string}[];parts:Supplement["parts"];works:Supplement["works"];material?:string;remarks?:string;measurements?:PublicMeasurement[];reportedMaintenance?:{lastOn:string|null;nextOn:string|null}};
export function projectService(order:OrderProjectionInput,supplement:unknown,today:string):PublicServiceEntry|null{
 if(order.status!=="done")return null;
 const {performedOn,parts,works,material:legacyMaterial,remarks:legacyRemarks}=safeSupplement(supplement);
 const date=performedOn&&performedOn<=today?performedOn:validServiceDate(order.scheduledOn)&&order.scheduledOn!<=today?order.scheduledOn:null;
 const recordedDate=!date&&validServiceDate(order.createdOn)&&order.createdOn<=today?order.createdOn:null;
 const type=serviceTypes.find(t=>t===order.type)||"Sonstiges";
 const context=order.privacyContext;
 const material=context?automaticTechnicalText(order.materialNotes||legacyMaterial,context):legacyMaterial;
 const sourceRemarks=[order.findings,...reportRemarks(order.workDone)].filter(Boolean).join("\n");
 const remarks=context?automaticTechnicalText(sourceRemarks||legacyRemarks,context):legacyRemarks;
 const measurements=safeMeasurements(order.workDone);
 const reported=recordedReportMaintenance(order.workDone);
 // A future "last maintenance" is not a recorded historical service.
 const reportedMaintenance={lastOn:reported.lastOn&&reported.lastOn<=today?reported.lastOn:null,nextOn:reported.lastOn&&reported.lastOn>today?null:reported.nextOn};
 if(reportedMaintenance.lastOn)measurements.push({label:"Letzte Wartung",value:reportedMaintenance.lastOn.split("-").reverse().join(".")});
 if(reportedMaintenance.nextOn)measurements.push({label:"Nächste Wartung",value:reportedMaintenance.nextOn.split("-").reverse().join(".")});
 return {date,recordedDate,type,checks:safeChecklist(order.workDone),parts,works,...(measurements.length?{measurements}:{}),...(material?{material}:{}),...(remarks?{remarks}:{}),...(reportedMaintenance.lastOn||reportedMaintenance.nextOn?{reportedMaintenance}:{})};
}
export type PublicPass={device:PublicDevice;history:PublicServiceEntry[];maintenance:PublicMaintenance};
