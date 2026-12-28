import {test} from "node:test";
import {strict as assert} from "node:assert";
import {mailSchema,fingerprint,priorMailDecision,validRealInvoice,validRealOrder,recipientAllowed} from "../server/mail-format";
import {mailConfig,sendCustomerMail} from "../server/mail-transport";
const input=mailSchema.parse({customerId:1,recipient:"kunde@example.org",kind:"documents",invoiceId:2,orderId:3,subject:"Rechnung",body:"Bitte prüfen",requestId:"285268d5-288e-4e15-88d5-66dbdce93073",resend:false,confirmed:true});
test("mail payload requires confirmed single recipient and rejects header injection and invalid document combinations",()=>{
 assert.ok(mailSchema.safeParse(input).success);
 for(const change of [{confirmed:false},{recipient:"a@example.org,b@example.org"},{subject:"Test\r\nBcc: other@example.org"},{invoiceId:undefined,orderId:undefined},{kind:"maintenance_reminder"},{customerId:0},{isTest:true}])assert.equal(mailSchema.safeParse({...input,...change}).success,false);
 assert.equal(validRealInvoice({number:"TEST-R-001",issuedOn:"2026-12-27",status:"issued"}),false);
 assert.equal(validRealInvoice({number:"R-001",issuedOn:null,status:"draft"}),false);
 assert.equal(validRealInvoice({number:"R-001",issuedOn:"2026-12-27",status:"paid"}),true);
 assert.equal(validRealOrder({number:"TEST-A-1",status:"done"}),false);
 assert.equal(validRealOrder({number:"A-1",status:"cancelled"}),false);
});
test("deduplication and explicit resend protect against accidental duplicate and uncertain delivery",()=>{
 const meta={requestId:input.requestId,fingerprint:fingerprint(input),recipient:input.recipient,subject:input.subject,kind:input.kind,documents:["Rechnung.pdf"]};
 const history=[{action:"sent",summary:JSON.stringify(meta)}];
 assert.equal(priorMailDecision(history,input),"same_request");
 const next={...input,requestId:"285268d5-288e-4e15-88d5-66dbdce93074"};
 assert.equal(priorMailDecision(history,next),"confirm_repeat");
 assert.equal(priorMailDecision(history,{...next,resend:true}),"allow");
 assert.equal(priorMailDecision([{...history[0],action:"pending"}],{...next,resend:true}),"pending");
 assert.equal(priorMailDecision([{...history[0],action:"pending",createdAt:new Date(0)}],next,600000),"confirm_repeat");
 assert.equal(priorMailDecision([{...history[0],action:"pending",createdAt:new Date(0)}],{...next,resend:true},600000),"allow");
 assert.equal(priorMailDecision([{...history[0],action:"unknown"}],next),"confirm_repeat");
});
test("configuration is explicit and requires credentials; SMTP only TLS ports",()=>{
 assert.equal(mailConfig({}),null);assert.equal(mailConfig({MAIL_PROVIDER:"brevo",MAIL_FROM:"office@example.org"}),null);
 assert.equal(mailConfig({MAIL_PROVIDER:"smtp",MAIL_FROM:"office@example.org",SMTP_USER:"office@example.org",SMTP_PASSWORD:"dummy",SMTP_PORT:"25"}),null);
 assert.ok(mailConfig({MAIL_PROVIDER:"smtp",MAIL_FROM:"office@example.org",SMTP_USER:"office@example.org",SMTP_PASSWORD:"dummy",SMTP_PORT:"587"}));
});
test("HTTPS provider request includes PDFs, sender, and recipient; mock only – no real email sent",async()=>{
 const cfg=mailConfig({MAIL_PROVIDER:"brevo",MAIL_FROM:"office@example.org",BREVO_API_KEY:"fake-key"})!;
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async (url,options)=>{
   assert.equal(url,"https://api.brevo.com/v3/smtp/email");const body=JSON.parse(String(options?.body));
   assert.equal(body.sender.email,"office@example.org");assert.deepEqual(body.to,[{email:input.recipient}]);
   assert.equal(body.textContent,undefined);assert.match(body.htmlContent,/KERNGAS/);assert.match(body.htmlContent,/Bitte prüfen/);assert.equal(body.attachment[0].content,Buffer.from("%PDF-test").toString("base64"));assert.equal(body.headers.idempotencyKey,input.requestId);
   return new Response(JSON.stringify({messageId:"mock-message"}),{status:201});
  };
  assert.deepEqual(await sendCustomerMail(cfg,{recipient:input.recipient,subject:input.subject,body:input.body,attachments:[{filename:"Rechnung.pdf",content:Buffer.from("%PDF-test")}],requestId:input.requestId}),{messageId:"mock-message"});
 }finally{globalThis.fetch=original;}
});




