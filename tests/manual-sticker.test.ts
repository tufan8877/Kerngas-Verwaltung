import {test} from "node:test";
import {strict as assert} from "node:assert";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {ManualStickerDateField} from "../client/src/components/DevicePass";
import {stickerNextDate} from "../shared/maintenance-sticker";

test("manual picker field is empty until a date is explicitly selected",()=>{
 const blank=renderToStaticMarkup(React.createElement(ManualStickerDateField,{value:"",onChange:()=>{}}));
 assert.match(blank,/aria-label="Nächste Wartung \(Pickerl\)" type="date" value=""/);
 assert.equal(stickerNextDate(""),null);assert.equal(stickerNextDate("2028-04-19"),"2028-04-19");assert.equal(stickerNextDate("2027-02-30"),null);
 const filled=renderToStaticMarkup(React.createElement(ManualStickerDateField,{value:"2028-04-19",onChange:()=>{}}));
 assert.match(filled,/value="2028-04-19"/);
});
test("sticker source has no automatic fallback or outer frame",()=>{
 const component=readFileSync(new URL("../client/src/components/DevicePass.tsx",import.meta.url),"utf8");
 assert.match(component,/nextOn=stickerNextDate\(manualStickerDate\)/);
 assert.match(component,/setManualStickerDate\(""\)/);
 assert.match(component,/labelKey=url\?\(combined\?\(nextOn\?/);
 assert.match(component,/if\(!labelKey\)return/);
 const renderer=readFileSync(new URL("../client/src/components/maintenance-sticker.ts",import.meta.url),"utf8");
 assert.doesNotMatch(renderer,/Letzte Wartung|roundRect|\.stroke\(/);
 assert.match(renderer,/NÄCHSTE WARTUNG/);
 assert.match(renderer,/stickerDate\(next\),261,48,true/);
});
