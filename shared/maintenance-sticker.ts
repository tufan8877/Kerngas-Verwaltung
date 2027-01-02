import {validServiceDate} from "./document-guards";
export type StickerInterval = 6 | 12;
export const DEFAULT_STICKER_INTERVAL: StickerInterval = 12;
export function stickerInterval(value: unknown): StickerInterval {
  return value === 6 ? 6 : DEFAULT_STICKER_INTERVAL;
}

// Calendar months, not 180/365 days; clamp the day at month end.
export function nextStickerMaintenance(lastOn: string | null | undefined, interval: StickerInterval): string | null {
  if (!lastOn || !/^\d{4}-\d{2}-\d{2}$/.test(lastOn)) return null;
  const [year, month, day] = lastOn.split("-").map(Number);
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 ||
      day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  const targetMonth = month - 1 + stickerInterval(interval);
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12 + 1;
  const targetDay = Math.min(day, new Date(Date.UTC(targetYear, normalizedMonth, 0)).getUTCDate());
  return [targetYear, String(normalizedMonth).padStart(2, "0"), String(targetDay).padStart(2, "0")].join("-");
}

export function stickerDate(date: string): string {
  return date.split("-").reverse().join(".");
}

// Optional, narrowly parsed dates from the original structured service report (never free-text remarks).
export function recordedReportMaintenance(text:unknown):{lastOn:string|null;nextOn:string|null}{
 const dates:{lastOn:string|null;nextOn:string|null}={lastOn:null,nextOn:null};
 if(typeof text!=="string"||!text.startsWith("Technische Überprüfung – Gerät: "))return dates;
 const sections=text.split(/\r?\n\r?\n/);
 const boundary=sections.findIndex(s=>/^(Mängel \/ Beanstandungen|Weitere Arbeiten \/ Hinweise|Abschließende Beurteilung|Ergänzende Beurteilung \/ Maßnahmen):/.test(s));
 const section=sections.slice(0,boundary<0?sections.length:boundary).find(s=>s.startsWith("Weitere Messwerte / Anlagendaten:\n")||s.startsWith("Weitere Messwerte / Anlagendaten:\r\n"));
 if(!section)return dates;
 for(const line of section.split(/\r?\n/).slice(1)){
  const match=/^- (Letzte Wartung|Nächste Wartung) – (\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})$/.exec(line);
  if(match){const date=match[2].includes(".")?match[2].split(".").reverse().join("-"):match[2];if(nextStickerMaintenance(date,12))dates[match[1]==="Letzte Wartung"?"lastOn":"nextOn"]=date;}
 }
 if(dates.lastOn&&dates.nextOn&&dates.nextOn<=dates.lastOn)dates.nextOn=null;
 return dates;
}
export function reportedStickerKey(lastOn:string|null|undefined,reportedNext:string|null|undefined){
 return lastOn&&reportedNext&&nextStickerMaintenance(lastOn,12)&&nextStickerMaintenance(reportedNext,12)&&reportedNext>lastOn?lastOn+"|"+reportedNext:null;
}
// The printed date is exactly the date documented in a completed service report.
// Interval preferences only suggest dates while editing a report, never at print time.
export function stickerNextDate(reportedNext:unknown):string|null{
 return typeof reportedNext==="string"&&validServiceDate(reportedNext)?reportedNext:null;
}
