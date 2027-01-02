import React,{useEffect,useState} from "react";
import {CalendarDays} from "lucide-react";
import {nextStickerMaintenance,stickerNextDate,stickerDate,stickerInterval,type StickerInterval} from "../../../shared/maintenance-sticker";
import type {PublicMaintenance} from "../../../shared/device-pass";

type MaintenanceResult={maintenance?:PublicMaintenance;stickerInterval?:StickerInterval;stickerOverride?:string|null};
type State={kind:"loading"}|{kind:"ready";data:MaintenanceResult}|{kind:"error"};

export function ServiceMaintenanceDates({data}:{data:MaintenanceResult}){
 const last=data.maintenance?.lastOn||null;
 const interval=stickerInterval(data.stickerInterval);
 const calculated=nextStickerMaintenance(last,interval);
 const recorded=data.maintenance?.nextOn||null;
 const next=stickerNextDate(last,interval,data.maintenance?.reportedNextOn,data.stickerOverride)||recorded;
 return <><div className="pass-maintenance-grid">
  <div><span>Letzte Wartung</span><strong>{last?stickerDate(last):"Nicht dokumentiert"}</strong></div>
  <div><span>Nächste Wartung</span><strong>{next?stickerDate(next):"Nicht hinterlegt"}</strong>{calculated&&<small>Wartungsintervall: {interval} Monate</small>}</div>
 </div>{!data.maintenance?.reportedNextOn&&calculated&&recorded&&recorded!==calculated&&<p className="subtle">Hinterlegter Termin in der Wartungsplanung: <b>{stickerDate(recorded)}</b>.</p>}
 <p className="subtle">Aktueller Gerätestand; die nächste Wartung wird wie beim Wartungspickerl berechnet. Bereits gespeicherte Berichte und Termine werden nicht geändert.</p></>;
}

// Read-only, from the same authenticated device-pass source and interval as the label.
export function ServiceMaintenanceOverview({deviceId,onInterval}:{deviceId:number|null;onInterval?:(id:number,value:StickerInterval)=>void}){
 const [state,setState]=useState<State>({kind:"loading"});
 useEffect(()=>{
  if(!deviceId)return;
  const controller=new AbortController();let current=true;
  setState({kind:"loading"});
  void fetch("/api/device-passes/"+deviceId,{credentials:"same-origin",cache:"no-store",signal:controller.signal})
   .then(async response=>{if(!response.ok)throw new Error("Wartungsdaten nicht verfügbar");return response.json() as Promise<MaintenanceResult>;})
   .then(data=>{if(current){setState({kind:"ready",data});onInterval?.(deviceId,stickerInterval(data.stickerInterval));}})
   .catch(()=>{if(current)setState({kind:"error"});});
  return()=>{current=false;controller.abort();};
 },[deviceId]);
 return <section className="panel pass-maintenance field wide" aria-label="Wartungsübersicht">
  <div className="panel-title"><h3><CalendarDays size={18} style={{verticalAlign:"middle",marginRight:6}}/>Wartungsübersicht</h3></div>
  {!deviceId?<p className="subtle">Bitte ein Gasgerät zuordnen, damit die Wartungsdaten angezeigt werden.</p>:state.kind==="loading"?<p className="subtle" role="status">Wartungsdaten werden geladen …</p>:state.kind==="error"?<p className="subtle" role="status">Wartungsdaten momentan nicht verfügbar. Bitte den Bericht erneut öffnen.</p>:<ServiceMaintenanceDates data={state.data}/>}
 </section>;
}
