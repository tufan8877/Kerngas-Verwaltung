type DeviceInfo={id?:unknown;customerId?:unknown;manufacturer?:unknown;model?:unknown};
type OrderInfo={customerId?:unknown;deviceId?:unknown};
export const inspectionPrefix="Technische Überprüfung einer";
const clean=(value:unknown)=>String(value??"").trim();
const sameId=(a:unknown,b:unknown)=>!!clean(a)&&!!clean(b)&&Number(a)===Number(b);
export function invoiceDeviceLabel(order:OrderInfo|undefined,devices:DeviceInfo[],reportDevice?:string):string{
 if(!order||!clean(order.customerId))return "";
 const ownedDevices=devices.filter(d=>sameId(d.customerId,order.customerId));
 const label=(d:DeviceInfo|undefined)=>d?[clean(d.manufacturer),clean(d.model)].filter(Boolean).join(" "):"";
 const report=clean(reportDevice);
 const reportLabel=report.toLowerCase()==="nicht angegeben"?"":report;
 if(clean(order.deviceId))return label(ownedDevices.find(d=>sameId(d.id,order.deviceId)))||reportLabel;
 return reportLabel||(ownedDevices.length===1?label(ownedDevices[0]):"");
}
export function defaultInspectionDescription(device:string):string{
 return [inspectionPrefix,clean(device)].filter(Boolean).join(" ");
}
export type InvoiceLine={description:string;quantity:number;unitPrice:number;autoDescription?:boolean};
export function defaultInvoiceLine():InvoiceLine{
 return {description:inspectionPrefix,quantity:1,unitPrice:179,autoDescription:true};
}
export function resolveInvoiceLine(line:InvoiceLine,device:string):InvoiceLine{
 return line.autoDescription?{...line,description:defaultInspectionDescription(device)}:line;
}
