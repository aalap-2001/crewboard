import { addDoc, collection, onSnapshot, query, serverTimestamp, where, type FirestoreError, type Timestamp, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";

export type PunchKind = "in" | "out";
export type PunchPlace = "office" | "home";
export const PLACE_LABELS: Record<PunchPlace, string> = { office: "Office", home: "Work from home" };

export interface PunchDoc {
  id: string;
  userId: string;
  kind: PunchKind;
  place: PunchPlace;
  /** The calendar day this event belongs to. A sign-out is filed on the same day as the sign-in it ends. */
  day: string;
  at: Timestamp | null;
}

const col = collection(db, "punches");

/**
 * Admins pass no uid and see everyone's punches for the day (or days); everyone else must ask for their own only.
 * Ask for today and yesterday together to know whether someone is still signed in across midnight.
 */
export function watchPunches(day: string | string[], uid: string | null, onNext: (p: PunchDoc[]) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  const days = Array.isArray(day) ? day : [day];
  const dayFilter = days.length === 1 ? where("day", "==", days[0]) : where("day", "in", days);
  const q = uid ? query(col, dayFilter, where("userId", "==", uid)) : query(col, dayFilter);
  return onSnapshot(
    q,
    (s) =>
      onNext(
        s.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PunchDoc, "id">) }))
          .sort((a, b) => (a.at?.toMillis() ?? Date.now()) - (b.at?.toMillis() ?? Date.now()))
      ),
    onError
  );
}

/**
 * Records one sign-in or sign-out event. It is saved once and never changed or removed. A sign-in goes on today's date;
 * pass the day of the open sign-in for a sign-out, so the pair stays together even across midnight.
 * Nobody is notified; admins see it in the Attendance table.
 */
export function punch(uid: string, day: string, kind: PunchKind, place: PunchPlace) {
  return addDoc(col, { userId: uid, kind, place, day, at: serverTimestamp() });
}

export interface Session {
  /** The day the sign-in was filed on. */
  day: string;
  start: Date;
  end: Date | null;
  place: PunchPlace;
  /** Signed out by the system because the person forgot to, after 9 hours. */
  auto?: boolean;
}

/** Someone who forgets to sign out is signed out automatically once they have been in for 9 hours. */
export const AUTO_SIGNOUT_MS = 9 * 60 * 60 * 1000;

/**
 * Pairs each sign-in with the next sign-out. A sign-in with no sign-out is still open, until it
 * reaches 9 hours: then it counts as signed out at exactly 9 hours (a later manual sign-out can't stretch it).
 */
export function sessionsOf(punches: PunchDoc[], now = Date.now()): Session[] {
  const out: Session[] = [];
  for (const p of punches) {
    const at = p.at ? p.at.toDate() : new Date();
    if (p.kind === "in") out.push({ day: p.day, start: at, end: null, place: p.place });
    else if (out.length && !out[out.length - 1].end) out[out.length - 1].end = at;
  }
  for (const s of out) {
    const limit = s.start.getTime() + AUTO_SIGNOUT_MS;
    if ((s.end?.getTime() ?? now) >= limit && (s.end ? s.end.getTime() > limit : now >= limit)) {
      s.end = new Date(limit);
      s.auto = true;
    }
  }
  return out;
}

/** True while the last session is still going (signed in and not yet auto signed out). */
export const isSignedIn = (punches: PunchDoc[], now = Date.now()) => {
  const s = sessionsOf(punches, now);
  return s.length > 0 && s[s.length - 1].end === null;
};

/** The session that is still going, if any: it stays open across midnight until a sign-out (or 9 hours). */
export function openSession(punches: PunchDoc[], now = Date.now()): Session | null {
  const s = sessionsOf(punches, now);
  return s.length && s[s.length - 1].end === null ? s[s.length - 1] : null;
}

/**
 * One person's attendance for one day, worked out from their sign-in and sign-out events:
 * the first sign-in, the last sign-out, and the hours between them (to now while still signed in).
 */
export interface DayRecord {
  firstIn: Date | null;
  firstInPlace: PunchPlace | null;
  lastOut: Date | null;
  lastOutPlace: PunchPlace | null;
  /** The last sign-out was done by the system after 9 hours. */
  auto: boolean;
  open: boolean;
  spanMs: number;
  sessions: Session[];
}

export function dayRecord(sessions: Session[], now = Date.now()): DayRecord {
  const first = sessions[0];
  const last = sessions[sessions.length - 1];
  return {
    firstIn: first?.start ?? null,
    firstInPlace: first?.place ?? null,
    lastOut: last?.end ?? null,
    lastOutPlace: last?.end ? last.place : null,
    auto: !!last?.auto,
    open: !!last && last.end === null,
    spanMs: first ? Math.max(0, (last.end?.getTime() ?? now) - first.start.getTime()) : 0,
    sessions,
  };
}

export function formatWorked(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
