import {z} from "zod";
import {validServiceDate} from "./document-guards";
// Public DTO: never use an entire customer, device, order or PDF object here.
export const passTokenPattern=/^[A-Za-z0-9_-]{32}$/;
const label=z.string().trim().min(1).max(120).regex(/^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ._+/'()\-–®]+$/,"Nur Hersteller bzw. Modell, keine persönlichen Angaben.");
export const publicDeviceSchema=z.object({manufacturer:label,model:label.or(z.literal("")),year:z.number().int().min(1900).max(2200).nullable(),powerKw:z.number().finite().positive().max(10000).nullable()}).strict();
export type PublicDevice=z.infer<typeof publicDeviceSchema>;
export const parts=["Zündelektrode","Überwachungselektrode","Zündkabel","Dichtung","Brenner","Wärmetauscher","Ausdehnungsgefäß","Umwälzpumpe","Sicherheitsventil","NTC-Fühler","Temperaturfühler","Gasarmatur","Gebläse","Drucksensor","Wasserschalter","Durchflusssensor","Umschaltventil","Kondensatsiphon","Steuerplatine","Zündtransformator","Filter"] as const;
export const additionalWorks=["Fehlerdiagnose","Reinigung","Wartung","Dichtheitskontrolle","Funktionsprüfung","Abgasmessung","Bauteilwechsel","Störungsbehebung","Anlagendruck geprüft","Einstellungen geprüft","Nachkontrolle"] as const;
export const supplementSchema=z.object({parts:z.array(z.enum(parts)).max(parts.length),works:z.array(z.enum(additionalWorks)).max(additionalWorks.length)}).strict();
export type Supplement=z.infer<typeof supplementSchema>;
export const serviceTypes=["Wartung","Reparatur","Störung","Überprüfung","Sonstiges"] as const;
// Only exact, fixed checklist labels and fixed responses from the service report are public.
// Raw notes, defect descriptions, material text, signatures and customer information are NEVER returned.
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
export function safeSupplement(value:unknown):Supplement{const p=supplementSchema.safeParse(value);return p.success?{parts:Array.from(new Set(p.data.parts)),works:Array.from(new Set(p.data.works))}:{parts:[],works:[]};}
export type OrderProjectionInput={id:number;type:string;status:string;scheduledOn:string|null;createdOn:string;workDone:string|null};
export type PublicServiceEntry={date:string|null;recordedDate:string|null;type:typeof serviceTypes[number];checks:{label:string;result:string}[];parts:Supplement["parts"];works:Supplement["works"]};
export function projectService(order:OrderProjectionInput,supplement:unknown,today:string):PublicServiceEntry|null{
 if(order.status!=="done")return null;
 const date=validServiceDate(order.scheduledOn)&&order.scheduledOn!<=today?order.scheduledOn:null;
 const recordedDate=!date&&validServiceDate(order.createdOn)&&order.createdOn<=today?order.createdOn:null;
 const type=serviceTypes.find(t=>t===order.type)||"Sonstiges";
 return {date,recordedDate,type,checks:safeChecklist(order.workDone),...safeSupplement(supplement)};
}
export type PublicPass={device:PublicDevice;history:PublicServiceEntry[]};
