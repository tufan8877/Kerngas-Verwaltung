export type MailKind="documents"|"payment_reminder"|"maintenance_reminder";
// Alternate addresses apply to invoice sends and contract reminders only.
export function canEditMailRecipient(v:{kind:MailKind;invoiceId?:number;contractId?:number;deviceId?:number}){
 return (v.kind==="documents"&&!!v.invoiceId)||(v.kind==="maintenance_reminder"&&!!v.contractId&&!v.deviceId);
}
export type MailReferences={customerNumber?:string;orderNumber?:string;invoiceNumber?:string;contractLabel?:string;deviceLabel?:string};
export type TemplateContext={kind:MailKind;customerName?:string;company?:boolean;invoiceNumber?:string;contractLabel?:string;deviceLabel?:string;due?:string;balance?:string};
export const mailBrand={name:"KERNGAS Gasgeräteservice",phone:"0676 61 666 46",email:"office@kerngas.at",website:"https://kerngas.at",logo:"https://kerngas.at/images/Kerngas-Logo_mit_rotem_Flammenemblem.png"};
export function mailTitle(kind:MailKind,invoice:boolean,report:boolean){
 return kind==="payment_reminder"?"Zahlungserinnerung":kind==="maintenance_reminder"?"Erinnerung an Ihre nächste Gasgeräteüberprüfung":invoice&&report?"Rechnung & Arbeitsbericht":invoice?"Ihre Rechnung":report?"Ihr Arbeitsbericht":"Ihre Serviceunterlagen";
}
export function defaultMailSubject(kind:MailKind,invoiceNumber?:string,report=false,orderNumber?:string){
 const title=mailTitle(kind,!!invoiceNumber,report);
 const reference=kind==="maintenance_reminder"?"":invoiceNumber||orderNumber||"";
 return ("KERNGAS | "+title+(reference?" – "+reference:"")).replace(/[\r\n\x00]/g," ").slice(0,180);
}
export function defaultMailBody(c:TemplateContext){
 const name=c.customerName?.trim();
 const greeting=name?"Guten Tag "+name+",":"Guten Tag,";
 if(c.kind==="maintenance_reminder"){
  const due=c.due?.trim(),date=due&&/^\d{4}-\d{2}-\d{2}$/.test(due)?due.split("-").reverse().join("."):due&&due!=="–"?due:undefined;
  const overdue=!!due&&/^\d{4}-\d{2}-\d{2}$/.test(due)&&due<new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});
  const subject=c.deviceLabel?"Ihres Gasgeräts („"+c.deviceLabel+"“)":"Ihres Gasgeräts";
  return greeting+"\n\ngemäß unseren Serviceunterlagen"+(overdue?" war die nächste Überprüfung "+subject+" für den "+date+" vorgesehen.":" steht die nächste Überprüfung "+subject+(date?" am "+date:"")+" bevor.")+"\n\nZur Sicherstellung eines zuverlässigen und sicheren Gerätebetriebs empfehlen wir eine regelmäßige Überprüfung und Wartung.\n\nFür eine Terminvereinbarung sowie bei weiteren Fragen stehen wir Ihnen gerne zur Verfügung.";
 }
 const content=c.kind==="payment_reminder"
  ? "zu Ihrer Rechnung"+(c.invoiceNumber?" "+c.invoiceNumber:"")+" ist derzeit noch ein Betrag"+(c.balance?" von "+c.balance:"")+" offen."+(c.due?" Die Zahlung war am "+c.due+" fällig.":"")+" Bitte begleichen Sie den offenen Betrag. Die Rechnung finden Sie im Anhang. Sollten Sie die Zahlung bereits veranlasst haben, betrachten Sie diese Nachricht bitte als gegenstandslos."
  : "anbei übermitteln wir Ihnen die Unterlagen zu Ihrem Serviceeinsatz.";
 return greeting+"\n\n"+content+(c.kind==="documents"?"\n\nBei Rückfragen stehen wir Ihnen gerne zur Verfügung.\n\nVielen Dank für Ihr Vertrauen in KERNGAS.":"\n\nBei Rückfragen stehen wir Ihnen gerne zur Verfügung.\n\nVielen Dank für Ihr Vertrauen.");
}
