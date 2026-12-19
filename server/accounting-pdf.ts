import {PDFDocument,StandardFonts,rgb,type PDFFont} from "pdf-lib";
import {logoBase64} from "../shared/kerngas-logo";
import type {AccountingReport} from "./accounting-report";
export type ReportSection="all"|"journal"|"invoices"|"expenses";
export type DocumentResult={label:string;status:string};
const money=(n:number)=>(n/100).toFixed(2).replace(".",",")+" EUR";
const method=(s:string)=>({cash:"Bar",card:"Karte",bank:"Überweisung"}[s]||s);
const status=(s:string)=>({issued:"Offen",paid:"Bezahlt",void:"Storniert"}[s]||s);
const tax=(s:string)=>({small_business:"Kleinunternehmer",regular:"Regelbesteuerung",unset:"Ungeklärt"}[s]||s);
export async function makeAccountingPdf(a:AccountingReport,company:{companyName:string;address:string},section:ReportSection="all",docs:DocumentResult[]=[],reservePercent?:number){
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const logo=await pdf.embedJpg(logoBase64),navy=rgb(.045,.13,.23),grey=rgb(.4,.45,.5);
 let page=pdf.addPage([595,842]),y=0;
 const safe=(s:unknown,f:PDFFont)=>Array.from(String(s??"").replace(/\s+/g," ")).map(c=>{try{f.encodeText(c);return c;}catch{return "?";}}).join("");
 const draw=(s:unknown,x:number,at:number,f=font,size=10,color=navy)=>page.drawText(safe(s,f),{x,y:at,font:f,size,color});
 const wrap=(v:unknown,width:number,f=font,size=10)=>{
  const words=safe(v,f).split(" "),result:string[]=[];let line="";
  for(const word of words){
   if(line&&f.widthOfTextAtSize(line+" "+word,size)>width){result.push(line);line="";}
   for(const c of word){if(f.widthOfTextAtSize(line+c,size)>width){result.push(line);line="";}line+=c;}
   if(line)line+=" ";
  }
  if(line.trim())result.push(line.trim());return result.length?result:[""];
 };
 const title=section==="all"?"Buchhaltungsbericht":section==="journal"?"Buchungsjournal":section==="invoices"?"Rechnungsübersicht":"Ausgabenübersicht";
 function header(){const dim=logo.scale(Math.min(175/logo.width,42/logo.height));page.drawImage(logo,{x:32,y:790,width:dim.width,height:dim.height});draw(title+" | "+a.key,32,763,bold,19);draw("Erstellt: "+new Date().toLocaleDateString("de-AT",{timeZone:"Europe/Vienna"}),32,744,font,9,grey);y=722;}
 function next(){page=pdf.addPage([595,842]);header();}
 function space(h:number){if(y-h<55)next();}
 function paragraph(v:unknown){for(const line of wrap(v,531)){space(16);draw(line,32,y);y-=15;}y-=5;}
 function heading(t:string){space(34);y-=8;draw(t,32,y,bold,13);y-=22;}
 function table(headers:string[],widths:number[],rows:unknown[][]){
  const tableHeader=()=>{page.drawRectangle({x:32,y:y-5,width:531,height:20,color:navy});let x=36;headers.forEach((h,i)=>{draw(h,x,y,bold,9,rgb(1,1,1));x+=widths[i];});y-=21;};
  space(42);tableHeader();
  if(!rows.length){paragraph("Keine Einträge im ausgewählten Zeitraum.");return;}
  for(const row of rows){const cells=row.map((v,i)=>wrap(v,widths[i]-9,font,9));const h=Math.max(...cells.map(c=>c.length))*12+8;
   if(y-h<55){next();tableHeader();}
   let x=36;cells.forEach((cell,i)=>{cell.forEach((line,j)=>draw(line,x,y-j*12,font,9));x+=widths[i];});
   y-=h;page.drawLine({start:{x:32,y:y+5},end:{x:563,y:y+5},thickness:.4,color:rgb(.86,.88,.90)});
  }y-=8;
 }
 header();paragraph(company.companyName);paragraph(company.address);
 paragraph("Zahlungen nach Zahlungsdatum; Rechnungen und Ausgaben nach Beleg- oder Zahlungsdatum. Offene Beträge und Status entsprechen dem aktuellen Erfassungsstand, nicht einem historischen Stichtag.");
 if(section==="all"||section==="journal"){
  heading("Zahlungsübersicht");
  table(["Einnahmen","Bezahlte Ausgaben","Zahlungssaldo"],[177,177,177],[[money(a.incomeCents),money(a.expenseCents),money(a.cashflowCents)]]);
  if(reservePercent!==undefined)paragraph("Frei geplante Rücklage ("+reservePercent+" % des positiven Zahlungssaldos): "+money(Math.round(Math.max(0,a.cashflowCents)*reservePercent/100))+". Keine Steuer- oder SVS-Berechnung.");
  heading("Monatsübersicht");table(["Monat","Einnahmen","Ausgaben","Saldo"],[90,147,147,147],a.months.map(m=>[String(m.month).padStart(2,"0")+"/"+a.year,money(m.incomeCents),money(m.expenseCents),money(m.cashflowCents)]));
  heading("Zahlungsarten");table(["Zahlungsart","Einnahmen","Ausgaben"],[177,177,177],a.methods.map(m=>[method(m.method),money(m.incomeCents),money(m.expenseCents)]));
  heading("Buchungsjournal");table(["Datum","Art / Referenz","Beschreibung","Zahlungsart","Betrag"],[70,114,200,76,71],a.entries.map(e=>[e.date,e.type+" "+e.reference,e.description,method(e.method),money(e.amountCents)]));
 }
 if(section==="all"||section==="invoices"){
  heading("Rechnungen");paragraph("Ausgestellter Betrag im Zeitraum (ohne Storno): "+money(a.issuedGrossCents)+" | Offene Beträge der enthaltenen Rechnungen: "+money(a.openCents));
  table(["Datum / Nr.","Kunde","Status / Steuer","USt.","Gesamt","Offen"],[100,123,98,60,75,75],a.invoiceRows.map(i=>[[i.issuedOn,i.number].filter(Boolean).join(" "),i.customer,status(i.status)+" / "+tax(i.taxMode),money(i.vatCents),money(i.grossCents),money(i.balanceCents)]));
 }
 if(section==="all"||section==="expenses"){
  heading("Ausgaben nach Kategorie (bezahlt)");table(["Kategorie","Betrag"],[380,151],a.categories.map(c=>[c.category,money(c.amountCents)]));
  heading("Ausgabenbelege");paragraph("Noch unbezahlte Ausgaben der Auswahl: "+money(a.unpaidExpensesCents));
  table(["Beleg / Datum","Lieferant / Beschreibung","Kategorie","Bezahlt am","USt.*","Brutto"],[88,143,89,75,61,75],a.expenseRows.map(e=>["#"+e.id+" "+e.issuedOn,e.supplier+" / "+e.description,e.category,e.paidOn||"Offen",money(e.vatCents),money(e.grossCents)]));
  paragraph("* Erfasste enthaltene Umsatzsteuer; kein bestätigter Vorsteuerabzug.");
 }
 if(section==="all"){heading("Belegverzeichnis");table(["Zuordnung","Datei","Exportstatus"],[110,220,201],a.documents.map(d=>[(d.relatedType==="expense"?"Ausgabe":"Rechnung")+" #"+d.relatedId,d.filename,docs.find(x=>x.label==="Beleg #"+d.id)?.status||"Nicht im Übersichtsbericht enthalten"]));}
 if(docs.length){heading("Exportprotokoll");table(["Referenz","Status"],[180,351],docs.map(d=>[d.label,d.status]));}
 heading("Hinweise");paragraph("Zahlungsübersicht, keine fertige Einnahmen-Ausgaben-Rechnung oder Steuererklärung. Abschreibungen, Privatanteile, Umsatzsteuer, SVS und steuerliche Abgrenzungen sind fachlich zu prüfen. Originalbelege weiterhin aufbewahren. Nicht erfasste Belege sind nicht enthalten.");
 pdf.getPages().forEach((p,i)=>{page=p;draw("KERNGAS | Buchhaltung",32,26,font,8,grey);draw("Seite "+(i+1)+" / "+pdf.getPageCount(),492,26,font,8,grey);});
 return pdf.save();
}
