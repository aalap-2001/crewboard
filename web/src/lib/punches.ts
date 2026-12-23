import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch, type FirestoreError, type Timestamp, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";

export type PunchKind = "in" | "out";
export type PunchPlace = "office" | "home";
export const PLACE_LABELS: Record<PunchPlace, string> = { office: "Office", home: "Work from home" };

export interface PunchDoc {
  id: string;
  userId: string;
  kind: PunchKind;
  place: PunchPlace;
  /** The working day this belongs to (resets at 9:15 AM). */
  day: string;
  at: Timestamp | null;
}

const col = collection(db, "punches");
const MAX_ADMINS_NOTIFIED = 8;

/** Admins pass no uid and see everyone's punches for the day; everyone else must ask for their own only. */
export function watchPunches(day: string, uid: string | null, onNext: (p: PunchDoc[]) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  const q = uid ? query(col, where("day", "==", day), where("userId", "==", uid)) : query(col, where("day", "==", day));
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

const clock = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Saves the punch and tells every admin (not the person themselves) in the same batch. */
export function punch(uid: string, day: string, kind: PunchKind, place: PunchPlace, adminIds: string[]) {
  const w = writeBatch(db);
  const ref = doc(col);
  w.set(ref, { userId: uid, kind, place, day, at: serverTimestamp() });
  adminIds
    .filter((id) => id !== uid)
    .slice(0, MAX_ADMINS_NOTIFIED)
    .forEach((recipientId) =>
      w.set(doc(collection(db, "notifications")), {
        recipientId,
        type: kind === "in" ? "punch_in" : "punch_out",
        alsoMentioned: false,
        actorId: uid,
        taskId: "",
        boardId: "",
        punchId: ref.id,
        taskTitle: `${clock()} \u00b7 ${PLACE_LABELS[place]}`,
        boardName: "Attendance",
        source: "punch",
        commentId: null,
        snippet: "",
        read: false,
        readAt: null,
        emailStatus: "skipped",
        createdAt: serverTimestamp(),
      })
    );
  return w.commit();
}

export interface Session {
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
    if (p.kind === "in") out.push({ start: at, end: null, place: p.place });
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

export function workedMs(sessions: Session[], now = Date.now()) {
  return sessions.reduce((t, s) => t + ((s.end?.getTime() ?? now) - s.start.getTime()), 0);
}

export function formatWorked(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
