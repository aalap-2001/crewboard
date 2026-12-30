import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, writeBatch, setDoc, type FirestoreError, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";
import { idConverter } from "./firestore";
import { addDaysISO } from "./dates";
import { matchThemes } from "./celebrations/names";
import type { AnnouncementDoc, AnnouncementKind } from "./types";

type OnError = (e: FirestoreError) => void;

const col = collection(db, "announcements").withConverter(idConverter<AnnouncementDoc>());

export function watchAnnouncements(onNext: (a: AnnouncementDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(col, (s) => onNext(s.docs.map((d) => d.data())), onError);
}

export interface AnnouncementInput {
  kind: AnnouncementKind;
  name: string;
  /** Holidays: YYYY-MM-DD. Birthdays: any date in the right month and day (the year is ignored). */
  date: string;
  note: string;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "x";

/** The same person or holiday always gets the same id, so uploading a sheet again updates instead of duplicating. */
export function announcementId(a: AnnouncementInput) {
  return a.kind === "birthday" ? `b_${slug(a.name)}` : `${a.kind === "festival" ? "f" : a.kind === "optional" ? "o" : "h"}_${a.date}_${slug(a.name)}`;
}

function fields(uid: string, a: AnnouncementInput) {
  const [, m, d] = a.date.split("-").map(Number);
  return {
    kind: a.kind,
    name: a.name.trim().slice(0, 80),
    date: a.kind === "birthday" ? "" : a.date,
    month: a.kind === "birthday" ? m : 0,
    day: a.kind === "birthday" ? d : 0,
    note: a.note.trim().slice(0, 200),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

export function saveAnnouncement(uid: string, a: AnnouncementInput) {
  return setDoc(doc(db, "announcements", announcementId(a)), fields(uid, a));
}

export function deleteAnnouncement(id: string) {
  return deleteDoc(doc(db, "announcements", id));
}

// ---------- what is coming up ----------
export interface UpcomingItem {
  key: string;
  kind: AnnouncementKind;
  name: string;
  note: string;
  /** The day it happens (birthdays: the next time it comes round). */
  date: string;
  daysAway: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Birthdays and holidays in the next `days` days, soonest first; today's come first. */
export function upcoming(all: AnnouncementDoc[], today: string, days = 30): UpcomingItem[] {
  const end = addDaysISO(today, days);
  const year = Number(today.slice(0, 4));
  const out: UpcomingItem[] = [];
  for (const a of all) {
    let date = a.date;
    if (a.kind === "birthday") {
      if (!a.month || !a.day) continue;
      date = `${year}-${pad(a.month)}-${pad(a.day)}`;
      if (date < today) date = `${year + 1}-${pad(a.month)}-${pad(a.day)}`;
    }
    if (!date || date < today || date > end) continue;
    const daysAway = Math.round((new Date(date).getTime() - new Date(today).getTime()) / 86_400_000);
    out.push({ key: a.id, kind: a.kind, name: a.name, note: a.note, date, daysAway });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.name.localeCompare(y.name));
}

/** Holiday dates as a set, for working-day counts. */
export function holidaySet(all: AnnouncementDoc[]): Set<string> {
  return new Set(all.filter((a) => a.kind === "holiday" && a.date).map((a) => a.date));
}

// ---------- Excel ----------
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const str = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).trim();

interface ParsedDate {
  iso: string | null;
  month: number;
  day: number;
}

const WEEKDAY = /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s+/i;
const monthIndex = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;

/**
 * Reads a date from an Excel cell: a real date, an Excel serial number, 2026-12-25, 25/12/2026 (or 12/25/2026 when the
 * day is obviously the second part), 25.12.26, "25 Dec", "Dec 25", "25th December 2026" or "Fri, 25 Dec 2026".
 * Birthdays may leave the year out.
 */
function toDate(v: unknown): ParsedDate | null {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v.getTime())) {
    // Excel dates come back as UTC midnight (sometimes a millisecond off), so round to the day.
    const d = new Date(Math.round(v.getTime() / 86_400_000) * 86_400_000);
    return { iso: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }
  if (typeof v === "number" && v > 20_000 && v < 80_000) {
    // A date that arrived as an Excel serial number (days since 1899-12-30).
    return toDate(new Date(Math.round((v - 25569) * 86_400_000)));
  }
  const s = str(v).replace(WEEKDAY, "").replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1").replace(/\s+/g, " ").trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return { iso: `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`, month: +m[2], day: +m[3] };
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s);
  if (m) {
    let day = +m[1];
    let month = +m[2];
    if (month > 12 && day <= 12) [day, month] = [month, day]; // typed month first
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return { iso: `${year}-${pad(month)}-${pad(day)}`, month, day };
  }
  m = /^(\d{1,2})[\s.-]+([a-z]{3,9})\.?(?:[\s,.-]+(\d{4}))?$/i.exec(s);
  if (m && monthIndex(m[2])) {
    const month = monthIndex(m[2]);
    return { iso: m[3] ? `${m[3]}-${pad(month)}-${pad(+m[1])}` : null, month, day: +m[1] };
  }
  m = /^([a-z]{3,9})\.?[\s-]+(\d{1,2})(?:,?\s+(\d{4}))?$/i.exec(s);
  if (m && monthIndex(m[1])) {
    const month = monthIndex(m[1]);
    return { iso: m[3] ? `${m[3]}-${pad(month)}-${pad(+m[2])}` : null, month, day: +m[2] };
  }
  return null;
}

/** A date cell that holds a range, such as "14 Jan to 16 Jan 2027" or "14-16 Jan 2027". */
function toRange(v: unknown): { start: ParsedDate; end: ParsedDate } | null {
  if (typeof v !== "string") return null;
  const s = v.replace(WEEKDAY, "").trim();
  const same = /^(\d{1,2})(?:st|nd|rd|th)?\s*[-\u2013\u2014]\s*(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?(?:,?\s+(\d{4}))?$/i.exec(s);
  if (same && monthIndex(same[3])) {
    const month = monthIndex(same[3]);
    const mk = (d: number): ParsedDate => ({ iso: same[4] ? `${same[4]}-${pad(month)}-${pad(d)}` : null, month, day: d });
    return { start: mk(+same[1]), end: mk(+same[2]) };
  }
  const parts = s.split(/\s+(?:to|till|until|through|thru)\s+|\s*[\u2013\u2014]\s*|\s+-\s+/i);
  if (parts.length !== 2) return null;
  const end = toDate(parts[1]);
  let start = toDate(parts[0]);
  if (!end) return null;
  if (!start) {
    // "14 to 16 Jan 2027": the first part borrows the month and year of the second.
    const day = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(parts[0].trim());
    if (day) start = { iso: end.iso ? `${end.iso.slice(0, 8)}${pad(+day[1])}` : null, month: end.month, day: +day[1] };
  } else if (!start.iso && end.iso) {
    start = { ...start, iso: `${end.iso.slice(0, 4)}-${pad(start.month)}-${pad(start.day)}` };
  }
  return start ? { start, end } : null;
}

const validDay = (month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= 31;

export interface AnnouncementPlan {
  entries: AnnouncementInput[];
  warnings: string[];
  skipped: number;
  /** For festivals and holidays: which celebration look each name will get (null: none recognised). */
  looks: { name: string; look: string | null; sure: boolean }[];
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekdayOf = (iso: string) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];

/** A short greeting for a festival or holiday, used as its note when the sheet has none. */
export function wishFor(name: string): string {
  const best = matchThemes(name)[0];
  if (best && best.confidence >= 0.8) {
    const t = best.theme;
    return /happy|wish|greet/i.test(t.tagline) ? t.tagline : `${t.title ?? `Happy ${t.name}!`} ${t.tagline}`.slice(0, 200);
  }
  const k = name.toLowerCase();
  if (k.includes("new year")) return "Happy New Year! Wishing you a wonderful year ahead.";
  if (k.includes("republic")) return "Happy Republic Day! Proud to celebrate it together.";
  if (k.includes("independence")) return "Happy Independence Day! Proud to celebrate it together.";
  if (k.includes("labour") || k.includes("labor") || k.includes("may day")) return "Happy Labour Day! Thank you for everything you do.";
  if (k.includes("gandhi")) return "Remembering Mahatma Gandhi on Gandhi Jayanti.";
  return `Wishing you a happy ${name.replace(/\s+day$/i, " Day")}!`.slice(0, 200);
}

/**
 * Writes the sheet people can edit and upload again, in the company's printed holiday-calendar layout: a title with the
 * year, then a block per kind ("Holidays (n)", "Optional (n)", and for the full sheet "Festivals (n)" and "Birthdays (n)"),
 * each row Sl. No, Date, Day and the name. The full sheet also has a Note column.
 */
export async function downloadAnnouncementsXlsx(source: AnnouncementDoc[], opts: { holidaysOnly?: boolean } = {}) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const excelDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };
  const now = new Date();
  const year = now.getFullYear();
  const upcomingYear = now.getMonth() >= 9 ? year + 1 : year;
  const pick = (kind: string) => source.filter((a) => a.kind === kind).sort((a, b) => (a.kind === "birthday" ? a.month - b.month || a.day - b.day : a.date.localeCompare(b.date)) || a.name.localeCompare(b.name));
  const full = !opts.holidaysOnly;
  let holidays = pick("holiday");
  let optional = pick("optional");
  let festivals = full ? pick("festival") : [];
  let birthdays = full ? pick("birthday") : [];
  if (!holidays.length && !optional.length && !festivals.length && !birthdays.length) {
    const ex = (kind: AnnouncementKind, name: string, md: string) => ({ kind, name, date: `${upcomingYear}-${md}`, month: Number(md.slice(0, 2)), day: Number(md.slice(3)), note: "" }) as AnnouncementDoc;
    holidays = [ex("holiday", "New Year's Day", "01-01"), ex("holiday", "Republic Day", "01-26")];
    optional = [ex("optional", "Labour Day", "05-01")];
    if (full) {
      festivals = [ex("festival", "Example festival", "11-12")];
      birthdays = [{ ...ex("birthday", "Example Person", "03-14"), date: "" }];
    }
  }
  const dated = [...holidays, ...optional, ...festivals].map((a) => a.date.slice(0, 4));
  const years = [...new Set(dated)].sort();
  const sheetYear = years.length ? years : [String(upcomingYear)];
  const title = sheetYear.length === 1 ? sheetYear[0] : `${sheetYear[0]} to ${sheetYear[sheetYear.length - 1]}`;
  const fmt = sheetYear.length === 1 ? "dd mmm" : "dd mmm yyyy";
  const cols = full ? 5 : 4;
  const fill = { backgroundColor: "#f1f5f9" };
  const bannerRow = (text: string) => [{ value: text, fontWeight: "bold" as const, ...fill }, ...Array.from({ length: cols - 1 }, () => ({ ...fill }))];
  const pad4 = (cells: unknown[]) => [...cells, ...Array.from({ length: cols - cells.length }, () => null)];
  const block = (list: AnnouncementDoc[]) =>
    list.map((a, i) => {
      const bday = a.kind === "birthday";
      const iso = bday ? `${sheetYear[0]}-${pad(a.month)}-${pad(a.day)}` : a.date;
      return pad4([
        { value: i + 1, type: Number },
        { value: excelDate(iso), type: Date, format: bday ? "dd mmm" : fmt },
        bday ? null : { value: weekdayOf(iso), type: String },
        { value: a.name, type: String },
        ...(full ? [{ value: a.note, type: String }] : []),
      ]);
    });
  const sections: [string, AnnouncementDoc[]][] = [["Holidays", holidays], ["Optional", optional], ...(full ? ([["Festivals", festivals], ["Birthdays", birthdays]] as [string, AnnouncementDoc[]][]) : [])];
  const plural = optional.length === 1 ? "holiday" : "holidays";
  const intro = full
    ? "Holidays, optional holidays, festivals and birthdays. Edit this sheet and upload it again to update them."
    : `The list includes ${holidays.length} company holidays and ${optional.length} optional ${plural} that employees may avail from the approved optional holiday options.`;
  const rows: unknown[][] = [pad4([{ value: `Holiday calendar | ${title}`, fontWeight: "bold" as const }]), pad4([{ value: intro, type: String }]), pad4([])];
  let first = true;
  for (const [label, list] of sections) {
    if (!list.length && !(label === "Holidays" || label === "Optional")) continue;
    rows.push(bannerRow(`${label} (${list.length})`));
    if (first) {
      rows.push(["Sl. No", "Date", "Day", full ? "Name" : "Holiday", ...(full ? ["Note"] : [])].map((h) => ({ value: h, fontWeight: "bold" as const })));
      first = false;
    }
    rows.push(...block(list));
  }
  await writeXlsxFile(rows as never, {
    sheet: full ? "Holidays, festivals, birthdays" : "Holiday calendar",
    columns: [{ width: 8 }, { width: 14 }, { width: 14 }, { width: 36 }, ...(full ? [{ width: 40 }] : [])],
  }).toFile(full ? `OneDesk - Holiday calendar ${title} with festivals and birthdays.xlsx` : `OneDesk - Holiday calendar ${title}.xlsx`);
}

/**
 * The same calendar as a PDF, in the company layout: a title with the year, then a block per kind with Sl. No, Date, Day
 * and the name, and the optional holiday policy under the tables. Uploading this PDF reads it back.
 */
export async function downloadAnnouncementsPdf(source: AnnouncementDoc[], opts: { holidaysOnly?: boolean } = {}) {
  const { buildPdf, downloadPdf } = await import("./pdfWrite");
  const now = new Date();
  const upcomingYear = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
  const full = !opts.holidaysOnly;
  const pick = (kind: string) => source.filter((a) => a.kind === kind).sort((a, b) => (a.kind === "birthday" ? a.month - b.month || a.day - b.day : a.date.localeCompare(b.date)) || a.name.localeCompare(b.name));
  const holidays = pick("holiday");
  const optional = pick("optional");
  const festivals = full ? pick("festival") : [];
  const birthdays = full ? pick("birthday") : [];
  const years = [...new Set([...holidays, ...optional, ...festivals].map((a) => a.date.slice(0, 4)))].sort();
  const sheetYear = years.length ? years : [String(upcomingYear)];
  const title = sheetYear.length === 1 ? sheetYear[0] : `${sheetYear[0]} to ${sheetYear[sheetYear.length - 1]}`;
  const multi = sheetYear.length > 1;
  const label = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    const mon = MONTHS[m - 1];
    return `${pad(d)} ${mon[0].toUpperCase()}${mon.slice(1)}${multi ? ` ${y}` : ""}`;
  };
  const table = (banner: string, list: AnnouncementDoc[], nameHeader: string) => ({
    banner: `${banner} (${list.length})`,
    headers: ["Sl. No", "Date", "Day", nameHeader],
    rows: list.map((a, i) => {
      const iso = a.kind === "birthday" ? `${sheetYear[0]}-${pad(a.month)}-${pad(a.day)}` : a.date;
      return [String(i + 1), a.kind === "birthday" ? label(iso).slice(0, 6) : label(iso), a.kind === "birthday" ? "-" : weekdayOf(iso), a.name];
    }),
  });
  const plural = optional.length === 1 ? "holiday" : "holidays";
  const intro = full
    ? "Holidays, optional holidays, festivals and birthdays."
    : `The list includes ${holidays.length} company holidays and ${optional.length} optional ${plural} that employees may avail from the approved optional holiday options.`;
  const blocks = [table("Holidays", holidays, full ? "Name" : "Holiday"), table("Optional", optional, full ? "Name" : "Holiday")];
  if (festivals.length) blocks.push(table("Festivals", festivals, "Name"));
  if (birthdays.length) blocks.push(table("Birthdays", birthdays, "Name"));
  const footnotes = optional.length
    ? [
        "Optional holiday policy",
        `- Employee is eligible to avail ONE Optional Holiday during the calendar year ${sheetYear[0]} from the approved options listed above.`,
        "- The Optional Holiday must be applied for and approved in advance by the employee's Reporting Manager.",
        "- Approval will be subject to team requirements, business continuity, and workload considerations.",
        "- Employees are requested to plan and apply for the Optional Holiday sufficiently in advance.",
      ]
    : [];
  downloadPdf(buildPdf({ title: `Holiday calendar | ${title}`, intro, blocks, footnotes }), full ? `OneDesk - Holiday calendar ${title} with festivals and birthdays.pdf` : `OneDesk - Holiday calendar ${title}.pdf`);
}

// Column titles people actually use, compared without spaces, capitals or punctuation.
const COLUMN_NAMES = {
  name: ["name", "festival", "festivalname", "holiday", "holidayname", "occasion", "event", "eventname", "title", "person", "employee", "employeename", "celebration", "festivals", "festivalsholidays"],
  date: ["date", "startdate", "start", "from", "fromdate", "day", "festivaldate", "holidaydate", "dates", "when", "datefrom"],
  end: ["enddate", "end", "to", "todate", "till", "until", "lastday", "dateto", "tilldate"],
  type: ["type", "kind", "category", "entrytype", "occasiontype"],
  note: ["note", "notes", "remarks", "remark", "comment", "comments", "description", "details", "region", "state"],
} as const;
const headerKey = (h: unknown) => str(h).toLowerCase().replace(/[^a-z]/g, "");

function findColumns(row: unknown[]) {
  const keys = row.map(headerKey);
  const used = new Set<number>();
  const find = (names: readonly string[]) => {
    const i = keys.findIndex((k, idx) => !used.has(idx) && k && names.includes(k));
    if (i >= 0) used.add(i);
    return i;
  };
  const name = find(COLUMN_NAMES.name);
  const date = find(COLUMN_NAMES.date);
  return { name, date, end: find(COLUMN_NAMES.end), type: find(COLUMN_NAMES.type), note: find(COLUMN_NAMES.note) };
}

const MAX_DAYS = 14;

/**
 * Reads an uploaded Excel sheet or PDF. The columns can be in any order and use common titles (Type, Name or Festival or Holiday or
 * Occasion, Date or Start date, End date, Note or Remarks). Type may be missing: such rows are festivals. A festival can
 * run over several days (an End date, or a range in the date cell). Nothing is saved until importAnnouncements().
 */
export async function planAnnouncementsImport(file: File): Promise<AnnouncementPlan> {
  const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
  let rows: unknown[][];
  if (isPdf) {
    const { readPdfRows } = await import("./pdfText");
    rows = await readPdfRows(file);
  } else {
    const { readSheet } = await import("read-excel-file/browser");
    rows = (await readSheet(file)) as unknown[][];
  }
  const empty = (warning: string): AnnouncementPlan => ({ entries: [], warnings: [warning], skipped: 0, looks: [] });
  if (!rows.length) return empty(isPdf ? "No text was found in the PDF. A scanned picture can't be read; upload the Excel sheet instead." : "The file is empty.");
  let headerAt = -1;
  let cols = findColumns(rows[0]);
  for (let r = 0; r < Math.min(rows.length, 14); r++) {
    cols = findColumns(rows[r]);
    if (cols.name >= 0 && cols.date >= 0) {
      headerAt = r;
      break;
    }
  }
  if (headerAt < 0) return empty("Couldn't find the columns. The first rows need a Name (or Festival or Holiday) column and a Date column. Use Download sheet as the template.");

  // The company layout: a title with the year ("Holiday calendar | 2027") and "Holidays (n)" / "Optional (n)" blocks.
  let sheetYear: number | null = null;
  let section: AnnouncementKind | null = null;
  const bannerOf = (row: unknown[]): AnnouncementKind | null => {
    const filled = row.filter((v) => str(v));
    if (filled.length !== 1) return null;
    const k = headerKey(filled[0]);
    if (toDate(filled[0])) return null;
    return k.startsWith("optional") ? "optional" : k.startsWith("holiday") ? "holiday" : k.startsWith("festival") ? "festival" : k.startsWith("birthday") ? "birthday" : null;
  };
  for (const row of rows.slice(0, headerAt)) {
    const text = row.map(str).join(" ");
    const y = /calendar[^0-9]*(20\d{2})/i.exec(text) ?? /^\D*(20\d{2})\D*$/.exec(text);
    if (y && sheetYear === null) sheetYear = Number(y[1]);
    section = bannerOf(row) ?? section;
  }
  const weekdayCol = rows[headerAt].map(headerKey).findIndex((k, i) => i !== cols.date && (k === "day" || k === "weekday"));

  const entries: AnnouncementInput[] = [];
  const warnings: string[] = [];
  const looks = new Map<string, { name: string; look: string | null; sure: boolean }>();
  let skipped = 0;
  const thisYear = Number(new Date().toISOString().slice(0, 4));

  for (const [n, row] of rows.slice(headerAt + 1).entries()) {
    const at = headerAt + n + 2;
    if (!row.some((v) => str(v))) continue;
    const banner = bannerOf(row);
    if (banner) {
      section = banner;
      continue;
    }
    // In a PDF, the paragraphs under the tables (policy, address) are not rows of the calendar.
    if (isPdf && row.filter((v) => str(v)).length < 3) continue;
    // A column-title row repeated further down.
    if (COLUMN_NAMES.name.includes(headerKey(row[cols.name]) as never) && COLUMN_NAMES.date.includes(headerKey(row[cols.date]) as never)) continue;
    const name = str(row[cols.name]);
    const typeText = cols.type >= 0 ? headerKey(row[cols.type]) : "";
    let kind: AnnouncementKind;
    if (!typeText && section) kind = section;
    else if (typeText.startsWith("birth") || typeText.startsWith("bday")) kind = "birthday";
    else if (typeText.startsWith("opt")) kind = "optional";
    else if (typeText.startsWith("hol") || typeText.includes("public") || typeText.includes("office") || typeText.includes("company")) kind = "holiday";
    else {
      kind = "festival";
      const known = !typeText || typeText.includes("fest") || typeText.includes("celeb") || typeText.includes("occasion") || typeText.includes("relig");
      if (!known) warnings.push(`Row ${at}: the type “${str(row[cols.type])}” isn't Birthday, Holiday, Optional holiday or Festival, so it was added as a festival.`);
    }
    if (!name) {
      warnings.push(`Row ${at}: no name, skipped.`);
      skipped++;
      continue;
    }

    const cell = row[cols.date];
    const range = kind === "birthday" ? null : toRange(cell);
    let start = range?.start ?? toDate(cell);
    let end = range?.end ?? (cols.end >= 0 && str(row[cols.end]) ? toDate(row[cols.end]) : null);
    if (!start || !validDay(start.month, start.day)) {
      warnings.push(`Row ${at}: couldn't read the date “${str(cell)}”, skipped.`);
      skipped++;
      continue;
    }
    if (kind !== "birthday" && !start.iso && sheetYear) {
      start = { ...start, iso: `${sheetYear}-${pad(start.month)}-${pad(start.day)}` };
    }
    if (kind !== "birthday" && !start.iso) {
      if (kind === "holiday" || kind === "optional") {
        warnings.push(`Row ${at}: a holiday needs the full date including the year, skipped.`);
        skipped++;
        continue;
      }
      // A festival with no year: the next time that day comes round.
      const now = new Date().toISOString().slice(0, 10);
      let iso = `${thisYear}-${pad(start.month)}-${pad(start.day)}`;
      if (iso < now) iso = `${thisYear + 1}-${pad(start.month)}-${pad(start.day)}`;
      warnings.push(`Row ${at}: “${name}” had no year, so ${iso.slice(0, 4)} was used.`);
      start = { ...start, iso };
    }
    if (kind !== "birthday" && end && !end.iso && start.iso) {
      const y = Number(start.iso.slice(0, 4));
      end = { ...end, iso: `${end.month < start.month ? y + 1 : y}-${pad(end.month)}-${pad(end.day)}` };
    }

    let note = str(cols.note >= 0 ? row[cols.note] : "").slice(0, 200);
    // No note in the sheet: add a greeting, so Upcoming says something kind about each festival.
    if (!note && kind !== "birthday") note = wishFor(name);
    if (weekdayCol >= 0 && start.iso && str(row[weekdayCol])) {
      const said = str(row[weekdayCol]).slice(0, 3).toLowerCase();
      const real = weekdayOf(start.iso);
      if (said !== real.slice(0, 3).toLowerCase()) warnings.push(`Row ${at}: “${name}” is on ${start.iso}, which is a ${real}, but the sheet says ${str(row[weekdayCol])}. The date was used.`);
    }
    if (kind === "birthday") {
      entries.push({ kind, name: name.slice(0, 80), date: `2000-${pad(start.month)}-${pad(start.day)}`, note });
    } else {
      let last = end?.iso && end.iso >= start.iso! ? end.iso : start.iso!;
      if (end?.iso && end.iso < start.iso!) warnings.push(`Row ${at}: the end date is before the start date, so only the start day was used.`);
      let count = 0;
      for (let d = start.iso!; d <= last; d = addDaysISO(d, 1)) {
        if (++count > MAX_DAYS) {
          warnings.push(`Row ${at}: “${name}” runs for more than ${MAX_DAYS} days, so only the first ${MAX_DAYS} were added.`);
          break;
        }
        entries.push({ kind, name: name.slice(0, 80), date: d, note });
      }
      last = "";
      if (!looks.has(name)) {
        const found = matchThemes(name);
        looks.set(name, { name, look: found[0]?.theme.name ?? null, sure: (found[0]?.confidence ?? 0) >= 0.6 });
      }
    }
    if (entries.length >= 400) {
      warnings.push("Only the first 400 entries are added at a time.");
      break;
    }
  }
  return { entries, warnings, skipped, looks: [...looks.values()] };
}

export async function importAnnouncements(uid: string, entries: AnnouncementInput[]) {
  const batch = writeBatch(db);
  entries.forEach((a) => batch.set(doc(db, "announcements", announcementId(a)), fields(uid, a)));
  await batch.commit();
}
