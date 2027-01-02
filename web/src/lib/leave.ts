import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type FirestoreError,
  type Query,
  type Unsubscribe,
  type WriteBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { idConverter } from "./firestore";
import { addDaysISO, formatDate } from "./dates";
import {
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  LEAVE_YEARLY_DAYS,
  type LeaveDetails,
  type LeaveDoc,
  type LeaveType,
} from "./types";

type OnError = (e: FirestoreError) => void;

const leavesCol = collection(db, "leaves").withConverter(idConverter<LeaveDoc>());
const leaveRef = (id: string) => doc(db, "leaves", id);
const detailsRef = (id: string) => doc(db, "leaves", id, "details", "info");

const newestFirst = (a: LeaveDoc, b: LeaveDoc) => (b.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER) - (a.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER);

/**
 * Leave requests are private. Admins see every request; everyone else sees only their own and the ones that name them as an
 * approver (the database rules enforce the same, so a member's list can never include anyone else's leave).
 */
export function watchRequests(isAdmin: boolean, uid: string, onNext: (l: LeaveDoc[]) => void, onError: OnError): Unsubscribe {
  if (isAdmin) return onSnapshot(query(leavesCol, orderBy("createdAt", "desc"), limit(400)), (s) => onNext(s.docs.map((d) => d.data())), onError);
  const parts = new Map<string, LeaveDoc[]>();
  const keys = ["mine", "asked", "askedMany"];
  const emit = () => {
    if (parts.size < keys.length) return;
    const all = new Map<string, LeaveDoc>();
    parts.forEach((list) => list.forEach((l) => all.set(l.id, l)));
    onNext([...all.values()].sort(newestFirst));
  };
  const listen = (key: string, q: Query<LeaveDoc>) =>
    onSnapshot(
      q,
      (s) => {
        parts.set(key, s.docs.map((d) => d.data()));
        emit();
      },
      onError
    );
  const stops = [
    listen("mine", query(leavesCol, where("applicantId", "==", uid), limit(400))),
    listen("asked", query(leavesCol, where("approverId", "==", uid), limit(400))),
    listen("askedMany", query(leavesCol, where("approverIds", "array-contains", uid), limit(400))),
  ];
  return () => stops.forEach((stop) => stop());
}

/** A request to correct one day's attendance. It is approved like leave, but nobody is away because of it. */
export const isRegularize = (l: Pick<LeaveDoc, "type">) => l.type === "regularize";

/** The same without attendance corrections: leave, work from home and optional holidays only. */
export function watchLeaves(isAdmin: boolean, uid: string, onNext: (l: LeaveDoc[]) => void, onError: OnError): Unsubscribe {
  return watchRequests(isAdmin, uid, (all) => onNext(all.filter((l) => !isRegularize(l))), onError);
}

/** Only the applicant, the approver and admins may read this (firestore.rules); others get a permission error. */
export function watchLeaveDetails(id: string, onNext: (d: LeaveDetails | null) => void, onError: OnError): Unsubscribe {
  return onSnapshot(detailsRef(id), (s) => onNext(s.exists() ? (s.data() as LeaveDetails) : null), onError);
}

// ---------- days ----------
const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function isSunday(iso: string) {
  return parse(iso).getDay() === 0;
}

/** Working days in a leave: Sundays and holidays are not counted; a half day counts 0.5. */
export function leaveDays(startDate: string, endDate: string, halfDay: boolean, holidays: Set<string>): number {
  let n = 0;
  for (let d = startDate, guard = 0; d <= endDate && guard < 400; d = addDaysISO(d, 1), guard++) {
    if (!isSunday(d) && !holidays.has(d)) n += 1;
  }
  return halfDay ? n * 0.5 : n;
}

export function formatDays(n: number) {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/** "Dec 24, 2026", or "Dec 24 – Dec 26, 2026" (the year is shown once when both days are in the same year). */
export function formatRange(start: string, end: string) {
  if (start === end) return formatDate(start);
  const first = start.slice(0, 4) === end.slice(0, 4) ? formatDate(start).replace(/, \d{4}$/, "") : formatDate(start);
  return `${first} – ${formatDate(end)}`;
}

/**
 * Paid days used in one calendar year (the balance starts again on Jan 1) for one person: approved days, and days
 * still waiting. Unpaid leave and work from home are not counted. A leave that runs across New Year counts each
 * day in the year it falls in.
 */
export function leaveBalance(leaves: LeaveDoc[], uid: string, holidays: Set<string>, year = new Date().getFullYear()) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  let used = 0;
  let pending = 0;
  for (const l of leaves) {
    if (l.applicantId !== uid || l.type === "unpaid" || l.type === "wfh" || l.type === "optional" || isRegularize(l)) continue;
    if (l.endDate < first || l.startDate > last) continue;
    const days = leaveDays(l.startDate < first ? first : l.startDate, l.endDate > last ? last : l.endDate, l.halfDay, holidays);
    if (l.status === "approved") used += days;
    else if (l.status === "pending") pending += days;
  }
  return { used, pending, total: LEAVE_YEARLY_DAYS, left: Math.max(0, LEAVE_YEARLY_DAYS - used), year };
}

