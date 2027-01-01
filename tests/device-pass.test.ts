import {test} from "node:test";
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import QRCode from "qrcode";
import {passTokenPattern,projectService,publicDeviceSchema,safeChecklist,safeSupplement} from "../shared/device-pass";
const report="Technische Überprüfung – Gerät: Testname mit privater Adresse\n\nSicherheits- und Dichtheitskontrolle:\n- Gasanschluss – dicht\n- Sicherheitsventil (SV) – in Ordnung\n- Abgasrohr – nicht erfasst\n\nWartungsarbeiten:\n- Zünd- und Hauptbrenner gereinigt – durchgeführt\n- Wärmetauscher und Lamellen gereinigt – durchgeführt bei Frau Testname\n\nMängel / Beanstandungen:\nGeheim: Frau Testname, private@example.com, Beispielstraße 12\n- Warmwasser-Probebetrieb – in Ordnung";
const order={id:123,customerId:777,customerName:"Testname",type:"Wartung",status:"done",scheduledOn:"2026-12-29",createdOn:"2026-12-29",workDone:report,findings:"private@example.com",materialNotes:"PRIVATE Adresse",technician:"Technikername",customerSignature:"PRIVAT",number:"202612290001"};
test("public projection returns only whitelisted technical data and never raw report fields or identifiers",()=>{
 const p=projectService(order,{parts:["Zündelektrode"],works:["Reinigung"]},"2027-01-01")!;
 assert.deepEqual(Object.keys(p).sort(),["checks","date","parts","recordedDate","type","works"].sort());
 assert.deepEqual(p.checks,[{label:"Gasanschluss",result:"dicht"},{label:"Sicherheitsventil (SV)",result:"in Ordnung"},{label:"Zünd- und Hauptbrenner gereinigt",result:"durchgeführt"}]);
 for(const v of ["Testname","private@example.com","Beispielstraße","PRIVAT","Technikername","202612290001","777","123"])assert.ok(!JSON.stringify(p).includes(v));
 assert.deepEqual(p.parts,["Zündelektrode"]);
 assert.equal(projectService({...order,status:"open"},null,"2027-01-01"),null);
 assert.equal(projectService({...order,status:"cancelled"},null,"2027-01-01"),null);
 assert.equal(projectService({...order,type:"Testname"},null,"2027-01-01")?.type,"Sonstiges");
 assert.equal(projectService({...order,scheduledOn:"2027-02-01"},null,"2027-01-01")?.date,null);
 assert.deepEqual(safeChecklist("Frau Testname\n- Gasanschluss – dicht"),[]);
 assert.deepEqual(safeSupplement({parts:["Testname"],works:[]}),{parts:[],works:[]});
});
test("device validation excludes extra properties and rejects obvious contact data",()=>{
 const device={manufacturer:"Vaillant",model:"VCW AT 174",year:2005,powerKw:24};
 assert.ok(publicDeviceSchema.safeParse(device).success);
 assert.ok(!publicDeviceSchema.safeParse({...device,customerId:1}).success);
 assert.ok(!publicDeviceSchema.safeParse({...device,model:"private@example.com"}).success);
 assert.ok(!publicDeviceSchema.safeParse({...device,model:"A\nTestname"}).success);
});
test("random token QR has a quiet zone and contains only an opaque link",async()=>{
 const token=randomBytes(24).toString("base64url");assert.ok(passTokenPattern.test(token));assert.ok(!passTokenPattern.test("123"));
 const url="https://kerngas-verwaltung.example/geraetepass#"+token;
 const png=await QRCode.toBuffer(url,{errorCorrectionLevel:"M",margin:4,scale:7});assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
});
test("public endpoint registered before authentication, administration after it; privacy protections in migration",()=>{
 const route=readFileSync(new URL("../server/routes.ts",import.meta.url),"utf8");assert.ok(route.indexOf("registerPublicDevicePass(app)")<route.indexOf('app.use("/api",requireAdmin)'));assert.ok(route.indexOf('app.use("/api",requireAdmin)')<route.indexOf("registerAdminDevicePass(app)"));
 const migration=readFileSync(new URL("../server/device-pass-db.ts",import.meta.url),"utf8");assert.match(migration,/ENABLE ROW LEVEL SECURITY/);assert.match(migration,/REVOKE ALL ON TABLE kg_pass_private\.kg_device_passes FROM anon/);assert.match(migration,/ON DELETE CASCADE/);
 const publicHandler=readFileSync(new URL("../server/device-pass.ts",import.meta.url),"utf8").split("export function registerAdminDevicePass")[0];assert.match(publicHandler,/WHERE token=\$1 AND enabled=1/);assert.doesNotMatch(publicHandler,/SELECT \*/);assert.match(publicHandler,/noindex, nofollow, noarchive/);
});

