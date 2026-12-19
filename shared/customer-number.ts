// Permanent customer number, independent of service and invoice numbering.
// Derived from the existing unique customer ID; no data migration required.
export function customerNumber(customer:Record<string,unknown>):string {
 const id=Number(customer.id);
 if(!Number.isSafeInteger(id)||id<1)return "";
 return "K-"+String(id).padStart(5,"0");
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
