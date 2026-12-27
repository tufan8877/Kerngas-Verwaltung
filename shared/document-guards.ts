// Shared document policy. Never authorize a permanent deletion of an issued invoice.
export function mayDeleteDraft(invoice:{status:string;number?:string|null;issuedOn?:string|null},hasPayments:boolean,hasDocuments:boolean){
 return invoice.status==="draft"&&!invoice.number&&!invoice.issuedOn&&!hasPayments&&!hasDocuments;
}
type DocumentRow=Record<string,unknown>;
export const signatureFields=["customerSignature","technicianSignature"] as const;
export function isSigned(row:DocumentRow){return signatureFields.some(k=>Boolean(row[k]));}
export function signedOrderChangeAllowed(current:DocumentRow,patch:DocumentRow){
 if(!isSigned(current))return true;
 return Object.entries(patch).every(([key,value])=>{
  if(value===current[key])return true;
  if(signatureFields.some(k=>k===key))return !current[key]&&Boolean(value);
  // Finish an already-signed open appointment; never reopen or cancel a signed report.
  if(key==="status")return ["open","in_progress"].includes(String(current.status))&&value==="done";
  return false;
 });
}
export function validServiceDate(value:unknown){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const d=new Date(value+"T12:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
export function invoiceServiceInfo(snapshot:Record<string,unknown>|null|undefined,fallbackDate?:string|null,fallbackNumber?:string|null){
 // Only legacy records lack these keys; do not mutate a newly issued document's data.
 return {date:typeof snapshot?.serviceDate==="string"?snapshot.serviceDate:fallbackDate,
  orderNumber:typeof snapshot?.orderNumber==="string"?snapshot.orderNumber:fallbackNumber};
}
