import {customerNumber,customerAddress} from "../shared/customer-number";
import {logoBase64} from "../shared/kerngas-logo";
import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage} from "pdf-lib";
import type {Request,Response} from "express";
const navy=rgb(.045,.13,.23),red=rgb(.90,.13,.20),grey=rgb(.39,.45,.52);
const clean=(s:unknown)=>String(s??"").replace(/[\r\n\t]/g," ").replace(/[^\u0020-\u00ff\u2013]/g,"").slice(0,2000);
function euro(cents:number){return (cents/100).toFixed(2).replace(".",",")+" EUR"}
function lines(s:string,max=85){const words=clean(s).split(/\s+/),out:string[]=[];let l="";for(const w of words){if((l+" "+w).length>max){if(l)out.push(l);l=w;}else l+=(l?" ":"")+w;}if(l)out.push(l);return out.length?out:[""];}
function txt(p:PDFPage,t:unknown,x:number,y:number,font:PDFFont,size=10,color=navy){const safe=Array.from(clean(t)).map(c=>{try{font.encodeText(c);return c;}catch{return "?";}}).join("");p.drawText(safe,{x,y,size,font,color});}
function readSnapshot(value:any):Record<string,any>{try{const v=typeof value==="string"?JSON.parse(value):value;return v&&typeof v==="object"?v:{};}catch{return {};}}
async function base(){
 const pdf=await PDFDocument.create();const p=pdf.addPage([595,842]);const font=await pdf.embedFont(StandardFonts.Helvetica);const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const logo=await pdf.embedJpg(logoBase64); const drawLogo=(page:PDFPage)=>{const dim=logo.scale(Math.min(210/logo.width,48/logo.height));page.drawImage(logo,{x:30,y:790,width:dim.width,height:dim.height});};drawLogo(p);
 return {pdf,p,font,bold,drawLogo};
}
export async function makeInvoicePdf(invoice:any,items:any[],customer:any,_company:any,serviceDate?:string|null,paymentRows:{method:string;amountCents:number}[]=[]){
 const {pdf,font,bold,drawLogo}=await base();
 let p=pdf.getPages()[0];
 const isTest=invoice.isTest===true;
 txt(p,isTest?"TESTRECHNUNG":invoice.status==="draft"?"ENTWURF - KEINE RECHNUNG":"RECHNUNG",32,769,bold,22);
 if(invoice.status==="void")txt(p,"STORNIERT",370,770,bold,19,red);
 if(isTest)txt(p,"NICHT BEZAHLEN",344,787,bold,12,red);
 txt(p,"Rechnungsnummer: "+invoice.number,32,742,bold,11);
 txt(p,"Rechnungsdatum: "+(invoice.issuedOn||""),32,722,font);
 const methods=Array.from(new Set(paymentRows.map(x=>x.method)));
 const paidLabel=methods.length===1?({cash:"Bar erhalten",bank:"Überwiesen",card:"Kartenzahlung"} as Record<string,string>)[methods[0]]:methods.length>1?"Mehrere Zahlungsarten":"";
 const status=invoice.status==="paid"?"Bezahlt"+(paidLabel?" – "+paidLabel:""):invoice.status==="void"?"Storniert":invoice.status==="draft"?"Entwurf":paymentRows.length?"Offen (teilbezahlt)":"Offen";
 txt(p,"Rechnungsstatus: "+status,32,704,font);
 let detailY=686;
 if(invoice.status==="issued"&&invoice.dueOn){txt(p,"Fällig am: "+invoice.dueOn,32,detailY,font);detailY-=18;}
 if(serviceDate){txt(p,"Leistungsdatum: "+serviceDate,32,detailY,font);detailY-=18;}
 if(invoice.orderNumber){txt(p,"Serviceauftragsnummer: "+invoice.orderNumber,32,detailY,font);detailY-=18;}
 const clientNumber=isTest?"TEST-KUNDE":customerNumber({id:invoice.customerId??customer?.id});
 if(clientNumber){txt(p,"Kundennummer: "+clientNumber,32,detailY,font);detailY-=18;}
 const snap=readSnapshot(invoice.customerSnapshot);
 txt(p,"Rechnung an",32,detailY-3,bold,11);
 let y=detailY-21;
 for(const line of lines(snap.name||customer?.name||"",56)){txt(p,line,32,y,font);y-=16;}
 for(const line of lines(snap.address||"",56)){txt(p,line,32,y,font);y-=16;}
 const cs=readSnapshot(invoice.companySnapshot);
 let cy=742;
 const companyLine=(value:unknown,f:PDFFont,size:number)=>{
  const words=clean(value).split(/\s+/).filter(Boolean);
  let line="";
  for(const word of words){
   const next=line?line+" "+word:word;
   if(line&&f.widthOfTextAtSize(next,size)>218){txt(p,line,344,cy,f,size);cy-=15;line=word;}else line=next;
  }
  if(line){txt(p,line,344,cy,f,size);cy-=15;}
 };
 companyLine(cs.companyName||"KERNGAS Gasgeräteservice",bold,11);
 companyLine(cs.address,font,9);
 if(cs.phone)companyLine("Tel: "+cs.phone,font,9);
 if(cs.email)companyLine(cs.email,font,9);
 if(cs.uid)companyLine("UID: "+cs.uid,font,9);
 const drawTableHeader=(page:PDFPage,at:number)=>{
  page.drawRectangle({x:28,y:at-7,width:539,height:25,color:navy});
  txt(page,"Leistung",38,at,bold,9,rgb(1,1,1));
  txt(page,"Menge",369,at,bold,9,rgb(1,1,1));
  txt(page,"Betrag",480,at,bold,9,rgb(1,1,1));
 };
 const addContinuation=()=>{
  p=pdf.addPage([595,842]);
  drawLogo(p);
  txt(p,(isTest?"TESTRECHNUNG ":"Rechnung ")+invoice.number,32,773,bold,12);
  if(isTest)txt(p,"NICHT BEZAHLEN",344,787,bold,12,red);
  drawTableHeader(p,737);return 706;
 };
 let rowY=Math.min(y-28,cy-28,550);
 drawTableHeader(p,rowY);rowY-=31;
 for(const item of items){
  const qty=Number(item.quantityHundredths)/100;
  const descLines=lines(item.description,60);
  const height=descLines.length*15+7;
  if(rowY-height<155)rowY=addContinuation();
  descLines.forEach((line,i)=>{
   txt(p,line,38,rowY,font,9);
   if(i===0){txt(p,String(qty).replace(".",","),376,rowY,font,9);txt(p,euro(item.totalCents),474,rowY,font,9);}
   rowY-=15;
  });
  p.drawLine({start:{x:32,y:rowY+5},end:{x:565,y:rowY+5},thickness:.5,color:rgb(.9,.91,.94)});
  rowY-=7;
 }
 // Reserve space for the payment block on the same page as the totals.
 const paymentLines:{text:string;font:PDFFont;size:number;advance:number}[]=[];
 const addPaymentText=(value:string,f:PDFFont,size:number,advance:number)=>{
  let line="";
  for(const word of clean(value).split(/\s+/)){
   const next=line?line+" "+word:word;
   if(line&&f.widthOfTextAtSize(next,size)>531){paymentLines.push({text:line,font:f,size,advance});line="";}
   if(line)line+=" ";
   for(const c of word){
    if(line&&f.widthOfTextAtSize(line+c,size)>531){paymentLines.push({text:line,font:f,size,advance});line="";}
    line+=c;
   }
  }
  if(line)paymentLines.push({text:line,font:f,size,advance});
 };
 if(cs.iban){
  if(invoice.taxMode==="small_business")addPaymentText("Umsatzsteuerbefreit gemäß Kleinunternehmerregelung (§ 6 Abs. 1 Z 27 UStG).",font,10,22);
  addPaymentText(isTest?"Nur Testdaten – keine Überweisung veranlassen. Bankdaten sind ungültige Musterwerte.":"Bitte bei Überweisungen die Kundennummer, Serviceauftragsnummer oder Rechnungsnummer als Zahlungsreferenz angeben.",font,11,17);
  addPaymentText("IBAN: "+cs.iban+(cs.bic?"  BIC: "+cs.bic:""),bold,12,18);
 }
 const paymentHeight=paymentLines.slice(0,-1).reduce((sum,line)=>sum+line.advance,0);
 if(rowY<(cs.iban?97+paymentHeight+92:175))rowY=addContinuation();
 const totalY=rowY-19;
 const rightAmount=(value:number,y:number,f:typeof font,size:number)=>{const label=euro(value);txt(p,label,563-f.widthOfTextAtSize(label,size),y,f,size);};
 txt(p,"Netto",330,totalY,bold,10);rightAmount(invoice.netCents,totalY,bold,10);
 txt(p,invoice.taxMode==="small_business"?"USt. (befreit)":invoice.taxMode==="regular"?"USt. 20 %":"USt. (nicht festgelegt)",330,totalY-19,font,10);
 rightAmount(invoice.vatCents,totalY-19,font,10);
 p.drawLine({start:{x:325,y:totalY-29},end:{x:566,y:totalY-29},thickness:1,color:red});
 txt(p,"GESAMT",330,totalY-48,bold,12);rightAmount(invoice.grossCents,totalY-48,bold,12);
 if(cs.iban){
  let paymentY=totalY-78;
  for(const line of paymentLines){txt(p,line.text,32,paymentY,line.font,line.size);paymentY-=line.advance;}
 }else if(invoice.taxMode==="small_business")txt(p,"Umsatzsteuerbefreit gemäß Kleinunternehmerregelung (§ 6 Abs. 1 Z 27 UStG).",32,105,font,8);
 if(cs.footer)lines(cs.footer,96).slice(0,2).forEach((line,i)=>txt(p,line,32,64-i*12,font,8,grey));
 pdf.getPages().forEach((page,i)=>{
  txt(page,isTest?"TESTRECHNUNG – KEIN ZAHLUNGSBELEG":"KERNGAS | Verwaltungsbeleg",32,26,isTest?bold:font,isTest?10:8,isTest?red:grey);
  txt(page,"Seite "+(i+1)+" / "+pdf.getPageCount(),492,26,font,8,grey);
 });
 return pdf.save();
}
export async function makeOrderPdf(order:any,customer:any,device:any){
 const {pdf,p:initial,font,bold,drawLogo}=await base();
 let p=initial,y=770;
 const isTest=order.isTest===true;
 const reportNumber=String(order.reportNumber||"A-"+order.id);
 const page=()=>{
  p=pdf.addPage([595,842]);
  drawLogo(p);
  txt(p,(isTest?"TEST-ARBEITSBERICHT - ":"ARBEITSBERICHT - ")+reportNumber,32,770,bold,12);
  y=744;
 };
 // Wrap individual input lines by their actual width, never flatten whole paragraphs.
 const wrapReportLine=(value:string,f:PDFFont,maxWidth:number)=>{
  const safe=Array.from(value.replace(/\t/g," ").replace(/[\u2013\u2014]/g,"-")).map(ch=>{try{f.encodeText(ch);return ch;}catch{return "?";}}).join("");
  const out:string[]=[];let current="";
  for(const word of safe.trim().split(/\s+/)){
   const next=current?current+" "+word:word;
   if(f.widthOfTextAtSize(next,10)<=maxWidth){current=next;continue;}
   if(current){out.push(current);current="";}
   for(const ch of word){
    if(current&&f.widthOfTextAtSize(current+ch,10)>maxWidth){out.push(current);current="";}
    current+=ch;
   }
  }
  if(current)out.push(current);
  return out.length?out:[""];
 };
 txt(p,isTest?"TEST-ARBEITSBERICHT":"ARBEITSBERICHT",32,y,bold,21,isTest?red:navy);y-=33;
 const entries=[["Auftragsnummer",String(order.reportNumber||"A-"+order.id)],["Kundennummer",isTest?"TEST-KUNDE":customerNumber({id:order.customerId??customer?.id})||"-"],["Kunde",[customer?.companyName,customer?.name].filter((v,i,a)=>v&&a.indexOf(v)===i).join(" / ")],["Adresse",customer?customerAddress(customer):"-"],["Telefon",customer?.phone],["E-Mail",customer?.email],["Gerät",device?[device.manufacturer,device.model,device.serialNumber].filter(Boolean).join(" / "):"-"],["Termin",(order.scheduledOn||"-")+(order.arrivalFrom&&order.arrivalTo?" / "+order.arrivalFrom+" - "+order.arrivalTo+" Uhr":"")],["Art",order.type],["Status",({open:"Offen",in_progress:"In Bearbeitung",done:"Erledigt",cancelled:"Storniert"} as Record<string,string>)[order.status]||"Unbekannt"],["Techniker",order.technician],["Arbeitszeit",order.laborMinutes+" Minuten"]];
 for(const [a,b] of entries){
  if(y<190)page();txt(p,a+":",32,y,bold,10);const valueLines=wrapReportLine(String(b||"-"),font,401);for(const line of valueLines){if(y<82)page();txt(p,line,162,y,font,10);y-=14;}y-=8;
 }
 const sections=[["Auftragsbeschreibung",order.description],["Befund",order.findings],["Durchgeführte Arbeiten",order.workDone],["Material / Bemerkungen",order.materialNotes]];
 for(const [a,b] of sections){
  if(y<116)page();
  txt(p,a,32,y,bold,11);y-=19;
  const paragraphs=String(b||"-").replace(/\r\n?/g,"\n").trim().split("\n");
  for(let i=0;i<paragraphs.length;i++){
   const line=paragraphs[i].trim();
   if(!line){if(y>82)y-=6;continue;}
   const bullet=line.match(/^(?:[-*\u2022\u2713\u2714]|\d+[.)])\s+(.+)$/);
   const marker=bullet?(line.match(/^\d+[.)]/)?.[0]||"-"):"";
   const body=bullet?bullet[1]:line.replace(/^\*\*(.+)\*\*$/,"$1");
   const heading=!bullet&&(line.startsWith("**")&&line.endsWith("**")||body.endsWith(":")&&body.length<=100);
   const f=heading?bold:font,x=bullet?49:32;
   const wrapped=wrapReportLine(body,f,560-x);
   if(heading&&y<105)page();
   for(let j=0;j<wrapped.length;j++){
    if(y<72)page();
    if(bullet&&j===0)txt(p,marker,32,y,font,10);
    txt(p,wrapped[j],x,y,f,10);y-=14;
   }
  }
  y-=13;
 }
 if(y<200)page();
 txt(p,"Kunde",32,y-138,bold,9);txt(p,"Techniker",304,y-138,bold,9);
 const signatures=[[order.customerSignature,32],[order.technicianSignature,304]] as const;
 for(const [data,x] of signatures){
  if(data && /^data:image\/png;base64,/.test(data)){
   try{const img=await pdf.embedPng(data.slice(data.indexOf(",")+1));const dim=img.scale(Math.min(1,220/img.width,76/img.height));p.drawImage(img,{x,y:y-120,width:dim.width,height:dim.height});}catch{}
  }
  p.drawLine({start:{x,y:y-127},end:{x:x+231,y:y-127},thickness:.5,color:grey});
 }
 txt(p,"Elektronisch erfasste Unterschriften; keine qualifizierte elektronische Signatur.",32,38,font,8,grey);
 pdf.getPages().forEach((page,i)=>{if(isTest)txt(page,"TEST – KEIN TATSÄCHLICHER SERVICEEINSATZ",32,26,bold,9,red);txt(page,"Seite "+(i+1)+" / "+pdf.getPageCount(),492,26,font,8,grey);});
 return pdf.save();
}
export function sendPdf(res:Response,bytes:Uint8Array,name:string,inline=false){
 res.setHeader("Content-Type","application/pdf");
 res.setHeader("Content-Disposition",(inline?'inline':'attachment')+'; filename="'+name.replace(/[^a-zA-Z0-9._-]/g,"_")+'"');
 res.setHeader("Cache-Control","private, no-store");
 res.send(Buffer.from(bytes));
}


