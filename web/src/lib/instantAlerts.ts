import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db, usingEmulators } from "./firebase";

/** The Google Apps Script that sends emails and Google Chat alerts (alerts-script/, set up as in docs/instant-alerts.md). Its address is public: calling it only makes it look for waiting alerts. */
const ALERTS_URL = "";

/**
 * Watches for alerts this person has just caused (a Huddle message, an @mention, a leave request…) and tells the script to
 * send them now. Nothing depends on it: the script also looks by itself every minute.
 */
export function startInstantAlerts(uid: string): () => void {
  if (usingEmulators || !ALERTS_URL) return () => undefined;
  const told = new Set<string>();
  let timer = 0;
  const q = query(collection(db, "notifications"), where("actorId", "==", uid), where("emailStatus", "==", "pending"));
  const stop = onSnapshot(
    q,
    { includeMetadataChanges: true },
    (s) => {
      // Only what the database has accepted.
      const fresh = s.docs.filter((d) => !d.metadata.hasPendingWrites && !d.metadata.fromCache && !told.has(d.id));
      if (!fresh.length) return;
      fresh.forEach((d) => told.add(d.id));
      window.clearTimeout(timer);
      // Apps Script sends no CORS headers, so the answer can't be read. It isn't needed.
      timer = window.setTimeout(() => void fetch(ALERTS_URL, { method: "POST", mode: "no-cors", keepalive: true }).catch(() => undefined), 300);
    },
    () => undefined
  );
  return stop;
}