test("separately approved material and remarks appear with corrected service date, original report stays private",async()=>{
 const {supplementSchema,hasKnownCustomerData}=await import("../shared/device-pass");
 const supplement={parts:["Zündelektrode"],works:["Bauteilwechsel"],material:"Zündelektrode, Art.-Nr. 1181097, 1 Stück",remarks:"Elektrode erneuert, anschließend Funktionsprüfung dokumentiert.",performedOn:"2026-12-30"};
 assert.ok(supplementSchema.safeParse(supplement).success);
 const publicEntry=projectService(order,supplement,"2027-01-01")!;assert.equal(publicEntry.date,"2026-12-30");assert.equal(publicEntry.material,supplement.material);assert.equal(publicEntry.remarks,supplement.remarks);assert.ok(!JSON.stringify(publicEntry).includes("private@example.com"));
 assert.ok(!supplementSchema.safeParse({...supplement,remarks:"Kontakt private@example.com"}).success);
 assert.ok(!supplementSchema.safeParse({...supplement,material:"Frau Mustermann"}).success);
 assert.ok(hasKnownCustomerData("Rückmeldung an Mustermann",{name:"Max Mustermann",street:"Teststraße 15"}));
 assert.ok(hasKnownCustomerData("Teststraße",{name:"Max Mustermann",street:"Teststraße 15"}));
 assert.ok(!hasKnownCustomerData(supplement.material,{name:"Max Mustermann",street:"Teststraße 15"}));
 assert.deepEqual(safeSupplement({parts:[],works:[],remarks:"private@example.com"}),{parts:[],works:[]});
});

test("report material and remarks appear automatically without an additional entry; private lines are suppressed",()=>{
 const source={...order,privacyContext:{name:"Anna Mustermann",street:"Musterstraße 12",phone:"0676 1234567",email:"anna@example.com",technician:"Max Prüfer",order_number:"202612290001",serial_number:"123456789"},materialNotes:"1x Zündelektrode, Art.-Nr. 1181097\nBrennerdichtung erneuert\nAdresse Musterstraße 12",findings:"Elektrode defekt, erneuert.\nBei Anna Mustermann ausgetauscht\nZündkabel getauscht Peter Müller\nKontakt anna@example.com",workDone:"Technische Überprüfung – Gerät: Anna Mustermann\n\nWartungsarbeiten:\n- Zünd- und Hauptbrenner gereinigt – durchgeführt\n\nMängel / Beanstandungen:\nWärmetauscher verschmutzt\n\nWeitere Arbeiten / Hinweise:\nZündelektrode ausgetauscht und Funktionsprüfung durchgeführt\n\nAbschließende Beurteilung:\nVertraulich\n\nErgänzende Beurteilung / Maßnahmen:\nGerät läuft wieder einwandfrei."};
 const p=projectService(source,null,"2027-01-01")!;
 assert.equal(p.material,"1x Zündelektrode, Art.-Nr. 1181097\nBrennerdichtung erneuert");
 assert.equal(p.remarks,"Elektrode defekt, erneuert.\nWärmetauscher verschmutzt\nZündelektrode ausgetauscht und Funktionsprüfung durchgeführt\nGerät läuft wieder einwandfrei.");
 assert.ok(!JSON.stringify(p).includes("Mustermann"));assert.ok(!JSON.stringify(p).includes("Müller"));assert.ok(!JSON.stringify(p).includes("Vertraulich"));
 const updated=projectService({...source,materialNotes:"Umwälzpumpe getauscht"},null,"2027-01-01")!;
 assert.equal(updated.material,"Umwälzpumpe getauscht");assert.equal(updated.date,"2026-12-29");
 assert.equal(projectService({...source,materialNotes:"Anna Mustermann"},null,"2027-01-01")?.material,undefined);
 const ui=readFileSync(new URL("../client/src/components/DevicePass.tsx",import.meta.url),"utf8");assert.doesNotMatch(ui,/SupplementEditor|Als Vorlage übernehmen|Technische Angaben freigeben und speichern/);
});

test("the original material/remarks field is copied verbatim even with unfamiliar technical terms and part identifiers",()=>{
 const source={...order,privacyContext:{name:"Max Mustermann",street:"Musterstraße 12",email:"private@example.com",phone:"0676 1234567",technician:"Leo Prüfer"},workDone:"",findings:"3-Wege-Umschaltventil hängt beim Umschalten. Fehler F.75 nach Reset verschwunden.",materialNotes:"Material: 1x Hydraulik-Kartusche VCW 123/ABC-990\nMembransatz XY-782 montiert, danach Probelauf.\nBemerkung: beim zweiten Start kein Fehler mehr.\nMax Mustermann\nAdresse: Musterstraße 12"};
 const entry=projectService(source,null,"2027-01-01")!;
 assert.equal(entry.material,"Material: 1x Hydraulik-Kartusche VCW 123/ABC-990\nMembransatz XY-782 montiert, danach Probelauf.\nBemerkung: beim zweiten Start kein Fehler mehr.");
 assert.equal(entry.remarks,source.findings);
 assert.ok(!JSON.stringify(entry).includes("Mustermann"));assert.ok(!JSON.stringify(entry).includes("Musterstraße"));
});

