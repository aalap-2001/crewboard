import { addDoc, collection, getDocs, onSnapshot, query, serverTimestamp, where, type FirestoreError, type Timestamp, type Unsubscribe } from "firebase/firestore";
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
  /** A check-out OneDesk made 9 hours after the check-in, because the person hadn't. */
  auto?: boolean;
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

/** Which of these days (30 at most) this person checked in on. */
export async function daysCheckedIn(uid: string, days: string[]): Promise<Set<string>> {
  if (!days.length) return new Set();
  const s = await getDocs(query(col, where("day", "in", days), where("userId", "==", uid)));
  return new Set(s.docs.map((d) => d.data() as PunchDoc).filter((p) => p.kind === "in").map((p) => p.day));
}

export interface Session {
  /** The day the sign-in was filed on. */
  day: string;
  start: Date;
  end: Date | null;
  place: PunchPlace;
  /** Never signed out: the person's next event was another sign-in. It is over, but nobody knows when. */
  missed?: boolean;
  /** Checked out by OneDesk after 9 hours. */
  auto?: boolean;
}

/**
 * Pairs each sign-in with the next sign-out. The last sign-in stays open until the person signs out, or OneDesk does it for
 * them after 9 hours (alerts-script/Code.gs). A sign-in followed by another sign-in was never signed out, and is marked as missed.
 */
export function sessionsOf(punches: PunchDoc[]): Session[] {
  const out: Session[] = [];
  for (const p of punches) {
    const at = p.at ? p.at.toDate() : new Date();
    if (p.kind === "in") {
      const last = out[out.length - 1];
      if (last && !last.end) last.missed = true;
      out.push({ day: p.day, start: at, end: null, place: p.place });
    } else if (out.length && !out[out.length - 1].end) {
      out[out.length - 1].end = at;
      if (p.auto) out[out.length - 1].auto = true;
    }
  }
  return out;
}

/** The session that is still going, if any: it stays open, across midnight too, until the person signs out. */
export function openSession(punches: PunchDoc[]): Session | null {
  const s = sessionsOf(punches);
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
  /** Still signed in. */
  open: boolean;
  /** The day's last sign-in was never signed out, so its hours aren't known. */
  missed: boolean;
  /** The last sign-out was made by OneDesk after 9 hours. */
  auto: boolean;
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
    open: !!last && last.end === null && !last.missed,
    missed: !!last?.missed,
    auto: !!last?.auto,
    spanMs: first && !last.missed ? Math.max(0, (last.end?.getTime() ?? now) - first.start.getTime()) : 0,
    sessions,
  };
}

export function formatWorked(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
