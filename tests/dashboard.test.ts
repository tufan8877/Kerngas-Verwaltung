import {test} from "node:test";
import {strict as assert} from "node:assert";
import {addMonths,completedMaintenanceDate,dueMaintenance,maintenanceLimit,maintenanceUpdate,openReceivables,viennaDate} from "../shared/dashboard";
const device={id:1,customerId:10,manufacturer:"Vaillant",model:"ecoTEC",lastServiceOn:"2026-01-31",nextServiceOn:"2027-01-31"};
const contract={id:1,customerId:10,deviceId:1,title:"Jährliche Wartung",status:"active",startOn:"2026-01-31",nextDueOn:"2027-01-31",intervalMonths:12};
test("open receivables exclude paid, draft, void and fully covered invoices; sort by due date",()=>{
 const invoices=[{id:1,status:"issued",grossCents:17900,dueOn:"2027-01-10"},{id:2,status:"issued",grossCents:15000,dueOn:"2026-12-27"},{id:3,status:"paid",grossCents:10000,dueOn:"2026-12-22"},{id:4,status:"void",grossCents:20000,dueOn:"2026-12-22"},{id:5,status:"draft",grossCents:50000,dueOn:null},{id:6,status:"issued",grossCents:1000,dueOn:"2026-12-28"}];
 const payments=[{invoiceId:2,amountCents:5000},{invoiceId:3,amountCents:10000},{invoiceId:6,amountCents:1000}];
 const rows=openReceivables(invoices,payments,"2026-12-28");
 assert.deepEqual(rows.map(i=>[i.id,i.balanceCents,i.overdue]),[[2,10000,true],[1,17900,false]]);
 assert.equal(rows.reduce((s,i)=>s+i.balanceCents,0),27900);
 assert.deepEqual(openReceivables(invoices,[...payments,{invoiceId:2,amountCents:10000}],"2026-12-28").map(i=>i.id),[1]);
});
test("maintenance includes overdue, today and day 30, excludes day 31, deduplicates linked devices and sorts",()=>{
 const devices=[{...device,nextServiceOn:"2026-12-20"},{...device,id:2,nextServiceOn:"2027-01-27"},{...device,id:3,nextServiceOn:"2027-01-28"},{...device,id:4,nextServiceOn:"2026-12-28"},{...device,id:5,nextServiceOn:null},{...device,id:6,nextServiceOn:"2026-12-24"}];
 const contracts=[{...contract,nextDueOn:"2026-12-25"},{...contract,id:2,deviceId:4,status:"paused",nextDueOn:"2026-12-20"},{...contract,id:3,deviceId:6,status:"active",nextDueOn:"2027-02-01"},{...contract,id:4,deviceId:null,nextDueOn:"2027-01-15"}];
 assert.equal(maintenanceLimit("2026-12-28"),"2027-01-27");
 assert.deepEqual(dueMaintenance(devices,contracts,"2026-12-28").map(r=>[r.source,r.id,r.overdue]),[["contract",1,true],["device",4,false],["contract",4,false],["device",2,false]]);
 assert.equal(viennaDate(new Date("2026-12-28T23:30:00Z")),"2026-12-29");
});
test("only completed linked maintenance with a nonfuture date advances; month ends and leap years are safe",()=>{
 const order={type:"Wartung",status:"done",deviceId:1,scheduledOn:"2026-12-28"};
 assert.equal(completedMaintenanceDate(order,"2026-12-28"),"2026-12-28");
 assert.equal(completedMaintenanceDate({...order,scheduledOn:null},"2026-12-28"),"2026-12-28");
 for(const patch of [{status:"open"},{type:"Reparatur"},{type:"Störung"},{deviceId:null},{scheduledOn:"2026-12-29"}])assert.equal(completedMaintenanceDate({...order,...patch},"2026-12-28"),null);
 assert.equal(addMonths("2027-01-31",1),"2027-02-28");
 assert.equal(addMonths("2028-01-31",1),"2028-02-29");
 assert.equal(addMonths("2028-02-29",12),"2029-02-28");
});
test("completion advances only linked active started contracts using their intervals, preserves newer dates",()=>{
 const linked={...contract,intervalMonths:6,nextDueOn:"2026-12-28"};
 const update=maintenanceUpdate(device,[linked,{...linked,id:2,status:"paused"},{...linked,id:3,deviceId:null},{...linked,id:4,customerId:99},{...linked,id:5,startOn:"2027-01-01"}],"2026-12-28")!;
 assert.deepEqual(update,{device:{lastServiceOn:"2026-12-28",nextServiceOn:"2027-06-28"},contracts:[{id:1,nextDueOn:"2027-06-28"}]});
 assert.equal(maintenanceUpdate({...device,...update.device},[linked],"2026-12-28"),null);
 assert.equal(maintenanceUpdate({...device,lastServiceOn:"2027-01-01"},[linked],"2026-12-28"),null);
 assert.deepEqual(maintenanceUpdate(device,[],"2026-12-28")?.device,{lastServiceOn:"2026-12-28",nextServiceOn:"2027-12-28"});
 assert.equal(maintenanceUpdate({...device,nextServiceOn:"2028-01-01"},[],"2026-12-28")?.device.nextServiceOn,"2028-01-01");
});
