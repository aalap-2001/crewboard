import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { emptyDay, type DayCell, type DayStatus } from "./attendanceXlsx";
import type { UserDoc } from "./types";

export interface ImportedDay {
  date: string;
  cell: DayCell;
}

export interface ImportedSheet {
  /** The sheet's tab name, and the name written inside it. */
  tabName: string;
  name: string;
  department: string;
  manager: string;
  days: ImportedDay[];
  /** Rows that were skipped because the status wasn't one of the sheet's choices. */
  skipped: number;
}

const STATUSES: DayStatus[] = ["Present", "Leave", "WFH", "Holiday", "Weekly Off", "Absent"];
const pad = (n: number) => String(n).padStart(2, "0");
const str = (v: unknown) => (v == null ? "" : String(v).trim());

/** The reader gives dates and times as UTC-based Date values, so read them with the UTC getters. */
function isoOf(v: unknown): string | null {
  if (!(v instanceof Date) || Number.isNaN(v.getTime())) return null;
  return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
}

function timeOf(v: unknown): string {
  let h: number;
  let m: number;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    h = v.getUTCHours();
    m = v.getUTCMinutes();
  } else if (typeof v === "number" && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440);
    h = Math.floor(mins / 60) % 24;
    m = mins % 60;
  } else {
    return str(v).slice(0, 20);
  }
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

/** Reads a filled attendance workbook in the company format: every sheet after the Master Sheet is one person. */
export async function readAttendanceWorkbook(file: File): Promise<ImportedSheet[]> {
  const { default: readExcelFile } = await import("read-excel-file/browser");
  const sheets = (await readExcelFile(file)) as { sheet: string; data: unknown[][] }[];
  const out: ImportedSheet[] = [];
  for (const s of sheets) {
    const rows = s.data;
    // an employee sheet has the "Date" header on row 7
    if (str(rows[6]?.[0]).toLowerCase() !== "date") continue;
    const days: ImportedDay[] = [];
    let skipped = 0;
    for (const r of rows.slice(7)) {
      const date = isoOf(r[0]);
      if (!date) continue;
      const status = str(r[2]);
      if (!status) continue;
      if (!STATUSES.includes(status as DayStatus)) {
        skipped++;
        continue;
      }
      const leaveType = str(r[3]);
      const wfh = str(r[4]);
      days.push({
        date,
        cell: {
          ...emptyDay(),
          status: status as DayStatus,
          leaveType: leaveType.toLowerCase() === "none" ? "" : leaveType.slice(0, 40),
          wfh: wfh === "Yes" || wfh === "No" ? wfh : "",
          checkIn: timeOf(r[5]),
          checkOut: timeOf(r[6]),
          remarks: str(r[7]).slice(0, 500),
        },
      });
    }
    out.push({ tabName: s.sheet, name: str(rows[3]?.[1]) || s.sheet, department: str(rows[3]?.[7]).slice(0, 80), manager: str(rows[4]?.[1]).slice(0, 80), days, skipped });
  }
  return out;
}

const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean));

/** A person matches when every word of the shorter name is in the longer one ("Vishal Kumar" and "K Vishal Kumar"). */
function overlap(a: string, b: string): number {
  const x = tokens(a);
  const y = tokens(b);
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  if (small.size < 2 || ![...small].every((t) => big.has(t))) return 0;
  return small.size;
}

/** The one person a sheet clearly belongs to, or null when none or several match. */
export function matchPerson(sheet: ImportedSheet, people: UserDoc[]): UserDoc | null {
  const scored = people
    .map((p) => ({ p, score: Math.max(overlap(sheet.name, p.displayName), overlap(sheet.tabName, p.displayName)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  return scored.length > 1 && scored[1].score === scored[0].score ? null : scored[0].p;
}

export interface ImportChoice {
  sheet: ImportedSheet;
  person: UserDoc;
  /** Also copy Department and Manager from the sheet onto the person. */
  copyDetails: boolean;
}

/** Saves every day as an attendance record (the same day imported again is updated, never duplicated). */
export async function importAttendance(adminUid: string, choices: ImportChoice[]) {
  const ops: ((w: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const { sheet, person, copyDetails } of choices) {
    for (const d of sheet.days) {
      ops.push((w) =>
        w.set(doc(db, "attendanceRecords", `${person.uid}_${d.date}`), {
          userId: person.uid,
          date: d.date,
          ...d.cell,
          updatedBy: adminUid,
          updatedAt: serverTimestamp(),
        })
      );
    }
    const patch: Record<string, unknown> = {};
    if (copyDetails && sheet.department && sheet.department !== (person.department ?? "")) patch.department = sheet.department;
    if (copyDetails && sheet.manager && sheet.manager !== (person.managerName ?? "")) patch.managerName = sheet.manager;
    if (Object.keys(patch).length) ops.push((w) => w.update(doc(db, "users", person.uid), { ...patch, updatedAt: serverTimestamp() }));
  }
  for (let i = 0; i < ops.length; i += 400) {
    const w = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => op(w));
    await w.commit();
  }
  return ops.length;
}
