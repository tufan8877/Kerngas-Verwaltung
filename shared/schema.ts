import {pgTable,serial,integer,text,date,timestamp,uniqueIndex,index,jsonb} from "drizzle-orm/pg-core";

const created = () => timestamp("created_at",{withTimezone:true}).defaultNow().notNull();

export const customers=pgTable("kg_customers",{
 id:serial("id").primaryKey(),kind:text("kind").notNull().default("private"),
 name:text("name").notNull(),companyName:text("company_name"),street:text("street").notNull().default(""),
 postalCode:text("postal_code").notNull().default(""),city:text("city").notNull().default("Wien"),
 stair:text("stair"),door:text("door"),phone:text("phone"),email:text("email"),notes:text("notes"),createdAt:created()
});
export const devices=pgTable("kg_devices",{
 id:serial("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),
 manufacturer:text("manufacturer").notNull(),model:text("model").notNull().default(""),
 serialNumber:text("serial_number"),manufactureYear:integer("manufacture_year"),
 powerKw:text("power_kw"),location:text("location"),lastServiceOn:date("last_service_on"),
 nextServiceOn:date("next_service_on"),notes:text("notes"),createdAt:created()
},t=>[index("kg_devices_customer_idx").on(t.customerId)]);
export const orders=pgTable("kg_orders",{
 id:serial("id").primaryKey(),number:text("number"),customerId:integer("customer_id").notNull().references(()=>customers.id),
 deviceId:integer("device_id").references(()=>devices.id),type:text("type").notNull().default("Wartung"),
 scheduledOn:date("scheduled_on"),arrivalFrom:text("arrival_from"),arrivalTo:text("arrival_to"),status:text("status").notNull().default("open"),
 description:text("description").notNull().default(""),findings:text("findings").notNull().default(""),
 workDone:text("work_done").notNull().default(""),technician:text("technician").notNull().default(""),
 laborMinutes:integer("labor_minutes").notNull().default(0),materialNotes:text("material_notes"),
 customerSignature:text("customer_signature"),technicianSignature:text("technician_signature"),
 createdAt:created()
},t=>[index("kg_orders_customer_idx").on(t.customerId),uniqueIndex("kg_orders_number_unique").on(t.number)]);
export const contracts=pgTable("kg_contracts",{
 id:serial("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),
 deviceId:integer("device_id").references(()=>devices.id),title:text("title").notNull().default("Jährliche Wartung"),
 startOn:date("start_on").notNull(),nextDueOn:date("next_due_on").notNull(),
 intervalMonths:integer("interval_months").notNull().default(12),feeGrossCents:integer("fee_gross_cents").notNull().default(0),
 status:text("status").notNull().default("active"),notes:text("notes"),createdAt:created()
});
export const invoices=pgTable("kg_invoices",{
 id:serial("id").primaryKey(),customerId:integer("customer_id").notNull().references(()=>customers.id),
 orderId:integer("order_id").references(()=>orders.id),number:text("number"),
 issuedOn:date("issued_on"),dueOn:date("due_on"),status:text("status").notNull().default("draft"),
 taxMode:text("tax_mode").notNull().default("unset"),customerSnapshot:text("customer_snapshot"),
 companySnapshot:text("company_snapshot"),notes:text("notes"),
 netCents:integer("net_cents").notNull().default(0),vatCents:integer("vat_cents").notNull().default(0),
 grossCents:integer("gross_cents").notNull().default(0),createdAt:created()
},t=>[uniqueIndex("kg_invoices_number_unique").on(t.number)]);
export const invoiceItems=pgTable("kg_invoice_items",{
 id:serial("id").primaryKey(),invoiceId:integer("invoice_id").notNull().references(()=>invoices.id),
 description:text("description").notNull(),quantityHundredths:integer("quantity_hundredths").notNull(),
 unitPriceCents:integer("unit_price_cents").notNull(),totalCents:integer("total_cents").notNull()
},t=>[index("kg_invoice_items_invoice_idx").on(t.invoiceId)]);
export const invoiceSequences=pgTable("kg_invoice_sequences",{
 year:integer("year").primaryKey(),lastValue:integer("last_value").notNull().default(0)
});
export const payments=pgTable("kg_payments",{
 id:serial("id").primaryKey(),invoiceId:integer("invoice_id").notNull().references(()=>invoices.id),
 paidOn:date("paid_on").notNull(),amountCents:integer("amount_cents").notNull(),
 method:text("method").notNull(),reference:text("reference"),createdAt:created()
},t=>[index("kg_payments_invoice_idx").on(t.invoiceId)]);
export const expenses=pgTable("kg_expenses",{
 id:serial("id").primaryKey(),supplier:text("supplier").notNull(),description:text("description").notNull(),
 category:text("category").notNull().default("Sonstiges"),issuedOn:date("issued_on").notNull(),
 paidOn:date("paid_on"),grossCents:integer("gross_cents").notNull(),vatCents:integer("vat_cents").notNull().default(0),
 method:text("method").notNull().default("bank"),notes:text("notes"),createdAt:created()
});
export const settings=pgTable("kg_settings",{
 id:integer("id").primaryKey(),companyName:text("company_name").notNull(),
 address:text("address").notNull().default(""),phone:text("phone").notNull().default(""),
 email:text("email").notNull().default(""),website:text("website").notNull().default(""),
 iban:text("iban").notNull().default(""),bic:text("bic").notNull().default(""),uid:text("uid").notNull().default(""),
 taxMode:text("tax_mode").notNull().default("unset"),
 invoicePrefix:text("invoice_prefix").notNull().default("KG"),
 footer:text("footer").notNull().default("")
});
export const attachments=pgTable("kg_attachments",{
 id:serial("id").primaryKey(),relatedType:text("related_type").notNull(),relatedId:integer("related_id").notNull(),
 filename:text("filename").notNull(),storagePath:text("storage_path").notNull(),
 mimeType:text("mime_type").notNull(),size:integer("size").notNull(),createdAt:created()
});
export const auditEvents=pgTable("kg_audit_events",{
 id:serial("id").primaryKey(),actor:text("actor").notNull(),entity:text("entity").notNull(),
 entityId:integer("entity_id").notNull(),action:text("action").notNull(),summary:text("summary"),
 createdAt:created()
});

// Retired demo data: retained only to avoid dropping the existing isolated table. No runtime routes use it.
export const testCases=pgTable("kg_test_cases",{
 id:serial("id").primaryKey(),
 data:jsonb("data").$type<Record<string,unknown>>().notNull(),
 createdAt:created()
});
