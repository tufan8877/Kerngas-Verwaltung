import {randomUUID} from "node:crypto";
import type {Request,Response} from "express";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {z} from "zod";
import {mailConfig,sendCustomerMail,type OutgoingMail} from "./mail-transport";
import {emailAddress} from "./mail-format";

const testRequest=z.object({confirmed:z.literal(true),recipient:emailAddress,documents:z.object({
 caseId:z.number().int().positive().max(2147483647),order:z.boolean(),invoice:z.boolean()
}).strict().refine(d=>d.order||d.invoice).optional()}).strict();
type DocumentSelection=NonNullable<z.infer<typeof testRequest>["documents"]>;
type TestAttachments=OutgoingMail["attachments"];
const cooldownMs=60_000;

async function testPdf(){
 const pdf=await PDFDocument.create();
 const page=pdf.addPage([595,842]);const bold=await pdf.embedFont(StandardFonts.HelveticaBold);const normal=await pdf.embedFont(StandardFonts.Helvetica);
 page.drawText("KERNGAS Gasgeräteservice",{x:48,y:775,size:22,font:bold,color:rgb(0.08,0.17,0.24)});
 page.drawText("TESTDOKUMENT – KEINE RECHNUNG",{x:48,y:722,size:18,font:bold,color:rgb(0.72,0.1,0.13)});
 page.drawText("Dieses PDF dient ausschließlich zur Prüfung des E-Mail-Versands.",{x:48,y:685,size:12,font:normal});
 page.drawText("Es enthält keine Kunden-, Rechnungs- oder Buchhaltungsdaten.",{x:48,y:661,size:12,font:normal});
 return Buffer.from(await pdf.save());
}

// Only sample or explicitly selected test-mode PDFs; never production customer documents.
export function createTestMailHandler({config=mailConfig,send=sendCustomerMail,now=Date.now,loadDocuments=async(_selection:DocumentSelection):Promise<TestAttachments|null>=>null}={}){
 let nextAllowed=0,inFlight=false;
 return async (req:Request,res:Response)=>{
  const parsed=testRequest.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({message:"Bitte eine einzelne gültige Empfängeradresse eingeben, Anhänge wählen und Testversand bestätigen."});
  const cfg=config();if(!cfg)return res.status(503).json({message:"E-Mail-Versand noch nicht eingerichtet."});
  if(inFlight||now()<nextAllowed)return res.status(429).json({message:"Ein Testversand läuft oder wurde gerade ausgelöst. Bitte mindestens 60 Sekunden warten und dein Postfach prüfen."});
  inFlight=true;nextAllowed=now()+cooldownMs;
  try{
   const attachments=parsed.data.documents?await loadDocuments(parsed.data.documents):[{filename:"KERNGAS-Testdokument.pdf",content:await testPdf()}];
   if(!attachments?.length)return res.status(404).json({message:"Ausgewählte Testunterlagen nicht gefunden. Bitte Testauftrag aktualisieren."});
   if(attachments.reduce((n,a)=>n+a.content.length,0)>10*1024*1024)return res.status(413).json({message:"Test-PDFs überschreiten 10 MB."});
   await send(cfg,{recipient:parsed.data.recipient,subject:"KERNGAS – Test-E-Mail",body:"Dies ist eine Test-E-Mail aus der KERNGAS-Verwaltung. Die PDF-Anhänge dienen ausschließlich zur Prüfung des Versands. Bitte nicht bezahlen. Es wurden keine echten Kunden, Rechnungen oder Buchungen erstellt.\n\nMit freundlichen Grüßen\nKERNGAS Gasgeräteservice",attachments,requestId:randomUUID()});
   return res.json({ok:true,message:"Test-E-Mail vom Versanddienst angenommen. Bitte Posteingang und Spam-Ordner prüfen."});
  }catch(e){
   console.error("Test-E-Mail nicht bestätigt",{name:e instanceof Error?e.name:"unknown"});
   return res.status(502).json({message:"Testversand nicht bestätigt. Bitte Postfach und Brevo-Versandprotokoll prüfen, bevor du erneut sendest."});
  }finally{inFlight=false;}
 };
}
