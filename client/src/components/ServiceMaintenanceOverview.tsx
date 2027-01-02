import React,{useEffect} from "react";
import {CalendarDays} from "lucide-react";
import {stickerDate,stickerInterval,type StickerInterval} from "../../../shared/maintenance-sticker";
import type {ServiceMaintenanceView} from "../../../shared/service-maintenance-overview";

export function ServiceMaintenanceDates({data}:{data:ServiceMaintenanceView}){
 return <><div className="pass-maintenance-grid">
  <div><span>Wartungsdatum (dieser Bericht)</span><strong>{data.lastOn?stickerDate(data.lastOn):"Nicht dokumentiert"}</strong>{data.lastSource&&<small>{data.lastSource}</small>}</div>
  <div><span>Nächste Wartung</span><strong>{data.nextOn?stickerDate(data.nextOn):"Nicht hinterlegt"}</strong>{data.nextSource&&<small>{data.nextSource}</small>}</div>
 </div><p className="subtle">Gespeicherte Daten dieses Serviceberichts und seiner Wartungsplanung. Keine automatische Datumsberechnung. Das Datum für das Pickerl wird separat eingegeben.</p></>;
}

// Dates are read from the selected order and its stored planning, never from current
// device history. The existing authenticated endpoint only loads the preference used
// in the service-report date-entry suggestion.
export function ServiceMaintenanceOverview({deviceId,data,onInterval}:{deviceId:number|null;data:ServiceMaintenanceView;onInterval?:(id:number,value:StickerInterval)=>void}){
 useEffect(()=>{
  if(!deviceId||!onInterval)return;
  const controller=new AbortController();let current=true;
  void fetch("/api/device-passes/"+deviceId,{credentials:"same-origin",cache:"no-store",signal:controller.signal})
   .then(async response=>{if(!response.ok)throw new Error("Intervall nicht verfügbar");return response.json() as Promise<{stickerInterval?:StickerInterval}>;})
   .then(result=>{if(current)onInterval(deviceId,stickerInterval(result.stickerInterval));})
   .catch(()=>{/* Existing dates remain usable even if the optional interval is unavailable. */});
  return()=>{current=false;controller.abort();};
 },[deviceId]);
 return <section className="panel pass-maintenance field wide" aria-label="Wartungsübersicht">
  <div className="panel-title"><h3><CalendarDays size={18} style={{verticalAlign:"middle",marginRight:6}}/>Wartungsübersicht</h3></div>
  {!deviceId&&!data.lastOn&&!data.nextOn?<p className="subtle">Bitte ein Gasgerät zuordnen oder die Wartungsdaten im Servicebericht erfassen.</p>:<ServiceMaintenanceDates data={data}/>}
 </section>;
}
