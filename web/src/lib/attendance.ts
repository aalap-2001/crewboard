import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "./firebase";
import { idConverter } from "./firestore";
import {
  buildAttendanceWorkbook,
  cycleContaining,
  cycleEndingIn,
  cycleFileName,
  cycleLabel,
  emptyDay,
  isSundayISO,
  type Cycle,
  type DayCell,
  type EmployeeSheet,
} from "./attendanceXlsx";
import { todayISO } from "./dates";
import { dayRecord, sessionsOf, type PunchDoc } from "./punches";
import { clockLabel, isRegularize } from "./leave";
import type { AnnouncementDoc, LeaveDoc, LeaveType, UserDoc } from "./types";

export { cycleLabel };

const TEMPLATE_URL = `${import.meta.env.BASE_URL}templates/attendance-template.xlsx`;

/** The cycles an admin can pick: the one we are in now and the eleven before it (each runs 26th to 25th). */
export function recentCycles(count = 12): Cycle[] {
  const now = cycleContaining(todayISO());
  let [y, m] = now.end.split("-").map(Number);
  const out: Cycle[] = [];
  for (let i = 0; i < count; i++) {
    out.push(cycleEndingIn(y, m));
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

export interface AttendanceData {
  punches: PunchDoc[];
  leaves: LeaveDoc[];
  /** Approved corrections, keyed `${uid}_${date}`: the hours someone asked for after forgetting to check in or out. */
  regularized: Map<string, LeaveDoc>;
  holidays: Map<string, string>;
  /** Hand-entered or imported days, keyed `${uid}_${date}`. They win over everything worked out from sign-ins and leave. */
  records: Map<string, DayCell>;
}

/** Admin only: everything the sheet is filled from, for one cycle. */
export async function fetchAttendanceData(cycle: Cycle): Promise<AttendanceData> {
  const [p, l, a, r] = await Promise.all([
    getDocs(query(collection(db, "punches"), where("day", ">=", cycle.start), where("day", "<=", cycle.end))),
    getDocs(collection(db, "leaves").withConverter(idConverter<LeaveDoc>())),
    getDocs(collection(db, "announcements").withConverter(idConverter<AnnouncementDoc>())),
    getDocs(query(collection(db, "attendanceRecords"), where("date", ">=", cycle.start), where("date", "<=", cycle.end))),
  ]);
  const punches = p.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PunchDoc, "id">) }));
  const approved = l.docs.map((d) => d.data()).filter((x) => x.status === "approved" && x.startDate <= cycle.end && x.endDate >= cycle.start);
  const leaves = approved.filter((x) => !isRegularize(x));
  const regularized = new Map(approved.filter(isRegularize).map((x) => [`${x.applicantId}_${x.startDate}`, x]));
  const holidays = new Map<string, string>();
  for (const x of a.docs.map((d) => d.data())) if (x.kind === "holiday" && x.date >= cycle.start && x.date <= cycle.end) holidays.set(x.date, x.name);
  const records = new Map<string, DayCell>();
  for (const d of r.docs) {
    const x = d.data() as { userId: string; date: string } & DayCell;
    records.set(`${x.userId}_${x.date}`, { status: x.status, leaveType: x.leaveType, wfh: x.wfh, checkIn: x.checkIn, checkOut: x.checkOut, remarks: x.remarks });
  }
  return { punches, leaves, regularized, holidays, records };
}

const LEAVE_COLUMN: Record<LeaveType, string> = { casual: "Casual Leave", sick: "Sick Leave", unpaid: "LOP", other: "Other", wfh: "", optional: "", regularize: "" };

const clock = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * One person's day-by-day cells.
 * Sundays are Weekly Off and holidays are Holiday. Approved leave and work from home come next, unless the person
 * actually signed in that day. An approved correction (Regularize) replaces that day's times. Days with no sign-in and no approved leave are left blank for the admin to mark.
 */
