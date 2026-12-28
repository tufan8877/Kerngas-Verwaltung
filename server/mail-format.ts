import {z} from "zod";
import {createHash} from "node:crypto";
import {canEditMailRecipient} from "../shared/mail-template";
export const emailAddress=z.string().trim().email().max(254).refine(v=>!/[\r\n,;<>]/.test(v));
const id=z.number().int().positive().max(2147483647);
export const mailSchema=z.object({
 customerId:id,recipient:emailAddress,kind:z.enum(["documents","payment_reminder","maintenance_reminder"]),
 invoiceId:id.optional(),orderId:id.optional(),contractId:id.optional(),deviceId:id.optional(),
 subject:z.string().trim().min(1).max(180).refine(v=>!/[\r\n\x00]/.test(v)),
 body:z.string().trim().min(1).max(10000).refine(v=>!v.includes("\x00")),
 requestId:z.string().uuid(),resend:z.boolean().default(false),confirmed:z.literal(true),alternateRecipientConfirmed:z.boolean().default(false)
}).strict().refine(v=>v.kind==="documents"?(!!(v.invoiceId||v.orderId)&&!v.contractId&&!v.deviceId):v.kind==="payment_reminder"?(!!v.invoiceId&&!v.orderId&&!v.contractId&&!v.deviceId):(!!v.contractId!==!!v.deviceId)&&!v.invoiceId&&!v.orderId,{message:"Ungültige Dokumentauswahl."}).refine(v=>!v.alternateRecipientConfirmed||canEditMailRecipient(v),{message:"Abweichende Empfänger sind nur beim Rechnungsversand oder bei Wartungserinnerungen aus der Wartungsplanung zulässig."});
export type MailInput=z.infer<typeof mailSchema>;
// An alternative address is per send only. The caller must pass a validated
// request and verify that the invoice (and any report) or active contract belongs to this customer.
export function recipientAllowed(v:Pick<MailInput,"recipient"|"kind"|"invoiceId"|"contractId"|"deviceId"|"alternateRecipientConfirmed">,savedEmail:string|null|undefined){
 const saved=savedEmail?.trim().toLowerCase();
 if(saved&&saved===v.recipient.trim().toLowerCase())return true;
 return canEditMailRecipient(v)&&v.alternateRecipientConfirmed===true;
}
export const fingerprint=(v:MailInput)=>createHash("sha256").update(JSON.stringify([v.customerId,v.recipient.toLowerCase(),v.kind,v.invoiceId||null,v.orderId||null,v.contractId||null,v.subject,v.body,...(v.deviceId?["device",v.deviceId]:[])])).digest("hex");
export const validRealInvoice=(i:{number?:string|null;issuedOn?:string|null;status:string})=>!!i.number&&!!i.issuedOn&&!/^TEST(?:[-_]|$)/i.test(i.number)&&["issued","paid","void"].includes(i.status);
export const validRealOrder=(o:{number?:string|null;status:string})=>!/^TEST(?:[-_]|$)/i.test(o.number||"")&&o.status!=="cancelled";
export type MailLog={requestId:string;fingerprint:string;recipient:string;subject:string;kind:MailInput["kind"];documents:string[];provider?:string;messageId?:string};
export function parseMailLog(value:string|null):MailLog|null{try{const p=JSON.parse(value||"null");return p&&typeof p.requestId==="string"&&typeof p.fingerprint==="string"&&Array.isArray(p.documents)?p:null;}catch{return null;}}
export function priorMailDecision(rows:{action:string;summary:string|null;createdAt?:Date|string}[],input:MailInput,now=Date.now()){
 const hash=fingerprint(input);
 for(const row of rows){const p=parseMailLog(row.summary);if(p?.requestId===input.requestId)return "same_request";}
 for(const row of rows){const p=parseMailLog(row.summary);if(p?.fingerprint===hash){
  if(row.action==="pending"){const age=now-new Date(row.createdAt||now).getTime();if(!Number.isFinite(age)||age<5*60*1000)return "pending";if(!input.resend)return "confirm_repeat";}
  if(!input.resend&&["sent","unknown","failed"].includes(row.action))return "confirm_repeat";
 }}
 return "allow";
}
