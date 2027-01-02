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
