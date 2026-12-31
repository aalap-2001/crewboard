import { addDaysISO } from "../dates";
import type { AnnouncementLite } from "./detect";
import { sameOccasion } from "./names";

/** The festival logos in public/festival-logos, by the holiday's name. Other spellings are recognised (names.ts). */
const LOGOS: { name: string; file: string }[] = [
  { name: "New Year's Day", file: "new-year" },
  { name: "Bhogi", file: "bhogi" },
  { name: "Sankranti", file: "sankranti" },
  { name: "Republic Day", file: "republic-day" },
  { name: "Maha Shivratri", file: "maha-shivratri" },
  { name: "Holi", file: "holi" },
  { name: "Ugadi", file: "ugadi" },
  { name: "Ram Navami", file: "ram-navami" },
  { name: "Labour Day", file: "labour-day" },
  { name: "Raksha Bandhan", file: "raksha-bandhan" },
  { name: "Janmashtami", file: "janmashtami" },
  { name: "Ganesh Chaturthi", file: "ganesh-chaturthi" },
  { name: "Dussehra", file: "dussehra" },
  { name: "Diwali", file: "diwali" },
  { name: "Christmas Day", file: "christmas" },
];

export interface FestivalLogo {
  file: string;
  name: string;
}

/** The logo for a day: today's festival, or tomorrow's (it changes the day before, like the banner). Null on a normal day. */
export function logoFor(today: string, announcements: AnnouncementLite[]): FestivalLogo | null {
  for (const date of [today, addDaysISO(today, 1)]) {
    const names = announcements.filter((a) => a.kind !== "birthday" && a.date === date).map((a) => a.name);
    // These two are on the same date every year, so they need no entry in the calendar.
    if (date.endsWith("-01-01")) names.push("New Year's Day");
    if (date.endsWith("-12-25")) names.push("Christmas Day");
    const found = LOGOS.find((l) => names.some((n) => sameOccasion(n, l.name) && !(l.file === "new-year" && !date.endsWith("-01-01"))));
    if (found) return found;
  }
  return null;
}