// ---------- writes ----------
/** Everyone who can approve this request (older requests have just the one). */
export function approversOf(l: Pick<LeaveDoc, "approverId" | "approverIds">): string[] {
  return l.approverIds?.length ? l.approverIds : [l.approverId];
}

/** "Casual leave" or "Work from home". */
export function requestName(type: LeaveType) {
  if (type === "unpaid") return "LOP (loss of pay)";
  return type === "wfh" || type === "optional" || type === "regularize" ? LEAVE_TYPE_LABELS[type] : `${LEAVE_TYPE_LABELS[type]} leave`;
}

/**
 * The optional holiday this person has taken in a calendar year, if any. A request that is waiting or approved uses up the
 * one allowance; a declined or cancelled one gives it back.
 */
export function optionalHolidayTaken(leaves: LeaveDoc[], uid: string, year: number): LeaveDoc | null {
  return leaves.find((l) => l.applicantId === uid && l.type === "optional" && (l.status === "pending" || l.status === "approved") && l.startDate.startsWith(`${year}-`)) ?? null;
}

/**
 * One marker document per person and year (its id is "uid_year") is created together with the request. The database rules
 * only let a document be created once, so a second optional holiday in the same year cannot be saved.
 */
const optionalMarker = (uid: string, date: string) => doc(db, "optionalUse", `${uid}_${date.slice(0, 4)}`);

function title(l: Pick<LeaveDoc, "type" | "startDate" | "endDate" | "halfDay">) {
  return `${requestName(l.type)}${l.halfDay ? " (half day)" : ""}, ${formatRange(l.startDate, l.endDate)}`.slice(0, 200);
}

function notify(
  w: WriteBatch,
  uid: string,
  leaveId: string,
  l: Pick<LeaveDoc, "type" | "startDate" | "endDate" | "halfDay">,
  recipientId: string,
  type: "leave_request" | "leave_decision" | "leave_cancel",
  snippet: string
) {
  if (!recipientId || recipientId === uid) return;
  w.set(doc(collection(db, "notifications")), {
    recipientId,
    type,
    alsoMentioned: false,
    actorId: uid,
    taskId: "",
    boardId: "",
    leaveId,
    taskTitle: title(l),
    boardName: "Leave",
    source: "leave",
    commentId: null,
    snippet: snippet.slice(0, 300),
    read: false,
    readAt: null,
    // "pending" asks the "Send notification emails" workflow to email it: requests to approvers, replies to the applicant.
    emailStatus: type === "leave_cancel" ? "skipped" : "pending",
    createdAt: serverTimestamp(),
  });
}

export interface LeaveInput {
  /** One or more people; any one of them can approve or decline. */
  approverIds: string[];
  type: LeaveType;
  startDate: string;
  endDate: string;
  halfDay: boolean;
  reason: string;
}