test("the public history renders the actual combined material and remarks field even for demo text",async()=>{
 const React=(await import("react")).default;
 const {renderToStaticMarkup}=await import("react-dom/server");
 const {Historie}=await import("../client/src/components/DevicePass");
 const entry=projectService({...order,privacyContext:{name:"Test Kunde"},workDone:"",findings:"Test Befund",materialNotes:"Test Material: Spezialdichtung QX-7. Bemerkung: getauscht."},null,"2027-01-01")!;
 const html=renderToStaticMarkup(React.createElement(Historie,{entries:[entry]}));
 assert.match(html,/Material \/ Bemerkungen/);
 assert.match(html,/Test Material: Spezialdichtung QX-7. Bemerkung: getauscht./);
 assert.match(html,/Test Befund/);
 assert.match(html,/29.12.2026/);
});

test("material and remarks are below the final technical checklist item",async()=>{
 const React=(await import("react")).default;
 const {renderToStaticMarkup}=await import("react-dom/server");
 const {Historie}=await import("../client/src/components/DevicePass");
 const entry=projectService({...order,privacyContext:{name:"Test Kunde"},workDone:"Technische Überprüfung – Gerät: Gastherme\n\nAbschlusskontrolle:\n- Abschließende Funktionsüberprüfung – durchgeführt\n- Anlagenbetreiber über Arbeiten / Mängel informiert – durchgeführt",findings:"Wartung abgeschlossen",materialNotes:"Dichtung erneuert"},null,"2027-01-01")!;
 const html=renderToStaticMarkup(React.createElement(Historie,{entries:[entry]}));
 const last=html.indexOf("Anlagenbetreiber über Arbeiten / Mängel informiert");
 const mat=html.indexOf("Material / Bemerkungen");
 const remarks=html.indexOf("Weitere technische Bemerkungen");
 assert.ok(last>=0&&mat>last&&remarks>mat);
 assert.match(html,/Dichtung erneuert/);
});

test("structured technical measurements retain values and units, not household meter or private notes",async()=>{
 const {safeMeasurements}=await import("../shared/device-pass");
 const work="Technische Überprüfung – Gerät: Gastherme\n\nAbschlusskontrolle:\n- Anlagenbetreiber über Arbeiten / Mängel informiert – durchgeführt\n\nMesswerte – Gasarmaturdruck:\n- Messstatus – gemessen\n- Ruhedruck – 20,5 mbar\n- Fließdruck – 18,2 mbar\n\nWeitere Messwerte / Anlagendaten:\n- Letzte Abgasmessung – 2026-10-12\n- Gaszählerstand – 45678,9 m³\n- Gemessene Gasmenge – 39,8 l/min\n- Heizungsanlagendruck – 1,4 bar\n\nWeitere Arbeiten / Hinweise:\nMesswerte – Gasarmaturdruck:\n- Fließdruck – 999 mbar\nTestname";
 assert.deepEqual(safeMeasurements(work),[
  {label:"Gasarmaturdruck – Messstatus",value:"gemessen"},{label:"Ruhedruck",value:"20,5 mbar"},{label:"Fließdruck",value:"18,2 mbar"},
  {label:"Gemessene Gasmenge",value:"39,8 l/min"},{label:"Heizungsanlagendruck",value:"1,4 bar"},{label:"Letzte Abgasmessung",value:"12.10.2026"}]);
 const entry=projectService({...order,workDone:work,privacyContext:{name:"Testname"}},null,"2027-01-01")!;
 assert.ok(entry.measurements?.some(m=>m.label==="Fließdruck"));
 assert.ok(!JSON.stringify(entry.measurements).includes("45678"));
 assert.deepEqual(safeMeasurements(work.replace("Messstatus – gemessen","Messstatus – nicht gemessen")).filter(m=>["Ruhedruck","Fließdruck"].includes(m.label)),[]);
 assert.ok(!safeMeasurements(work.replace("20,5 mbar","private@example.com mbar")).some(m=>m.label==="Ruhedruck"));
 assert.deepEqual(safeMeasurements("private@example.com\nMesswerte – Gasarmaturdruck:\n- Messstatus – gemessen"),[]);
});

