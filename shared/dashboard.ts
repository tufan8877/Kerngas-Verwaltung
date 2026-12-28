import {validServiceDate} from "./document-guards";
export type DueMaintenance={source:"contract"|"device";id:number;customerId:number;deviceId:number|null;title:string;dueOn:string;overdue:boolean};
type Device={id:number;customerId:number;manufacturer:string;model:string;nextServiceOn:string|null;lastServiceOn:string|null};
type Contract={id:number;customerId:number;deviceId:number|null;title:string;status:string;nextDueOn:string;startOn:string;intervalMonths:number};
type Invoice={id:number;status:string;grossCents:number;dueOn:string|null};
export function viennaDate(now=new Date()){return now.toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});}
export function maintenanceLimit(day:string){const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+30);return d.toISOString().slice(0,10);}
export function deviceTitle(device:Pick<Device,"manufacturer"|"model">){return [device.manufacturer,device.model].filter(Boolean).join(" ").trim()||"Gasgerät";}
export function openReceivables<T extends Invoice>(invoices:T[],payments:{invoiceId:number;amountCents:number}[],day:string){
 const paid=new Map<number,number>();for(const p of payments)paid.set(p.invoiceId,(paid.get(p.invoiceId)||0)+p.amountCents);
 return invoices.filter(i=>i.status==="issued").map(i=>({...i,paidCents:paid.get(i.id)||0,balanceCents:Math.max(0,i.grossCents-(paid.get(i.id)||0)),overdue:!!i.dueOn&&i.dueOn<day})).filter(i=>i.balanceCents>0).sort((a,b)=>(a.dueOn||"9999-12-31").localeCompare(b.dueOn||"9999-12-31")||a.id-b.id);
}
export function dueMaintenance(devices:Device[],contracts:Contract[],day:string):DueMaintenance[]{
 const limit=maintenanceLimit(day);
 const active=contracts.filter(c=>c.status==="active");
 const covered=new Set(active.filter(c=>c.deviceId!==null).map(c=>c.customerId+":"+c.deviceId));
 const entries:DueMaintenance[]=[];
 for(const c of active)if(validServiceDate(c.nextDueOn)&&c.nextDueOn<=limit)entries.push({source:"contract",id:c.id,customerId:c.customerId,deviceId:c.deviceId,title:c.title,dueOn:c.nextDueOn,overdue:c.nextDueOn<day});
 for(const d of devices)if(!covered.has(d.customerId+":"+d.id)&&d.nextServiceOn&&validServiceDate(d.nextServiceOn)&&d.nextServiceOn<=limit)entries.push({source:"device",id:d.id,customerId:d.customerId,deviceId:d.id,title:deviceTitle(d),dueOn:d.nextServiceOn,overdue:d.nextServiceOn<day});
 return entries.sort((a,b)=>a.dueOn.localeCompare(b.dueOn)||a.source.localeCompare(b.source)||a.id-b.id);
}
export function addMonths(day:string,months:number){const d=new Date(day+"T12:00:00Z"),date=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(date,last));return d.toISOString().slice(0,10);}
export function completedMaintenanceDate(order:{type:string;status:string;deviceId:number|null;scheduledOn:string|null},day:string){
 if(order.status!=="done"||order.type!=="Wartung"||!order.deviceId)return null;
 const date=order.scheduledOn||day;return validServiceDate(date)&&date<=day?date:null;
}
// Never move a more recent recorded service or a deliberately later due date backwards.
export function maintenanceUpdate(device:Device,contracts:Contract[],serviceDate:string){
 if(device.lastServiceOn&&device.lastServiceOn>=serviceDate)return null;
 const eligible=contracts.filter(c=>c.status==="active"&&c.deviceId===device.id&&c.customerId===device.customerId&&c.startOn<=serviceDate&&Number.isInteger(c.intervalMonths)&&c.intervalMonths>0&&c.intervalMonths<=120);
 const nextContracts=eligible.map(c=>({id:c.id,nextDueOn:[c.nextDueOn,addMonths(serviceDate,c.intervalMonths)].sort().at(-1)!}));
 const next=nextContracts.length?nextContracts.map(c=>c.nextDueOn).sort()[0]:addMonths(serviceDate,12);
 return {device:{lastServiceOn:serviceDate,nextServiceOn:device.nextServiceOn&&device.nextServiceOn>next?device.nextServiceOn:next},contracts:nextContracts};
}
