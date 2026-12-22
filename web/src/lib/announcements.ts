import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, writeBatch, setDoc, type FirestoreError, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";
import { idConverter } from "./firestore";
import { addDaysISO } from "./dates";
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
  return a.kind === "birthday" ? `b_${slug(a.name)}` : `h_${a.date}_${slug(a.name)}`;
}

function fields(uid: string, a: AnnouncementInput) {
  const [, m, d] = a.date.split("-").map(Number);
  return {
    kind: a.kind,
    name: a.name.trim().slice(0, 80),
    date: a.kind === "holiday" ? a.date : "",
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
const HEADERS = ["Type", "Name", "Date", "Note"] as const;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const str = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).trim();

/** Reads a date from an Excel cell: a real date, 2026-12-25, 25/12/2026, "25 Dec" or "Dec 25". Birthdays may leave the year out. */
function toDate(v: unknown): { iso: string | null; month: number; day: number } | null {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v.getTime())) {
    // Excel dates come back as UTC midnight (sometimes a millisecond off), so round to the day.
    const d = new Date(Math.round(v.getTime() / 86_400_000) * 86_400_000);
    return { iso: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }
  const s = str(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return { iso: `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`, month: +m[2], day: +m[3] };
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return { iso: `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`, month: +m[2], day: +m[1] };
  m = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?(?:[\s,-]+(\d{4}))?$/i.exec(s);
  if (m && MONTHS.includes(m[2].toLowerCase())) {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    return { iso: m[3] ? `${m[3]}-${pad(month)}-${pad(+m[1])}` : null, month, day: +m[1] };
  }
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i.exec(s);
  if (m && MONTHS.includes(m[1].toLowerCase())) {
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    return { iso: m[3] ? `${m[3]}-${pad(month)}-${pad(+m[2])}` : null, month, day: +m[2] };
  }
  return null;
}

const validDay = (month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= 31;

export interface AnnouncementPlan {
  entries: AnnouncementInput[];
  warnings: string[];
  skipped: number;
}

/** Writes a sheet with today's entries (or two examples if there are none) that can be edited and uploaded again. */
export async function downloadAnnouncementsXlsx(source: AnnouncementDoc[], opts: { holidaysOnly?: boolean } = {}) {
  const all = opts.holidaysOnly ? source.filter((a) => a.kind === "holiday") : source;
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const excelDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };
  const year = new Date().getFullYear();
  const rows = (
    all.length
      ? [...all].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
      : ([
          { kind: "holiday", name: "Example holiday", date: `${year}-12-25`, month: 0, day: 0, note: "Office closed" },
          ...(opts.holidaysOnly ? [] : [{ kind: "birthday", name: "Example Person", date: "", month: 3, day: 14, note: "" }]),
        ] as AnnouncementDoc[])
  ).map((a) => {
    const iso = a.kind === "holiday" ? a.date : `${year}-${pad(a.month)}-${pad(a.day)}`;
    return [
      { value: a.kind === "birthday" ? "Birthday" : "Holiday", type: String },
      { value: a.name, type: String },
      iso ? { value: excelDate(iso), type: Date, format: a.kind === "birthday" ? "dd mmm" : "yyyy-mm-dd" } : null,
      { value: a.note, type: String },
    ];
  });
  await writeXlsxFile([HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const })), ...rows], {
    sheet: opts.holidaysOnly ? "Holiday calendar" : "Birthdays and holidays",
    stickyRowsCount: 1,
    columns: [{ width: 12 }, { width: 32 }, { width: 14 }, { width: 40 }],
  }).toFile(opts.holidaysOnly ? `OneDesk - Holiday calendar ${year}.xlsx` : "OneDesk - Birthdays and holidays.xlsx");
}

/** Reads an uploaded sheet in the download's format. Nothing is saved until importAnnouncements(). */
export async function planAnnouncementsImport(file: File): Promise<AnnouncementPlan> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = (await readSheet(file)) as unknown[][];
  if (!rows.length) return { entries: [], warnings: ["The file is empty."], skipped: 0 };
  const head = rows[0].map((h) => str(h).toLowerCase());
  const [iType, iName, iDate, iNote] = ["type", "name", "date", "note"].map((h) => head.indexOf(h));
  if (iType < 0 || iName < 0 || iDate < 0) {
    return { entries: [], warnings: ["The first row must have the columns Type, Name and Date. Use Download sheet as the template."], skipped: 0 };
  }
  const entries: AnnouncementInput[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  for (const [n, row] of rows.slice(1).entries()) {
    if (!row.some((v) => str(v))) continue;
    const kindText = str(row[iType]).toLowerCase();
    const kind: AnnouncementKind | null = kindText.startsWith("birth") ? "birthday" : kindText.startsWith("hol") ? "holiday" : null;
    const name = str(row[iName]);
    const when = toDate(row[iDate]);
    if (!kind || !name) {
      warnings.push(`Row ${n + 2}: needs a Type (Birthday or Holiday) and a Name, skipped.`);
      skipped++;
      continue;
    }
    if (!when || !validDay(when.month, when.day)) {
      warnings.push(`Row ${n + 2}: couldn't read the date “${str(row[iDate])}”, skipped.`);
      skipped++;
      continue;
    }
    if (kind === "holiday" && !when.iso) {
      warnings.push(`Row ${n + 2}: a holiday needs the full date including the year, skipped.`);
      skipped++;
      continue;
    }
    entries.push({
      kind,
      name: name.slice(0, 80),
      date: kind === "holiday" ? when.iso! : `2000-${pad(when.month)}-${pad(when.day)}`,
      note: str(iNote >= 0 ? row[iNote] : "").slice(0, 200),
    });
    if (entries.length >= 400) {
      warnings.push("Only the first 400 rows are added at a time.");
      break;
    }
  }
  return { entries, warnings, skipped };
}

export async function importAnnouncements(uid: string, entries: AnnouncementInput[]) {
  const batch = writeBatch(db);
  entries.forEach((a) => batch.set(doc(db, "announcements", announcementId(a)), fields(uid, a)));
  await batch.commit();
}