/** Saves the request, its private details and the approver's notification in one batch. */
export async function applyForLeave(uid: string, input: LeaveInput) {
  const ref = doc(collection(db, "leaves"));
  const batch = writeBatch(db);
  batch.set(ref, {
    applicantId: uid,
    approverId: input.approverIds[0],
    approverIds: input.approverIds,
    type: input.type,
    startDate: input.startDate,
    endDate: input.endDate,
    halfDay: input.halfDay,
    status: "pending",
    cancelRequested: false,
    decidedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(detailsRef(ref.id), { reason: input.reason.trim(), decisionComment: "" });
  if (input.type === "optional") batch.set(optionalMarker(uid, input.startDate), { applicantId: uid, leaveId: ref.id, date: input.startDate });
  for (const a of input.approverIds) notify(batch, uid, ref.id, input, a, "leave_request", input.reason.trim());
  await batch.commit();
}

/** "09:30" as "9:30 AM". */
export function clockLabel(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "9:30 AM to 6:30 PM", or "Check-in at 9:30 AM" for a day that is still going. */
export const workedHours = (l: Pick<LeaveDoc, "checkIn" | "checkOut">) => (l.checkOut ? `${clockLabel(l.checkIn ?? "")} to ${clockLabel(l.checkOut)}` : `Check-in at ${clockLabel(l.checkIn ?? "")}`);

export interface RegularizeInput {
  approverIds: string[];
  date: string;
  checkIn: string;
  /** "" when the day is today and the person is still working. */
  checkOut: string;
  place: "office" | "home";
  reason: string;
}

/**
 * The days, out of these, this person was expected to check in on: not Sundays, holidays or full days of leave (asked for or
 * approved), and not days they have already asked to regularize. Work from home and the other half of a half day still count.
 */
export function daysExpected(uid: string, days: string[], holidays: Set<string>, requests: LeaveDoc[]): string[] {
  const off = requests.filter((l) => l.applicantId === uid && (l.status === "pending" || l.status === "approved") && l.type !== "wfh" && !l.halfDay);
  return days.filter((d) => !isSunday(d) && !holidays.has(d) && !off.some((l) => l.startDate <= d && d <= l.endDate));
}

/** Asks for one day's attendance to be corrected. Nothing changes in the attendance until someone approves it. */
export async function askToRegularize(uid: string, input: RegularizeInput) {
  const ref = doc(collection(db, "leaves"));
  const batch = writeBatch(db);
  const request = { type: "regularize" as const, startDate: input.date, endDate: input.date, halfDay: false };
  batch.set(ref, {
    ...request,
    applicantId: uid,
    approverId: input.approverIds[0],
    approverIds: input.approverIds,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    place: input.place,
    status: "pending",
    cancelRequested: false,
    decidedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(detailsRef(ref.id), { reason: input.reason.trim(), decisionComment: "" });
  for (const a of input.approverIds) notify(batch, uid, ref.id, request, a, "leave_request", input.reason.trim());
  await batch.commit();
}

/** The chosen approver approves or declines, optionally with a comment. */
export async function decideLeave(uid: string, leave: LeaveDoc, decision: "approved" | "declined", comment: string) {
  const batch = writeBatch(db);
  batch.update(leaveRef(leave.id), { status: decision, decidedAt: serverTimestamp(), decidedBy: uid, updatedAt: serverTimestamp() });
  batch.update(detailsRef(leave.id), { decisionComment: comment.trim() });
  // A declined optional holiday gives the person their one allowance back.
  if (decision === "declined" && leave.type === "optional") batch.delete(optionalMarker(leave.applicantId, leave.startDate));
  const c = comment.trim();
  notify(batch, uid, leave.id, leave, leave.applicantId, "leave_decision", `${LEAVE_STATUS_LABELS[decision]}${c ? `: ${c}` : ""}`);
  await batch.commit();
}

/** The applicant withdraws a request that has not been decided yet. */
export async function withdrawLeave(uid: string, leave: LeaveDoc) {
  const batch = writeBatch(db);
  batch.update(leaveRef(leave.id), { status: "cancelled", updatedAt: serverTimestamp() });
  if (leave.type === "optional") batch.delete(optionalMarker(leave.applicantId, leave.startDate));
  for (const a of approversOf(leave)) notify(batch, uid, leave.id, leave, a, "leave_cancel", "Withdrew the request.");
  await batch.commit();
}

/** After approval the applicant can only ask; the approver (or an admin) does the cancelling. */
export async function askToCancelLeave(uid: string, leave: LeaveDoc) {
  const batch = writeBatch(db);
  batch.update(leaveRef(leave.id), { cancelRequested: true, updatedAt: serverTimestamp() });
  for (const a of approversOf(leave)) notify(batch, uid, leave.id, leave, a, "leave_cancel", "Asked to cancel this approved request.");
  await batch.commit();
}

/** The approver (or an admin) cancels approved leave. */
export async function cancelApprovedLeave(uid: string, leave: LeaveDoc) {
  const batch = writeBatch(db);
  batch.update(leaveRef(leave.id), { status: "cancelled", updatedAt: serverTimestamp() });
  if (leave.type === "optional") batch.delete(optionalMarker(leave.applicantId, leave.startDate));
  notify(batch, uid, leave.id, leave, leave.applicantId, "leave_decision", "Cancelled");
  await batch.commit();
}
