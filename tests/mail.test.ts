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

test("test mail validates recipient and confirmation, sends only selected test PDFs and shares cooldown",async()=>{
 const {createTestMailHandler}=await import("../server/mail-test");
 const cfg=mailConfig({MAIL_PROVIDER:"brevo",MAIL_FROM:"office@example.org",BREVO_API_KEY:"fake"})!;
 let now=1000,sends=0,loads=0;
 let status=200,result:unknown;
 const sent:import("../server/mail-transport").OutgoingMail[]=[];
 const selection={caseId:4,order:true,invoice:true};
 const res={status(n:number){status=n;return this;},json(v:unknown){result=v;return this;}} as unknown as import("express").Response;
 const handler=createTestMailHandler({config:()=>cfg,now:()=>now,loadDocuments:async(d)=>{loads++;if(d.caseId!==4)return null;assert.deepEqual(d,selection);return [{filename:"TEST-A-4.pdf",content:Buffer.from("%PDF-test")},{filename:"TEST-R-4.pdf",content:Buffer.from("%PDF-test")}];},send:async(c,m)=>{sends++;sent.push(m);assert.equal(c.from,"office@example.org");assert.match(m.subject,/Test-E-Mail/);return {messageId:"mock"};}});
 const call=async(body:unknown)=>{status=200;result=undefined;await handler({body} as import("express").Request,res);return status;};
 const request={confirmed:true,recipient:"other@example.org"};
 for(const invalid of [{confirmed:false,recipient:request.recipient},{confirmed:true},{...request,recipient:"a@example.org,b@example.org"},{...request,recipient:"a@example.org\r\nBcc: other@example.org"},{...request,subject:"spam"},{...request,invoiceId:2},{...request,documents:{...selection,order:false,invoice:false}},{...request,documents:{...selection,caseId:0}},{...request,documents:{...selection,realOrderId:5}}])assert.equal(await call(invalid),400);
 assert.equal(sends,0);assert.equal(loads,0);
 assert.equal(await call(request),200);assert.equal((result as {ok:boolean}).ok,true);assert.equal(sends,1);assert.equal(sent[0].recipient,"other@example.org");assert.equal(sent[0].attachments[0].filename,"KERNGAS-Testdokument.pdf");assert.equal(sent[0].attachments[0].content.subarray(0,4).toString(),"%PDF");
 assert.equal(await call({...request,recipient:"another@example.org",documents:selection}),429);assert.equal(sends,1);
 now+=60001;assert.equal(await call({...request,recipient:"another@example.org",documents:selection}),200);assert.equal(sends,2);assert.equal(loads,1);assert.equal(sent[1].recipient,"another@example.org");assert.deepEqual(sent[1].attachments.map(a=>a.filename),["TEST-A-4.pdf","TEST-R-4.pdf"]);
 now+=60001;assert.equal(await call({...request,documents:{...selection,caseId:999}}),404);assert.equal(sends,2);
});


test("branded emails escape user text, show verified references and use an explicit test banner",async()=>{
 const {renderMail}=await import("../server/mail-design");
 const {defaultMailBody,defaultMailSubject,mailBrand}=await import("../shared/mail-template");
 assert.match(defaultMailBody({kind:"documents",customerName:"Alex Müller"}),/^Guten Tag Alex Müller,/);
 assert.match(defaultMailBody({kind:"documents",customerName:"Muster GmbH",company:true}),/^Guten Tag,/);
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
test("test mode sends branded reminder variants without production documents",async()=>{
 const {createTestMailHandler}=await import("../server/mail-test");
 const cfg=mailConfig({MAIL_PROVIDER:"brevo",MAIL_FROM:"office@example.org",BREVO_API_KEY:"fake"})!;
 let now=1000,status=200,loads=0;
 const sent:import("../server/mail-transport").OutgoingMail[]=[];
 const res={status(n:number){status=n;return this;},json(){return this;}} as unknown as import("express").Response;
 const h=createTestMailHandler({config:()=>cfg,now:()=>now,loadDocuments:async(d)=>{loads++;assert.equal(d.invoice,true);assert.equal(d.order,false);return [{filename:"TEST-R-123.pdf",content:Buffer.from("%PDF-test")}];},send:async(_c,m)=>{sent.push(m);return {messageId:"mock"};}});
 const call=async(body:unknown)=>{status=200;await h({body} as import("express").Request,res);return status};
 const req={confirmed:true,recipient:"test@example.org"};
 assert.equal(await call({...req,previewKind:"payment_reminder"}),400);
 assert.equal(await call({...req,previewKind:"maintenance_reminder",documents:{caseId:4,order:true,invoice:false}}),400);
 assert.equal(await call({...req,previewKind:"maintenance_reminder"}),200);
 assert.equal(sent[0].kind,"maintenance_reminder");assert.equal(sent[0].test,true);assert.equal(sent[0].attachments.length,0);assert.equal(loads,0);
 now+=60001;
 assert.equal(await call({...req,previewKind:"payment_reminder",documents:{caseId:4,order:false,invoice:true}}),200);
 assert.equal(sent[1].kind,"payment_reminder");assert.equal(sent[1].test,true);assert.equal(sent[1].references?.invoiceNumber,"TEST-R-123");assert.equal(loads,1);
});


test("one-time alternate recipient is confirmed and permitted only for an invoice document send",()=>{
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
 for(const change of [{invoiceId:undefined},{kind:"payment_reminder",orderId:undefined},{kind:"maintenance_reminder",invoiceId:undefined,orderId:undefined,contractId:1},{recipient:"a@example.org,b@example.org"},{recipient:"a@example.org\r\nBcc: other@example.org"}]){
  assert.equal(mailSchema.safeParse({...alt,...change}).success,false);
 }
 // The actual recipient forms part of the existing duplicate detection.
 assert.notEqual(fingerprint(input),fingerprint(alt));
 assert.equal(fingerprint(alt),fingerprint({...alt,alternateRecipientConfirmed:false}));
});
