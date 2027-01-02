import { collection, doc, onSnapshot, serverTimestamp, setDoc, writeBatch, type FirestoreError, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";
import type { UserDoc } from "./types";

/**
 * Personal details of the people in the team. Kept apart from /users, which every teammate can read: only admins can read or
 * change these (see employeeDetails in firestore.rules).
 */
export interface EmployeeDetails {
  mobile: string;
  personalEmail: string;
  currentAddress: string;
  permanentAddress: string;
  familyName: string;
  familyRelation: string;
  familyMobile: string;
  /** "2000-03-15", or "". */
  dob: string;
}

export const DETAIL_LABELS: Record<keyof EmployeeDetails, string> = {
  mobile: "Mobile number",
  personalEmail: "Personal email",
  currentAddress: "Hyderabad address",
  permanentAddress: "Permanent address",
  familyName: "Family member",
  familyRelation: "Relationship",
  familyMobile: "Family mobile",
  dob: "Date of birth",
};
/** The longest each may be. The rules check the same. */
export const DETAIL_LIMITS: Record<keyof EmployeeDetails, number> = {
  mobile: 40, personalEmail: 120, currentAddress: 400, permanentAddress: 400, familyName: 80, familyRelation: 40, familyMobile: 40, dob: 10,
};
export const DETAIL_KEYS = Object.keys(DETAIL_LABELS) as (keyof EmployeeDetails)[];
export const noDetails = (): EmployeeDetails => ({ mobile: "", personalEmail: "", currentAddress: "", permanentAddress: "", familyName: "", familyRelation: "", familyMobile: "", dob: "" });

const col = collection(db, "employeeDetails");

export function watchEmployeeDetails(onNext: (all: Map<string, EmployeeDetails>) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  return onSnapshot(col, (s) => onNext(new Map(s.docs.map((d) => [d.id, { ...noDetails(), ...(d.data() as Partial<EmployeeDetails>) }]))), onError);
}

const clean = (d: EmployeeDetails, adminUid: string) => ({
  ...(Object.fromEntries(DETAIL_KEYS.map((k) => [k, d[k].trim().slice(0, DETAIL_LIMITS[k])])) as unknown as EmployeeDetails),
  updatedBy: adminUid,
  updatedAt: serverTimestamp(),
});

export const saveEmployeeDetails = (adminUid: string, uid: string, d: EmployeeDetails) => setDoc(doc(col, uid), clean(d, adminUid));

/** Saves several people at once: all of them, or none if something is refused. */
export async function saveManyDetails(adminUid: string, rows: { uid: string; details: EmployeeDetails }[]) {
  const batch = writeBatch(db);
  for (const r of rows) batch.set(doc(col, r.uid), clean(r.details, adminUid));
  await batch.commit();
}

// ---------- pasted from a sheet ----------
/** Cells copied from Google Sheets or Excel: tabs between cells, lines between rows, quotes around a cell that holds either. */
function cells(text: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && row[row.length - 1] === "") quoted = true;
    else if (c === "\t") row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  return rows.map((r) => r.map((x) => x.replace(/\s+/g, " ").trim())).filter((r) => r.some(Boolean));
}

/** "15-03-2000" (day first), "2000-03-15" or "15 Mar 2000" as "2000-03-15". "" when it isn't a real date. */
function isoDate(s: string): string {
  const dmy = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/);
  const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const words = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})$/);
  const month = words ? "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(words[2].toLowerCase()) / 3 + 1 : 0;
  const [y, m, d] = (dmy ? [dmy[3], dmy[2], dmy[1]] : ymd ? ymd.slice(1) : words ? [words[3], month, words[1]] : [0, 0, 0]).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return y > 1900 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : "";
}

/** Which detail a column holds, from its heading. The second "mobile number", after the family member, is theirs. */
function columns(head: string[]): ("email" | keyof EmployeeDetails | null)[] {
  let family = false;
  return head.map((h) => {
    const t = h.toLowerCase();
    if (/family|emergency/.test(t) && !/mobile|phone|number/.test(t)) { family = true; return "familyName"; }
    if (/relation/.test(t)) { family = true; return "familyRelation"; }
    if (/mobile|phone|contact n/.test(t)) return family || /family|emergency/.test(t) ? "familyMobile" : "mobile";
    if (/mail/.test(t)) return /personal/.test(t) ? "personalEmail" : "email";
    if (/address/.test(t)) return /permanent|native/.test(t) ? "permanentAddress" : "currentAddress";
    if (/birth|dob/.test(t)) return "dob";
    return null;
  });
}

export interface PastedRow {
  name: string;
  email: string;
  person: UserDoc | null;
  /** What will be saved: what is there already, with the sheet's cells over it. An empty cell changes nothing. */
  details: EmployeeDetails;
  changed: (keyof EmployeeDetails)[];
  warnings: string[];
}

/** Reads a pasted table. People are matched by their work email. Returns an error when it isn't a table we can read. */
export function readPasted(text: string, users: UserDoc[], saved: Map<string, EmployeeDetails>): { rows: PastedRow[]; error: string | null } {
  const [head, ...body] = cells(text);
  if (!head || !body.length) return { rows: [], error: "Copy the heading row too, together with the people under it." };
  const cols = columns(head);
  const emailAt = cols.indexOf("email");
  if (emailAt < 0) return { rows: [], error: "There is no column with the work email, which is how people are matched." };
  const nameAt = head.findIndex((h) => /name/i.test(h) && !/family|emergency/i.test(h));
  const rows = body.filter((r) => r[emailAt] || r[nameAt]).map((r): PastedRow => {
    const email = (r[emailAt] ?? "").toLowerCase();
    const person = users.find((u) => u.email.toLowerCase() === email) ?? null;
    const before = (person && saved.get(person.uid)) || noDetails();
    const details = { ...before };
    const warnings: string[] = [];
    cols.forEach((key, i) => {
      const value = r[i] ?? "";
      if (!key || key === "email" || !value) return;
      if (key !== "dob") details[key] = value.slice(0, DETAIL_LIMITS[key]);
      else if (isoDate(value)) details.dob = isoDate(value);
      else warnings.push(`"${value}" isn't a date we can read`);
    });
    return { name: r[nameAt] || email, email, person, details, changed: DETAIL_KEYS.filter((k) => details[k] !== before[k]), warnings };
  });
  return { rows, error: null };
}
