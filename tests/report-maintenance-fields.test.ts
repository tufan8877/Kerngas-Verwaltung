import {test} from "node:test";
import {strict as assert} from "node:assert";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {blankInspection,formatInspection,parseInspection,InspectionEditor} from "../client/src/App";
import {projectMaintenance,projectService} from "../shared/device-pass";
import {recordedReportMaintenance,reportedStickerKey,stickerNextDate} from "../shared/maintenance-sticker";

test("new fields are editable date inputs in the actual measurement section",()=>{
 const html=renderToStaticMarkup(React.createElement(InspectionEditor,{report:blankInspection(),interval:6,onChange:()=>{}}));
 const section=html.slice(html.indexOf("Weitere Messwerte / Anlagendaten"),html.indexOf("Mängel / Beanstandungen (optional)"));
 assert.match(section,/Letzte Wartung<\/span><input type="date"/);
 assert.match(section,/Nächste Wartung<\/span><input type="date"/);
 assert.match(section,/6 Monaten vorgeschlagen/);
});
test("date fields are saved in original report, round-trip correctly, old reports keep exact text",()=>{
 const report={...blankInspection(),device:"Mustergerät",extraMeasurements:{lastFlue:"2026-12-01",lastMaintenance:"2027-01-02",nextMaintenance:"2027-07-14"}};
 const source=formatInspection(report);
 assert.match(source,/- Letzte Wartung – 2027-01-02/);
 assert.match(source,/- Nächste Wartung – 2027-07-14/);
 assert.equal(parseInspection(source)?.extraMeasurements?.nextMaintenance,"2027-07-14");
 assert.equal(formatInspection(parseInspection(source)!),source);
 const old=formatInspection({...blankInspection(),device:"Altgerät",extraMeasurements:{lastFlue:"2026-12-01"}});
 assert.doesNotMatch(old,/- Letzte Wartung – /);
 assert.equal(formatInspection(parseInspection(old)!),old);
 assert.deepEqual(recordedReportMaintenance(old),{lastOn:null,nextOn:null});
});
test("completed report dates feed the QR and sticker without reading private notes",()=>{
 const report={...blankInspection(),device:"Mustergerät",extraMeasurements:{lastMaintenance:"2027-01-02",nextMaintenance:"2027-07-14"}};
 const source=formatInspection(report);
 const order={id:1,type:"Wartung",status:"done",scheduledOn:"2027-01-02",createdOn:"2027-01-02",workDone:source};
 const entry=projectService(order,null,"2027-01-02")!;
 assert.deepEqual(entry.reportedMaintenance,{lastOn:"2027-01-02",nextOn:"2027-07-14"});
 assert.ok(entry.measurements?.some(m=>m.label==="Nächste Wartung"&&m.value==="14.07.2027"));
 const projected=projectMaintenance({lastOn:"2027-01-02",nextOn:"2028-01-02"},[entry],"2027-01-02");
 assert.equal(projected.reportedNextOn,"2027-07-14");assert.equal(projected.nextOn,"2027-07-14");
 assert.equal(stickerNextDate(projected.reportedNextOn),"2027-07-14");
 assert.equal(stickerNextDate(undefined),null); // never infer from last date or interval
 assert.equal(stickerNextDate("2028-07-14"),"2028-07-14");
 assert.equal(projectService({...order,status:"open"},null,"2027-01-02"),null);
 assert.deepEqual(recordedReportMaintenance("Technische Überprüfung – Gerät: Test\n\nWeitere Arbeiten / Hinweise:\nprivate\n\nWeitere Messwerte / Anlagendaten:\n- Letzte Wartung – 2027-01-02"),{lastOn:null,nextOn:null});
});
test("invalid and future last maintenance and backwards next dates are not exposed as valid",()=>{
 const report="Technische Überprüfung – Gerät: Test\n\nWeitere Messwerte / Anlagendaten:\n- Letzte Wartung – 2027-02-30\n- Nächste Wartung – 2027-13-01";
 assert.deepEqual(recordedReportMaintenance(report),{lastOn:null,nextOn:null});
 const future=report.replace("2027-02-30","2027-02-01").replace("2027-13-01","2027-07-01");
 const entry=projectService({id:1,type:"Reparatur",status:"done",scheduledOn:"2027-01-02",createdOn:"2027-01-02",workDone:future},null,"2027-01-02")!;
 assert.equal(entry.reportedMaintenance,undefined);
 assert.equal(recordedReportMaintenance(report.replace("2027-02-30","2027-01-02").replace("2027-13-01","2026-12-31")).nextOn,null);
});

test("pickerl uses exact next date from newest completed report regardless of device date or interval",()=>{
 const mk=(last:string,next:string,scheduledOn:string)=>projectService({id:1,type:"Reparatur",status:"done",scheduledOn,createdOn:scheduledOn,workDone:formatInspection({...blankInspection(),device:"Mustergerät",extraMeasurements:{lastMaintenance:last,nextMaintenance:next}})},null,"2027-01-02")!;
 const newer=mk("","2027-12-24","2027-01-02"),older=mk("2026-01-01","2027-01-01","2026-12-01");
 const date=projectMaintenance({lastOn:"2026-01-01",nextOn:"2027-01-01"},[newer,older],"2027-01-02");
 assert.equal(stickerNextDate(date.reportedNextOn),"2027-12-24");
 const withDifferentLast=mk("2026-01-01","2027-12-20","2027-01-02");
 assert.equal(stickerNextDate(projectMaintenance({lastOn:"2026-12-08",nextOn:"2027-01-01"},[withDifferentLast],"2027-01-02").reportedNextOn),"2027-12-20");
 const planOnly=projectMaintenance({lastOn:"2026-01-01",nextOn:"2027-12-24"},[],"2027-01-02");
 assert.equal(stickerNextDate(planOnly.reportedNextOn),null);
 assert.equal(stickerNextDate("2027-02-30"),null);
});
