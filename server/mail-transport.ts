import nodemailer from "nodemailer";
import {emailAddress} from "./mail-format";
import {renderMail} from "./mail-design";
import type {MailKind,MailReferences} from "../shared/mail-template";
type Attachment={filename:string;content:Buffer};
export type OutgoingMail={recipient:string;subject:string;body:string;attachments:Attachment[];requestId:string;kind?:MailKind;references?:MailReferences;test?:boolean;invoice?:boolean;report?:boolean};
type Config={provider:"smtp"|"brevo";from:string;name:string;host:string;port:number;user:string;password:string;apiKey:string};
export function mailConfig(env:NodeJS.ProcessEnv=process.env):Config|null{
 const provider=env.MAIL_PROVIDER;
 if(provider!=="smtp"&&provider!=="brevo")return null;
 const parsed=emailAddress.safeParse(env.MAIL_FROM);if(!parsed.success)return null;
 const cfg:Config={provider,from:parsed.data,name:"KERNGAS Gasgeräteservice",host:env.SMTP_HOST||"smtp.world4you.com",port:Number(env.SMTP_PORT||587),user:env.SMTP_USER||"",password:env.SMTP_PASSWORD||"",apiKey:env.BREVO_API_KEY||""};
 if(provider==="smtp"&&(!cfg.user||!cfg.password||![465,587].includes(cfg.port)))return null;
 if(provider==="brevo"&&!cfg.apiKey)return null;
 return cfg;
}
export async function sendCustomerMail(cfg:Config,m:OutgoingMail){
 const design=renderMail({...m,filenames:m.attachments.map(a=>a.filename)});
 if(cfg.provider==="smtp"){
  const transport=nodemailer.createTransport({host:cfg.host,port:cfg.port,secure:cfg.port===465,requireTLS:cfg.port===587,
   auth:{user:cfg.user,pass:cfg.password},connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000,disableFileAccess:true,disableUrlAccess:true});
  try{const r=await transport.sendMail({from:{name:cfg.name,address:cfg.from},replyTo:cfg.from,to:m.recipient,subject:m.subject,text:design.text,html:design.html,
   messageId:"<"+m.requestId+"@"+cfg.from.split("@")[1]+">",attachments:m.attachments.map(a=>({...a,contentType:"application/pdf"}))});
   if(!r.accepted.length||r.rejected.length)throw new Error("SMTP recipient not accepted");
   return {messageId:r.messageId};
  }finally{transport.close();}
 }
 const r=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":cfg.apiKey,"Content-Type":"application/json","Accept":"application/json"},
  body:JSON.stringify({sender:{name:cfg.name,email:cfg.from},replyTo:{email:cfg.from},to:[{email:m.recipient}],subject:m.subject,htmlContent:design.html,
   ...(m.attachments.length?{attachment:m.attachments.map(a=>({name:a.filename,content:a.content.toString("base64")}))}:{}),headers:{idempotencyKey:m.requestId}}),signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw new Error("Mail provider returned "+r.status);
 const data=await r.json() as {messageId?:string};return {messageId:data.messageId||""};
}
export function mailPublicStatus(){const cfg=mailConfig();return {configured:!!cfg,provider:cfg?.provider||null,from:cfg?.from||null};}
