export type MailKind="documents"|"payment_reminder"|"maintenance_reminder";
export type MailReferences={customerNumber?:string;orderNumber?:string;invoiceNumber?:string;contractLabel?:string;deviceLabel?:string};
export type TemplateContext={kind:MailKind;customerName?:string;company?:boolean;invoiceNumber?:string;contractLabel?:string;deviceLabel?:string;due?:string;balance?:string};
export const mailBrand={name:"KERNGAS Gasgeräteservice",phone:"0676 61 666 46",email:"office@kerngas.at",website:"https://kerngas.at",logo:"https://kerngas.at/images/Kerngas-Logo_mit_rotem_Flammenemblem.png"};
export function mailTitle(kind:MailKind,invoice:boolean,report:boolean){
 return kind==="payment_reminder"?"Zahlungserinnerung":kind==="maintenance_reminder"?"Wartungserinnerung":invoice&&report?"Rechnung & Arbeitsbericht":invoice?"Ihre Rechnung":report?"Ihr Arbeitsbericht":"Ihre Serviceunterlagen";
}
export function defaultMailSubject(kind:MailKind,invoiceNumber?:string,report=false,orderNumber?:string){
 const title=mailTitle(kind,!!invoiceNumber,report);
 const reference=kind==="maintenance_reminder"?"":invoiceNumber||orderNumber||"";
 return ("KERNGAS | "+title+(reference?" – "+reference:"")).replace(/[\r\n\x00]/g," ").slice(0,180);
}
export function defaultMailBody(c:TemplateContext){
 const name=c.customerName?.trim();
 const greeting=!c.company&&name?"Guten Tag "+name+",":"Guten Tag,";
 const content=c.kind==="payment_reminder"
  ? "zu Ihrer Rechnung"+(c.invoiceNumber?" "+c.invoiceNumber:"")+" ist derzeit noch ein Betrag"+(c.balance?" von "+c.balance:"")+" offen."+(c.due?" Die Zahlung war am "+c.due+" fällig.":"")+" Bitte begleichen Sie den offenen Betrag. Die Rechnung finden Sie im Anhang. Sollten Sie die Zahlung bereits veranlasst haben, betrachten Sie diese Nachricht bitte als gegenstandslos."
  : c.kind==="maintenance_reminder"
  ? "die nächste Wartung"+(c.contractLabel?" laut Ihrem Wartungsvertrag („"+c.contractLabel+"“)":c.deviceLabel?" Ihres Gasgeräts („"+c.deviceLabel+"“)":"")+(c.due?" ist am "+c.due+" vorgesehen.":" steht bevor.")+" Bitte kontaktieren Sie uns zur Vereinbarung eines passenden Termins."
  : "anbei übermitteln wir Ihnen die Unterlagen zu Ihrem Serviceeinsatz.";
 return greeting+"\n\n"+content+(c.kind==="documents"?"\n\nBei Fragen zu den Unterlagen oder zu Ihrem Serviceeinsatz stehen wir Ihnen gerne zur Verfügung.\n\nVielen Dank für Ihr Vertrauen in KERNGAS.":"\n\nBei Rückfragen stehen wir Ihnen gerne zur Verfügung.\n\nVielen Dank für Ihr Vertrauen.");
}
