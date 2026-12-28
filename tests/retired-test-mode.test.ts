import {test} from "node:test";
import {strict as assert} from "node:assert";
import {readFileSync,existsSync} from "node:fs";
const source=(p:string)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("retired test mode is unavailable in navigation, settings and API routes",()=>{
 const app=source("client/src/App.tsx"),mailUI=source("client/src/components/MailComposer.tsx");
 assert.doesNotMatch(app,/TestMode|test-cases|Testmodus|FlaskConical/);
 assert.doesNotMatch(mailUI,/sendTest|Test-E-Mail|Testversand|testCase/);
 assert.doesNotMatch(source("server/routes.ts"),/registerTestMode|test-mode/);
 assert.doesNotMatch(source("server/mail.ts"),/\/api\/mail\/test|createTestMailHandler|loadTestMailDocuments/);
 for(const p of ["client/src/components/TestMode.tsx","server/test-mode.ts","server/mail-test.ts"])assert.equal(existsSync(new URL("../"+p,import.meta.url)),false);
});
test("production mail, draft deletion and isolated historical table are preserved",()=>{
 const mail=source("server/mail.ts");
 for(const endpoint of ["/api/mail/send","/api/mail/status","/api/mail/history/:customerId"])assert.ok(mail.includes(endpoint));
 assert.match(source("client/src/App.tsx"),/Entwurf endgültig löschen/);
 assert.match(source("server/billing.ts"),/\/api\/invoices\/:id\/test/);
 assert.match(source("shared/schema.ts"),/pgTable\("kg_test_cases"/);
});
