import {test} from "node:test";
import {strict as assert} from "node:assert";
import {renderMail} from "../server/mail-design";
import {mailBrand} from "../shared/mail-template";

const references={customerNumber:"K-00001",orderNumber:"20261228-00024",invoiceNumber:"20261228-00025",contractLabel:"Wartung <Gas> & Service"};
const params={body:"Guten Tag,\n\nIhre Unterlagen.",filenames:["Rechnung-20261228-00025.pdf"],references};

test("original logo is centered with email-safe alignment and responsive sizing",()=>{
 const {html}=renderMail(params);
 assert.match(html,/<td align="center" style="text-align:center;padding:24px 26px/);
 assert.ok(html.includes('src="'+mailBrand.logo+'"'));
 assert.match(html,/width="220" style="display:block;margin:0 auto;width:220px;max-width:100%;height:auto/);
});

test("references use a single full-width cell per row instead of competing columns",()=>{
 const {html,text}=renderMail(params);
 const block=html.match(/<table role="presentation"[^>]*table-layout:fixed[^>]*>(.*?)<\/table>/)?.[1];
 assert.ok(block);
 const rows=[...block.matchAll(/<tr>(.*?)<\/tr>/g)].map(m=>m[1]);
 assert.equal(rows.length,4);
 const labels=["Kundennummer","Serviceauftragsnummer","Rechnungsnummer","Wartungsvertrag"];
 for(let i=0;i<rows.length;i++){
  assert.equal((rows[i].match(/<td\b/g)||[]).length,1);
  assert.ok(rows[i].includes(labels[i]+'</div><div'));
  assert.ok(rows[i].includes("word-break:normal;overflow-wrap:anywhere"));
 }
 assert.ok(rows[1].includes(references.orderNumber));
 assert.ok(rows[2].includes(references.invoiceNumber));
 assert.ok(rows[3].includes("Wartung &lt;Gas&gt; &amp; Service"));
 assert.ok(text.includes("Rechnungsnummer: "+references.invoiceNumber));
 assert.ok(text.includes("Wartungsvertrag: "+references.contractLabel));
});

test("test and real email use the same reference layout; empty references omit it",()=>{
 const real=renderMail(params);
 const demo=renderMail({...params,test:true});
 const block=(html:string)=>html.match(/<table role="presentation"[^>]*table-layout:fixed[^>]*>.*?<\/table>/)?.[0];
 assert.ok(block(real.html));
 assert.equal(block(real.html),block(demo.html));
 assert.match(demo.html,/TEST – ausschließlich/);
 assert.doesNotMatch(real.html,/TEST – ausschließlich/);
 assert.equal(block(renderMail({...params,references:{}}).html),undefined);
 assert.ok(real.html.includes(params.filenames[0]));
});
