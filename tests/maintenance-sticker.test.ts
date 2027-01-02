import {test} from "node:test";
import {strict as assert} from "node:assert";
import {nextStickerMaintenance,stickerInterval} from "../shared/maintenance-sticker";
import {projectMaintenance,projectService} from "../shared/device-pass";
test("sticker defaults to 12 months and only accepts a 6 or 12 month interval",()=>{
  for (const value of [undefined,null,12,"6",0,3,-6]) assert.equal(stickerInterval(value),12);
  assert.equal(stickerInterval(6),6);
});
test("next maintenance uses calendar months, including year rollover and leap days",()=>{
  assert.equal(nextStickerMaintenance("2027-01-02",12),"2028-01-02");
  assert.equal(nextStickerMaintenance("2027-01-02",6),"2027-07-02");
  assert.equal(nextStickerMaintenance("2027-08-31",6),"2028-02-29");
  assert.equal(nextStickerMaintenance("2028-02-29",12),"2029-02-28");
  assert.equal(nextStickerMaintenance("2026-08-31",6),"2027-02-28");
});
test("no fabricated date when the service has no valid recorded date",()=>{
  for(const date of [null,undefined,"","2027-02-30","2027-13-01","2027-01-00","02.01.2027"])assert.equal(nextStickerMaintenance(date,12),null);
});
test("uses latest documented maintenance, not repair date or open appointments",()=>{
  const base={id:1,type:"Wartung",status:"done",scheduledOn:"2026-12-29",createdOn:"2026-12-28",workDone:null};
  const history=[projectService(base,null,"2027-01-02")!,projectService({...base,id:2,type:"Reparatur",scheduledOn:"2027-01-01"},null,"2027-01-02")!];
  assert.equal(projectService({...base,status:"open"},null,"2027-01-02"),null);
  const dates=projectMaintenance({nextOn:"2027-06-01"},history,"2027-01-02");
  assert.equal(nextStickerMaintenance(dates.lastOn,12),"2027-12-29");
  assert.equal(nextStickerMaintenance(dates.lastOn,6),"2027-06-29");
  assert.equal(dates.nextOn,"2027-06-01");
});