export function planDays(cycle: Cycle, uid: string, data: AttendanceData): DayCell[] {
  const mine = data.punches
    .filter((p) => p.userId === uid)
    .sort((a, b) => (a.at?.toMillis() ?? 0) - (b.at?.toMillis() ?? 0));
  const myLeaves = data.leaves.filter((l) => l.applicantId === uid);

  return cycle.dates.map((date) => {
    const saved = data.records.get(`${uid}_${date}`);
    if (saved) return { ...saved };
    const cell = emptyDay();
    const punches = mine.filter((p) => p.day === date);
    // The day's first sign-in and last sign-out, with [WFH] after a time that was from home.
    // A sign-in without a sign-out shows "-".
    const rec = dayRecord(sessionsOf(punches));
    const tagged = (t: Date, place: string | null) => `${clock(t)}${place === "home" ? "[WFH]" : ""}`;
    cell.checkIn = rec.firstIn ? tagged(rec.firstIn, rec.firstInPlace) : "";
    cell.checkOut = rec.firstIn ? (rec.lastOut ? tagged(rec.lastOut, rec.lastOutPlace) : "-") : "";
    const fix = data.regularized.get(`${uid}_${date}`);
    if (fix?.checkIn) {
      const tag = fix.place === "home" ? "[WFH]" : "";
      cell.checkIn = clockLabel(fix.checkIn) + tag;
      // Left empty when it was asked for during the day: that day's own check-out still counts.
      if (fix.checkOut) cell.checkOut = clockLabel(fix.checkOut) + tag;
      else if (!cell.checkOut) cell.checkOut = "-";
    }
    const worked = punches.length > 0 || !!fix;
    const ins = punches.filter((p) => p.kind === "in");
    const allHome = worked && ins.every((p) => p.place === "home") && (!fix || fix.place === "home");
    const leave = myLeaves.find((l) => l.startDate <= date && l.endDate >= date);
    const holiday = data.holidays.get(date);

    if (isSundayISO(date)) {
      cell.status = "Weekly Off";
      if (worked) cell.remarks = "Worked on weekly off";
    } else if (holiday) {
      cell.status = "Holiday";
      cell.remarks = worked ? `${holiday} (worked)` : holiday;
    } else if (worked) {
      cell.status = allHome ? "WFH" : "Present";
      cell.wfh = allHome ? "Yes" : "No";
      if (leave && leave.type !== "wfh") cell.remarks = leave.halfDay ? "Half-day leave" : "Approved leave, but checked in";
    } else if (leave) {
      if (leave.type === "wfh") {
        cell.status = "WFH";
        cell.wfh = "Yes";
        cell.remarks = "Approved work from home";
      } else if (leave.type === "optional") {
        // An approved optional holiday is a paid day off, not a leave day.
        cell.status = "Holiday";
        cell.remarks = "Optional holiday";
      } else if (leave.type === "unpaid") {
        cell.status = "Absent";
        cell.leaveType = "LOP";
        cell.remarks = leave.halfDay ? "Approved unpaid leave (half day)" : "Approved unpaid leave";
      } else {
        cell.status = "Leave";
        cell.leaveType = LEAVE_COLUMN[leave.type];
        if (leave.halfDay) cell.remarks = "Half day";
      }
    }
    if (rec.auto && !fix?.checkOut) cell.remarks = [cell.remarks, "Checked out automatically"].filter(Boolean).join("; ");
    if (fix) cell.remarks = [cell.remarks, "Regularized"].filter(Boolean).join("; ");
    return cell;
  });
}

export function sheetsFor(cycle: Cycle, people: UserDoc[], data: AttendanceData): EmployeeSheet[] {
  return [...people]
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((u) => ({
      name: u.displayName,
      employeeId: u.employeeId ?? "",
      department: u.department ?? "",
      manager: u.managerName ?? "",
      days: planDays(cycle, u.uid, data),
    }));
}

async function loadTemplate(): Promise<Uint8Array> {
  const res = await fetch(TEMPLATE_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error("The attendance template couldn't be loaded. Try again in a moment.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  // a missing file can come back as the site's home page; a real .xlsx always starts with "PK"
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("The attendance template couldn't be loaded. Try again in a moment.");
  return bytes;
}

/** Builds the sheet in the stored company format and saves it to the admin's computer. */
export async function downloadAttendance(cycle: Cycle, people: UserDoc[]) {
  const [template, data] = await Promise.all([loadTemplate(), fetchAttendanceData(cycle)]);
  const bytes = buildAttendanceWorkbook(template, cycle, sheetsFor(cycle, people, data));
  const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = cycleFileName(cycle);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
