import {test} from "node:test";
import {strict as assert} from "node:assert";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ServiceMaintenanceDates,ServiceMaintenanceOverview} from "../client/src/components/ServiceMaintenanceOverview";
test("report shows the same 6/12-month maintenance dates as the device sticker",()=>{
 const data={maintenance:{lastOn:"2027-01-02",nextOn:"2028-01-02"},stickerInterval:6 as const};
 const html=renderToStaticMarkup(React.createElement(ServiceMaintenanceDates,{data}));
 assert.match(html,/Letzte Wartung/);assert.match(html,/02\.01\.2027/);assert.match(html,/Nächste Wartung/);assert.match(html,/02\.07\.2027/);assert.match(html,/Wartungsintervall: 6 Monate/);
 assert.match(html,/Hinterlegter Termin in der Wartungsplanung/);
 const standard=renderToStaticMarkup(React.createElement(ServiceMaintenanceDates,{data:{maintenance:data.maintenance}}));
 assert.match(standard,/02\.01\.2028/);assert.match(standard,/12 Monate/);assert.doesNotMatch(standard,/Hinterlegter Termin/);
});
test("no invented dates if maintenance is missing; existing planned date remains visible",()=>{
 const html=renderToStaticMarkup(React.createElement(ServiceMaintenanceDates,{data:{maintenance:{lastOn:null,nextOn:null}}}));
 assert.match(html,/Nicht dokumentiert/);assert.match(html,/Nicht hinterlegt/);
 const planned=renderToStaticMarkup(React.createElement(ServiceMaintenanceDates,{data:{maintenance:{lastOn:null,nextOn:"2027-07-14"}}}));
 assert.match(planned,/14\.07\.2027/);
 const unassigned=renderToStaticMarkup(React.createElement(ServiceMaintenanceOverview,{deviceId:null}));
 assert.match(unassigned,/Bitte ein Gasgerät zuordnen/);
});