test("branded emails escape user text, show verified references and use an explicit test banner",async()=>{
 const {renderMail}=await import("../server/mail-design");
 const {defaultMailBody,defaultMailSubject,mailBrand}=await import("../shared/mail-template");
 assert.match(defaultMailBody({kind:"documents",customerName:"Alex Müller"}),/^Guten Tag Alex Müller,/);
 assert.match(defaultMailBody({kind:"documents",customerName:"Muster GmbH",company:true}),/^Guten Tag Muster GmbH,/);
 assert.match(defaultMailSubject("documents","R-123",true,"A-456"),/R-123/);
 const m={kind:"documents" as const,body:"Guten Tag Alex,\n\n<script>alert(1)</script> & {{contact.EMAIL}}",filenames:["Rechnung-R-123.pdf"],references:{customerNumber:"K-00001",invoiceNumber:"R-123",orderNumber:"A-456"},invoice:true,report:true};
 const real=renderMail(m);
 assert.ok(real.html.includes(mailBrand.logo));
 assert.ok(real.html.includes("K-00001")&&real.html.includes("A-456")&&real.html.includes("R-123"));
 assert.ok(real.html.includes("&lt;script&gt;")&&!real.html.includes("<script>")&&!real.html.includes("{{contact.EMAIL}}"));
 assert.ok(real.text.includes("Rechnung-R-123.pdf")&&real.text.includes(mailBrand.email));
 assert.doesNotMatch(real.html,/TEST – ausschließlich/);
 const demo=renderMail({...m,test:true});
 assert.match(demo.html,/TEST – ausschließlich/);
 assert.match(demo.text,/keine Zahlungsaufforderung/);
});



test("one-time alternate recipient is confirmed and permitted for invoice and active contract reminder sends",()=>{
 const stored="kunde@example.org";
 assert.equal(recipientAllowed(input,stored),true);
 assert.equal(recipientAllowed(input," KUNDE@example.org "),true);
 const alt=mailSchema.parse({...input,recipient:"buchhaltung@example.org",alternateRecipientConfirmed:true});
 assert.equal(recipientAllowed(alt,stored),true);
 assert.equal(recipientAllowed(alt,null),true);
 assert.equal(recipientAllowed({...alt,alternateRecipientConfirmed:false},stored),false);
 assert.equal(recipientAllowed({...alt,invoiceId:undefined},stored),false);
 assert.equal(recipientAllowed({...alt,kind:"payment_reminder"},stored),false);
 assert.equal(recipientAllowed({...alt,kind:"maintenance_reminder"},stored),false);
 for(const change of [{invoiceId:undefined},{kind:"payment_reminder",orderId:undefined},{kind:"maintenance_reminder",invoiceId:undefined,orderId:undefined,deviceId:1},{recipient:"a@example.org,b@example.org"},{recipient:"a@example.org\r\nBcc: other@example.org"}]){
  assert.equal(mailSchema.safeParse({...alt,...change}).success,false);
 }
 // The actual recipient forms part of the existing duplicate detection.
 assert.notEqual(fingerprint(input),fingerprint(alt));
 assert.equal(fingerprint(alt),fingerprint({...alt,alternateRecipientConfirmed:false}));
});

test("contract reminder can use a confirmed alternate recipient without changing customer email",async()=>{
 const {canEditMailRecipient}=await import("../shared/mail-template");
 const saved="kunde@example.org";
 const reminder=mailSchema.parse({...input,kind:"maintenance_reminder",invoiceId:undefined,orderId:undefined,contractId:42});
 assert.equal(canEditMailRecipient(reminder),true);
 assert.equal(recipientAllowed(reminder,saved),true);
 const alt=mailSchema.parse({...reminder,recipient:"wartung@example.org",alternateRecipientConfirmed:true});
 assert.equal(recipientAllowed(alt,saved),true);
 assert.equal(recipientAllowed(alt,null),true);
 assert.equal(recipientAllowed({...alt,alternateRecipientConfirmed:false},saved),false);
 assert.notEqual(fingerprint(reminder),fingerprint(alt));
 for(const patch of [{confirmed:false},{contractId:undefined},{deviceId:1},{invoiceId:2},{orderId:3},{recipient:"bad-address"},{recipient:"a@example.org,b@example.org"},{recipient:"a@example.org\r\nBcc: other@example.org"}]){
  assert.equal(mailSchema.safeParse({...alt,...patch}).success,false);
 }
 assert.equal(canEditMailRecipient({kind:"maintenance_reminder",deviceId:42}),false);
 assert.equal(canEditMailRecipient({kind:"payment_reminder",invoiceId:1}),false);
 assert.equal(canEditMailRecipient({kind:"documents"}),false);
 assert.equal(canEditMailRecipient({kind:"documents",invoiceId:1}),true);
});

