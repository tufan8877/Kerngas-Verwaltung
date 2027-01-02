import {test} from "node:test";
import {strict as assert} from "node:assert";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ServiceMaintenanceDates,ServiceMaintenanceOverview} from "../client/src/components/ServiceMaintenanceOverview";
import {resolveServiceMaintenance} from "../shared/service-maintenance-overview";

const day="2027-01-02";
const order={id:1,customerId:10,deviceId:101,type:"Wartung",status:"done",scheduledOn:"2026-12-24",workDone:null};
const device={id:101,customerId:10,lastServiceOn:"2026-02-01",nextServiceOn:"2027-02-01"};
const plan={customerId:10,deviceId:101,status:"active",nextDueOn:"2027-12-24",intervalMonths:12};
const invoice={orderId:1,customerId:10,status:"issued",issuedOn:"2027-01-01",customerSnapshot:JSON.stringify({serviceDate:"2026-12-23"})};

test("actual invoice date and stored plan win over stale device dates or calculated intervals",()=>{
 const view=resolveServiceMaintenance(order,device,[plan],[invoice],day);
 assert.deepEqual(view,{lastOn:"2026-12-23",nextOn:"2027-12-24",lastSource:"Leistungsdatum der zugehörigen Rechnung",nextSource:"Hinterlegt in der Wartungsplanung"});
 const html=renderToStaticMarkup(React.createElement(ServiceMaintenanceDates,{data:view}));
 assert.match(html,/23\.12\.2026/);assert.match(html,/24\.12\.2027/);assert.doesNotMatch(html,/01\.02\.2027|01\.02\.2026/);
});
test("two reports/devices with same model remain independently scoped and show their own dates",()=>{
 const second={...order,id:2,customerId:20,deviceId:202,scheduledOn:"2026-12-20"};
 const secondDevice={...device,id:202,customerId:20};
 const secondPlan={...plan,customerId:20,deviceId:202,nextDueOn:"2027-12-20"};
 const view=resolveServiceMaintenance(second,secondDevice,[plan,secondPlan],[invoice],day);
 assert.equal(view.lastOn,"2026-12-20");assert.equal(view.nextOn,"2027-12-20");
 assert.equal(resolveServiceMaintenance(second,{...device},[plan,secondPlan],[invoice],day).nextOn,null);
});
test("explicit dates of the opened original service report take priority; no calculation",()=>{
 const workDone="Technische Überprüfung – Gerät: Muster\n\nWeitere Messwerte / Anlagendaten:\n- Letzte Wartung – 2026-12-22\n- Nächste Wartung – 2027-08-03";
 const view=resolveServiceMaintenance({...order,workDone},device,[plan],[invoice],day);
 assert.equal(view.lastOn,"2026-12-22");assert.equal(view.nextOn,"2027-08-03");assert.equal(view.nextSource,"Im Servicebericht eingetragen");
});
test("no invented dates if maintenance is missing; existing planned date remains visible",()=>{
 const empty=resolveServiceMaintenance({...order,scheduledOn:null},device,[],[],day);
 assert.equal(empty.lastOn,null);assert.equal(empty.nextOn,"2027-02-01");
 const html=renderToStaticMarkup(React.createElement(ServiceMaintenanceDates,{data:empty}));
 assert.match(html,/Nicht dokumentiert/);assert.match(html,/01\.02\.2027/);
 const blank=resolveServiceMaintenance({id:3,customerId:10,type:"Wartung",status:"open",scheduledOn:"2026-12-01"},null,[],[],day);
 assert.equal(blank.lastOn,null);assert.equal(blank.nextOn,null);
 const unassigned=renderToStaticMarkup(React.createElement(ServiceMaintenanceOverview,{deviceId:null,data:blank}));
 assert.match(unassigned,/Bitte ein Gasgerät zuordnen/);
});
test("repair dates and invoice issue dates are not maintenance dates; conflicting actual dates stay unknown",()=>{
 const repair=resolveServiceMaintenance({...order,type:"Reparatur"},device,[plan],[invoice],day);
 assert.equal(repair.lastOn,null);
 const secondInvoice={...invoice,customerSnapshot:JSON.stringify({serviceDate:"2026-12-21"})};
 assert.equal(resolveServiceMaintenance(order,device,[plan],[invoice,secondInvoice],day).lastOn,null);
 assert.equal(resolveServiceMaintenance({...order,scheduledOn:null},device,[plan],[{...invoice,customerSnapshot:"{}"}],day).lastOn,null);
});
