import {validServiceDate,isSigned} from "./document-guards";
import {recordedReportMaintenance} from "./maintenance-sticker";

type Row=Record<string,unknown>;
export type ServiceMaintenanceView={
 lastOn:string|null;
 nextOn:string|null;
 lastSource:string|null;
 nextSource:string|null;
};
const sameId=(a:unknown,b:unknown)=>Number.isSafeInteger(Number(a))&&Number(a)>0&&Number(a)===Number(b);
const date=(v:unknown):string|null=>typeof v==="string"&&validServiceDate(v)?v:null;
function snapshotDate(invoice:Row):string|null{
 try{
  const snapshot=typeof invoice.customerSnapshot==="string"?JSON.parse(invoice.customerSnapshot):invoice.customerSnapshot;
  return date(snapshot?.serviceDate);
 }catch{return null;}
}

// A report-specific read-only view. Never use another customer's records, the latest
// device history, an invoice issue date, or a date computed from a maintenance interval.
export function resolveServiceMaintenance(order:Row,device:Row|null|undefined,contracts:Row[],invoices:Row[],today:string):ServiceMaintenanceView{
 const report=recordedReportMaintenance(order.workDone);
 let lastOn=report.lastOn&&report.lastOn<=today?report.lastOn:null;
 let lastSource=lastOn?"Im Servicebericht eingetragen":null;
 const validDevice=!!device&&sameId(device.id,order.deviceId)&&sameId(device.customerId,order.customerId);
 const maintenanceType=order.type==="Wartung"||order.type==="Überprüfung";
 // An explicit issued invoice service date is the actual performed date, not the
 // invoice issue date. Conflicting invoice dates are never guessed from.
 if(!lastOn&&maintenanceType&&order.status!=="cancelled"&&validDevice){
  const issuedDates=Array.from(new Set(invoices.filter(i=>sameId(i.orderId,order.id)&&sameId(i.customerId,order.customerId)&&["issued","paid"].includes(String(i.status))).map(snapshotDate).filter((d):d is string=>!!d&&d<=today)));
  if(issuedDates.length===1){lastOn=issuedDates[0];lastSource="Leistungsdatum der zugehörigen Rechnung";}
  else if(issuedDates.length===0&&(order.status==="done"||isSigned(order))){
   const scheduled=date(order.scheduledOn);
   if(scheduled&&scheduled<=today){lastOn=scheduled;lastSource="Gespeicherter Termin dieses Serviceberichts";}
  }
 }
 let nextOn=report.nextOn&&(!lastOn||report.nextOn>lastOn)?report.nextOn:null;
 let nextSource=nextOn?"Im Servicebericht eingetragen":null;
 if(!nextOn&&validDevice){
  const linked=contracts.filter(c=>c.status==="active"&&sameId(c.deviceId,order.deviceId)&&sameId(c.customerId,order.customerId));
  const planned=linked.map(c=>date(c.nextDueOn)).filter((d):d is string=>!!d&&(!lastOn||d>lastOn)).sort()[0];
  const saved=date(device?.nextServiceOn);
  if(planned){nextOn=planned;nextSource="Hinterlegt in der Wartungsplanung";}
  else if(saved&&(!lastOn||saved>lastOn)){nextOn=saved;nextSource="Hinterlegt beim Gasgerät";}
 }
 return {lastOn,nextOn,lastSource,nextSource};
}
