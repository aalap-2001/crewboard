/** The US holidays that move or are fixed, worked out from the year so nobody has to enter them. */

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Easter Sunday for a year (the Christian calendar, Meeus/Jones/Butcher method). */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/** Good Friday: two days before Easter Sunday. */
export function goodFriday(year: number): string {
  const { month, day } = easterSunday(year);
  const d = new Date(Date.UTC(year, month - 1, day - 2));
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Thanksgiving: the fourth Thursday of November. */
export function thanksgiving(year: number): string {
  const firstDow = new Date(Date.UTC(year, 10, 1)).getUTCDay(); // 0 = Sunday
  const firstThursday = 1 + ((4 - firstDow + 7) % 7);
  return iso(year, 11, firstThursday + 21);
}

/** Look ids of the holidays on a date (YYYY-MM-DD) that need no entry in the calendar: New Year's Day and the US ones. */
export function usThemesOn(date: string): string[] {
  const year = Number(date.slice(0, 4));
  const out: string[] = [];
  if (date === iso(year, 1, 1)) out.push("new_year");
  if (date === goodFriday(year)) out.push("good_friday");
  if (date === iso(year, 10, 31)) out.push("halloween");
  if (date === thanksgiving(year)) out.push("thanksgiving");
  if (date === iso(year, 12, 25)) out.push("christmas");
  return out;
}

/** Today's date (YYYY-MM-DD) in a time zone, so someone in New York and someone in Hyderabad each get their own day. */
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  const fmt = (tz?: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  try {
    return fmt(timeZone || undefined);
  } catch {
    return fmt(undefined); // an unknown zone name: fall back to this device's own day
  }
}
