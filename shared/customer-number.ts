// The customer number is derived from immutable, already persisted fields.
// Format mirrors service orders: YYYYDDMM + unique, zero-padded customer ID.
const dateParts = new Intl.DateTimeFormat("en-GB", {
 timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit"
});
export function customerNumber(customer:Record<string,unknown>):string {
 const id=Number(customer.id);
 if(!Number.isSafeInteger(id)||id<1)return "";
 const suffix=String(id).padStart(5,"0");
 const raw=customer.createdAt;
 const date=raw instanceof Date?raw:typeof raw==="string"?new Date(raw):null;
 if(!date||!Number.isFinite(date.getTime()))return "K-"+suffix;
 const parts=Object.fromEntries(dateParts.formatToParts(date).map(p=>[p.type,p.value]));
 return parts.year+parts.day+parts.month+suffix;
}
export function findCustomerByNumber<T extends Record<string,unknown>>(customers:T[],query:string):T|undefined {
 const number=query.trim().toUpperCase().replace(/\s/g,"");
 if(!number)return undefined;
 const matches=customers.filter(c=>customerNumber(c)===number);
 return matches.length===1?matches[0]:undefined;
}
export function customerAddress(customer:Record<string,unknown>):string {
 const {street,stair,door,postalCode,city}=customer;
 return [street,stair?"Stiege "+stair:null,door?"Top "+door:null,[postalCode,city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}