test("standalone device reminders are exclusive, retain recipient safeguards and render device label",async()=>{
 const {defaultMailBody}=await import("../shared/mail-template");const {renderMail}=await import("../server/mail-design");
 const device=mailSchema.parse({...input,kind:"maintenance_reminder",invoiceId:undefined,orderId:undefined,deviceId:42});
 for(const patch of [{contractId:1},{deviceId:undefined},{invoiceId:2},{orderId:3},{alternateRecipientConfirmed:true},{kind:"documents",invoiceId:2},{kind:"payment_reminder",invoiceId:2}])assert.equal(mailSchema.safeParse({...device,...patch}).success,false);
 assert.equal(recipientAllowed(device,input.recipient),true);
 assert.equal(recipientAllowed({...device,recipient:"other@example.org"},input.recipient),false);
 assert.notEqual(fingerprint(device),fingerprint({...device,deviceId:43}));
 const body=defaultMailBody({kind:"maintenance_reminder",deviceLabel:"Vaillant ecoTEC",due:"2027-01-01"});
 assert.match(body,/Ihres Gasgeräts/);assert.doesNotMatch(body,/Wartungsvertrag/);
 const design=renderMail({kind:"maintenance_reminder",body,filenames:[],references:{deviceLabel:"Vaillant ecoTEC"}});
 assert.match(design.html,/Gasgerät/);assert.match(design.html,/Vaillant ecoTEC/);
});

test("approved customer-facing texts are personalized and maintenance is a non-contractual service reminder",async()=>{
 const {defaultMailBody,defaultMailSubject}=await import("../shared/mail-template");
 const {renderMail}=await import("../server/mail-design");
 const body=defaultMailBody({kind:"documents",customerName:"  Alex Müller  ",company:true});
 assert.equal(body,"Guten Tag Alex Müller,\n\nanbei übermitteln wir Ihnen die Unterlagen zu Ihrem Serviceeinsatz.\n\nBei Rückfragen stehen wir Ihnen gerne zur Verfügung.\n\nVielen Dank für Ihr Vertrauen in KERNGAS.");
 const reminder=defaultMailBody({kind:"maintenance_reminder",customerName:"Alex Müller",contractLabel:"Wartungsvertrag intern",due:"2099-01-27"});
 assert.match(reminder,/^Guten Tag Alex Müller,/);
 assert.match(reminder,/gemäß unseren Serviceunterlagen steht die nächste Überprüfung Ihres Gasgeräts am 27\.01\.2099 bevor/);
 assert.match(reminder,/Zur Sicherstellung eines zuverlässigen und sicheren Gerätebetriebs/);
 assert.match(reminder,/Für eine Terminvereinbarung sowie bei weiteren Fragen stehen wir Ihnen gerne zur Verfügung/);
 assert.doesNotMatch(reminder,/Wartungsvertrag|freundlich daran erinnern/);
 assert.equal(defaultMailSubject("maintenance_reminder"),"KERNGAS | Erinnerung an Ihre nächste Gasgeräteüberprüfung");
 const old=defaultMailBody({kind:"maintenance_reminder",customerName:"Alex Müller",due:"2000-01-01"});
 assert.match(old,/war die nächste Überprüfung Ihres Gasgeräts für den 01\.01\.2000 vorgesehen/);
 assert.match(defaultMailBody({kind:"maintenance_reminder",due:"–"}),/Ihres Gasgeräts bevor/);
 const design=renderMail({kind:"maintenance_reminder",body:reminder,filenames:[],references:{customerNumber:"K-00001",contractLabel:"Wartungsvertrag intern"}});
 assert.match(design.html,/K-00001/);assert.doesNotMatch(design.html,/Wartungsvertrag/);assert.doesNotMatch(design.text,/Wartungsvertrag/);
 assert.equal((design.text.match(/Mit freundlichen Grüßen/g)||[]).length,1);
});
