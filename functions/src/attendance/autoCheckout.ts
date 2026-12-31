/**
 * Checks out anyone who has been checked in for 9 hours, at exactly 9 hours after that check-in, and leaves them an email
 * about it (sent by sendPending.ts). NOT SWITCHED ON YET: docs/instant-alerts.md says how.
 * Nothing already saved is changed: it adds the missing check-out, marked as automatic. If they are still working, they
 * check in again.
 * Prints only counts: the logs of a public repo are public.
 */
import { db, FieldValue, Timestamp } from "../lib/firebase";
import { errorCodes } from "../notifications/email";
import type { NotificationDoc, PunchDoc } from "../lib/types";

export const SHIFT_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Punch = PunchDoc & { id: string };

/** Each person's check-in that is still open after 9 hours. */
export function overdue(punches: Punch[], now: number): Punch[] {
  const last = new Map<string, Punch>();
  for (const p of punches) {
    const cur = last.get(p.userId);
    if (!cur || p.at.toMillis() >= cur.at.toMillis()) last.set(p.userId, p);
  }
  return [...last.values()].filter((p) => p.kind === "in" && now - p.at.toMillis() >= SHIFT_MS);
}

async function main(): Promise<void> {
  const now = Date.now();
  // Days are saved as the person's own calendar date, so look a day either side of today's date in UTC.
  const days = [-2, -1, 0, 1].map((d) => new Date(now + d * DAY_MS).toISOString().slice(0, 10));
  const snap = await db.collection("punches").where("day", "in", days).get();
  const open = overdue(snap.docs.filter((d) => d.get("at")).map((d) => ({ id: d.id, ...(d.data() as PunchDoc) })), now);

  let done = 0;
  for (const p of open) {
    // The id comes from the check-in, so the same one can never be closed twice.
    const out = db.doc(`punches/auto_${p.id}`);
    const batch = db.batch();
    const punch: PunchDoc = { userId: p.userId, kind: "out", place: p.place, day: p.day, at: Timestamp.fromMillis(p.at.toMillis() + SHIFT_MS), auto: true };
    batch.create(out, punch);
    const note: NotificationDoc = {
      recipientId: p.userId,
      type: "punch_out",
      alsoMentioned: false,
      actorId: "system",
      taskId: "",
      boardId: "",
      punchId: out.id,
      taskTitle: "",
      boardName: "Attendance",
      source: "punch",
      commentId: null,
      snippet: "",
      read: false,
      readAt: null,
      emailStatus: "pending",
      createdAt: FieldValue.serverTimestamp(),
    };
    batch.create(db.doc(`notifications/${out.id}`), note);
    try {
      await batch.commit();
      done++;
    } catch (err) {
      // 6 = already there: another run did it.
      if ((err as { code?: unknown }).code !== 6) throw err;
    }
  }
  console.log("Automatic check-outs:", done);
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Couldn't check people out", errorCodes(err));
    process.exitCode = 1;
  });
}
