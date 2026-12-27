import {randomUUID} from "node:crypto";
import type {Request,Response} from "express";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {z} from "zod";
import {mailConfig,sendCustomerMail} from "./mail-transport";

const testRequest=z.object({confirmed:z.literal(true)}).strict();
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

// A server-generated, fixed recipient; no database or business document is accessed.
export function createTestMailHandler({config=mailConfig,send=sendCustomerMail,now=Date.now}={}){
 let nextAllowed=0,inFlight=false;
 return async (req:Request,res:Response)=>{
  if(!testRequest.safeParse(req.body).success)return res.status(400).json({message:"Bitte Testversand bestätigen. Die Empfängeradresse ist fest vorgegeben."});
  const cfg=config();if(!cfg)return res.status(503).json({message:"E-Mail-Versand noch nicht eingerichtet."});
  if(inFlight||now()<nextAllowed)return res.status(429).json({message:"Ein Testversand läuft oder wurde gerade ausgelöst. Bitte mindestens 60 Sekunden warten und dein Postfach prüfen."});
  inFlight=true;nextAllowed=now()+cooldownMs;
  try{
   await send(cfg,{recipient:cfg.from,subject:"KERNGAS – Test-E-Mail",body:"Dies ist eine Test-E-Mail aus der KERNGAS-Verwaltung. Der PDF-Anhang dient ausschließlich zur Prüfung des Versands. Es wurden keine Kunden, Rechnungen oder Buchungen erstellt.\n\nMit freundlichen Grüßen\nKERNGAS Gasgeräteservice",attachments:[{filename:"KERNGAS-Testdokument.pdf",content:await testPdf()}],requestId:randomUUID()});
   return res.json({ok:true,message:"Test-E-Mail vom Versanddienst angenommen. Bitte Posteingang und Spam-Ordner prüfen."});
  }catch(e){
   console.error("Test-E-Mail nicht bestätigt",{name:e instanceof Error?e.name:"unknown"});
   return res.status(502).json({message:"Testversand nicht bestätigt. Bitte Postfach und Brevo-Versandprotokoll prüfen, bevor du erneut sendest."});
  }finally{inFlight=false;}
 };
}
