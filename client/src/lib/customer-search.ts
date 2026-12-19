import {customerNumber} from "../../../shared/customer-number";
export type CustomerRow = Record<string, any>;
type Lists = Record<string, CustomerRow[]>;
export type CustomerRecord = {
  customer: CustomerRow;
  devices: CustomerRow[];
  orders: CustomerRow[];
  invoices: CustomerRow[];
  contracts: CustomerRow[];
  payments: CustomerRow[];
  attachments: CustomerRow[];
  searchable: string;
  compact: string;
};
const normalize = (value: unknown) => String(value ?? "").toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(new RegExp("[^\\p{L}\\p{N}]+", "gu"), " ").trim();
const compact = (value: unknown) => normalize(value).replace(/ /g, "");
function fields(row: CustomerRow, keys: string[]) { return keys.map(k => row[k]).filter(v => v !== null && v !== undefined && v !== ""); }
export function buildCustomerRecords(lists: Lists): CustomerRecord[] {
  const records = (lists.customers || []).map(customer => ({customer, devices:[], orders:[], invoices:[], contracts:[], payments:[], attachments:[], searchable:"", compact:""} as CustomerRecord));
  const byCustomer = new Map(records.map(r => [Number(r.customer.id), r]));
  const owners = new Map<string, CustomerRecord>();
  records.forEach(r => owners.set("customer:" + r.customer.id, r));
  for (const [key, type] of [["devices","device"],["orders","order"],["invoices","invoice"],["contracts","contract"]] as const) {
    for (const row of lists[key] || []) {
      const record = byCustomer.get(Number(row.customerId));
      if (!record) continue;
      record[key].push(row);
      owners.set(type + ":" + row.id, record);
    }
  }
  for (const row of lists.payments || []) owners.get("invoice:" + row.invoiceId)?.payments.push(row);
  for (const row of lists.attachments || []) owners.get(row.relatedType + ":" + row.relatedId)?.attachments.push(row);
  for (const r of records) {
    const values = [
      customerNumber(r.customer),
      ...fields(r.customer, ["id","name","companyName","street","postalCode","city","stair","door","phone","email","notes"]),
      ...r.devices.flatMap(d => fields(d, ["manufacturer","model","serialNumber","location"])),
      ...r.orders.flatMap(o => [...fields(o, ["number","type","description","scheduledOn"]), "A-"+o.id]),
      ...r.invoices.flatMap(i => fields(i, ["number","customerSnapshot","issuedOn"])),
      ...r.contracts.flatMap(c => fields(c, ["title"])),
      ...r.payments.flatMap(p => fields(p, ["reference"])),
      ...r.attachments.flatMap(a => fields(a, ["filename"])),
    ];
    r.searchable = values.map(normalize).join(" ");
    r.compact = values.map(compact).join(" ");
  }
  return records;
}
export function searchCustomerRecords(records: CustomerRecord[], query: string): CustomerRecord[] {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (!terms.length) return query.trim() ? [] : records;
  const joined = compact(query);
  return records.filter(r => (joined.length >= 3 && r.compact.includes(joined)) || terms.every(t => r.searchable.includes(t) || r.compact.includes(t)));
}

