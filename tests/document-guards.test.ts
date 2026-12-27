import {test} from "node:test";
import {strict as assert} from "node:assert";
import {isSigned,mayDeleteDraft,signedOrderChangeAllowed,validServiceDate,invoiceServiceInfo} from "../shared/document-guards";

test("only unnumbered, unissued drafts without payments or documents can be deleted",()=>{
 const draft={status:"draft",number:null,issuedOn:null};
 assert.equal(mayDeleteDraft(draft,false,false),true);
 for(const status of ["issued","paid","void","unknown"])assert.equal(mayDeleteDraft({...draft,status},false,false),false);
 assert.equal(mayDeleteDraft({...draft,number:"R-01"},false,false),false);
 assert.equal(mayDeleteDraft({...draft,issuedOn:"2026-12-27"},false,false),false);
 assert.equal(mayDeleteDraft(draft,true,false),false);
 assert.equal(mayDeleteDraft(draft,false,true),false);
});
test("signed order content, existing signatures, cancellation and reopening are protected",()=>{
 const row={customerId:1,deviceId:2,workDone:"Original",findings:"Befund",status:"open",customerSignature:"original",technicianSignature:null};
 assert.equal(isSigned(row),true);
 for(const patch of [{workDone:"Neu"},{findings:"Neu"},{customerId:2},{deviceId:3},{customerSignature:null},{customerSignature:"new"},{status:"cancelled"},{status:"in_progress"},{scheduledOn:"2027-01-01"}]){
  assert.equal(signedOrderChangeAllowed(row,patch),false,JSON.stringify(patch));
 }
 assert.equal(signedOrderChangeAllowed(row,{technicianSignature:"second",status:"done"}),true);
 assert.equal(signedOrderChangeAllowed({...row,status:"done"},{status:"open"}),false);
 assert.equal(signedOrderChangeAllowed(row,{workDone:"Original"}),true);
 assert.equal(signedOrderChangeAllowed({...row,customerSignature:null},{workDone:"updated",customerSignature:"signature"}),true);
});
test("real calendar dates only",()=>{
 for(const value of ["2026-02-29","2027-04-31","2026-13-01","27.12.2026","",undefined])assert.equal(validServiceDate(value),false);
 assert.equal(validServiceDate("2028-02-29"),true);
 assert.equal(validServiceDate("2026-12-27"),true);
});
test("issued invoice date and order number stay fixed despite later edits",()=>{
 assert.deepEqual(invoiceServiceInfo({serviceDate:"2026-12-27",orderNumber:"A-1"},"2027-01-02","A-9"),{date:"2026-12-27",orderNumber:"A-1"});
 assert.deepEqual(invoiceServiceInfo({},"2026-12-01","A-3"),{date:"2026-12-01",orderNumber:"A-3"});
});