test("maintenance overview uses actual completed maintenance dates, not repair dates or invented due dates",async()=>{
 const {projectMaintenance}=await import("../shared/device-pass");
 const maintenance=projectService({...order,type:"Wartung",scheduledOn:"2026-12-29"},null,"2027-01-01")!;
 const repair=projectService({...order,type:"Reparatur",scheduledOn:"2026-12-31"},null,"2027-01-01")!;
 assert.deepEqual(projectMaintenance({lastOn:"2026-10-01",nextOn:"2027-12-29",contractDueOn:"2027-10-29"},[repair,maintenance],"2027-01-01"),{lastOn:"2026-12-29",nextOn:"2027-10-29"});
 assert.deepEqual(projectMaintenance({lastOn:"2028-01-01",nextOn:"2026-02-01"},[maintenance],"2027-01-01"),{lastOn:"2026-12-29",nextOn:null});
 assert.deepEqual(projectMaintenance({},[repair],"2027-01-01"),{lastOn:null,nextOn:null});
 assert.deepEqual(projectMaintenance({lastOn:"2026-02-15",nextOn:"2027-02-15"},[],"2027-01-01"),{lastOn:"2026-02-15",nextOn:"2027-02-15"});
});

test("maintenance cards and exact measurement values render, material and remarks remain at bottom",async()=>{
 const React=(await import("react")).default;
 const {renderToStaticMarkup}=await import("react-dom/server");
 const {Historie,MaintenanceOverview}=await import("../client/src/components/DevicePass");
 const entry=projectService({...order,privacyContext:{name:"Test Kunde"},workDone:"Technische Überprüfung – Gerät: Gastherme\n\nAbschlusskontrolle:\n- Anlagenbetreiber über Arbeiten / Mängel informiert – durchgeführt\n\nMesswerte – Gasarmaturdruck:\n- Messstatus – gemessen\n- Ruhedruck – 20 mbar\n- Fließdruck – 19 mbar",materialNotes:"Dichtung erneuert",findings:"Wartung abgeschlossen"},null,"2027-01-01")!;
 const html=renderToStaticMarkup(React.createElement(Historie,{entries:[entry]}));
 assert.ok(html.indexOf("Dokumentierte Messwerte")>html.indexOf("Anlagenbetreiber über Arbeiten / Mängel informiert"));
 assert.ok(html.indexOf("Material / Bemerkungen")>html.indexOf("19 mbar"));
 assert.match(html,/Dichtung erneuert/);
 const cards=renderToStaticMarkup(React.createElement(MaintenanceOverview,{maintenance:{lastOn:"2026-12-29",nextOn:"2027-12-29"}}));
 assert.match(cards,/Letzte Wartung/);assert.match(cards,/29.12.2026/);assert.match(cards,/29.12.2027/);
});

test("access details and multiline access credentials stay private, technical text is unchanged",async()=>{
 const {automaticTechnicalText}=await import("../shared/device-pass");
 const context={name:"Max Mustermann",street:"Musterstraße 12"};
 const privateLines=["Schlüssel liegt im Briefkasten.","Lisa Beispiel holt den Schlüssel.","Türcode 1234","Haustür-Code: 2468","Zugangscode:\n7890","Schlüssel:\nbei Lisa Beispiel","Schlüssel liegt\nunter der Matte","Kennwort: XYabc","Wohnungstür unversperrt","Schluessel bei Nachbar hinterlegt","Zutritt über den Innenhof"];
 const safe="Zündelektrode, Art.-Nr. 1181097\nSchlüsselweite 13 mm\nFehlercode F.28\nCode: F.28\nPIN-Stecker an der Platine geprüft\nDichtung erneuert";
 for(const line of privateLines)assert.equal(automaticTechnicalText(line,context),undefined,line);
 assert.equal(automaticTechnicalText(safe,context),safe);
 assert.equal(automaticTechnicalText("Dichtung erneuert\nTürcode:\n1234\nZündelektrode erneuert",context),"Dichtung erneuert\nZündelektrode erneuert");
 const entry=projectService({...order,privacyContext:context,workDone:"Schlüssel liegt im Briefkasten.\nElektrode erneuert",findings:"Zugangscode: 4567\nGerät läuft einwandfrei",materialNotes:safe+"\nLisa Beispiel holt den Schlüssel."},null,"2027-01-01")!;
 assert.equal(entry.material,safe);assert.equal(entry.remarks,"Gerät läuft einwandfrei\nElektrode erneuert");
 const serialized=JSON.stringify(entry);assert.doesNotMatch(serialized,/Briefkasten|Lisa Beispiel|4567|Zugangscode/);
 const ui=readFileSync(new URL("../client/src/App.tsx",import.meta.url),"utf8");assert.match(ui,/Datenschutz beim QR-Gerätepass/);assert.match(ui,/Der automatische Filter kann nicht alle privaten Angaben erkennen/);
});
