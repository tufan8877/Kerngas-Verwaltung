import {test} from "node:test";
import {strict as assert} from "node:assert";
import {invoiceDeviceLabel,defaultInvoiceLine,resolveInvoiceLine} from "../client/src/lib/invoice-description";
const a={id:1,customerId:7,manufacturer:"Junkers",model:"HG 15 WK 19 E"};
const b={id:2,customerId:7,manufacturer:"Vaillant",model:"VCW"};
const c={id:3,customerId:8,manufacturer:"Wolf",model:"CGB"};
test("prefills selected device and switches with service order",()=>{
 const line=defaultInvoiceLine();
 assert.equal(resolveInvoiceLine(line,invoiceDeviceLabel({customerId:7,deviceId:1},[a,b,c])).description,"Technische Überprüfung einer Junkers HG 15 WK 19 E");
 assert.equal(resolveInvoiceLine(line,invoiceDeviceLabel({customerId:7,deviceId:2},[a,b,c])).description,"Technische Überprüfung einer Vaillant VCW");
 assert.equal(line.unitPrice,179);
});
test("manual edits and deletions remain unchanged",()=>{
 const line={...defaultInvoiceLine(),description:"Eigene Leistung",autoDescription:false};
 assert.equal(resolveInvoiceLine(line,"Wolf CGB").description,"Eigene Leistung");
 assert.equal(resolveInvoiceLine({...line,description:""},"Wolf CGB").description,"");
});
test("no guessed model for multiple or unrelated devices; use report or unique customer device",()=>{
 assert.equal(invoiceDeviceLabel({customerId:7},[a,b,c]),"");
 assert.equal(invoiceDeviceLabel({customerId:7,deviceId:3},[a,b,c]),"");
 assert.equal(invoiceDeviceLabel({customerId:7},[a,c]),"Junkers HG 15 WK 19 E");
 assert.equal(invoiceDeviceLabel({customerId:7},[a,b,c],"Bosch ZWB"),"Bosch ZWB");
 assert.equal(invoiceDeviceLabel(undefined,[a]),"");
});
