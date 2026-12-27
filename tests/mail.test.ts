import {test} from "node:test";
import {strict as assert} from "node:assert";
import {mailSchema,fingerprint,priorMailDecision,validRealInvoice,validRealOrder} from "../server/mail-format";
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
   assert.equal(body.attachment[0].content,Buffer.from("%PDF-test").toString("base64"));assert.equal(body.headers.idempotencyKey,input.requestId);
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
