import { collection, onSnapshot, query, where } from "firebase/firestore";
import { auth, db, usingEmulators } from "./firebase";
import type { NotificationDoc } from "./types";

/** The Cloudflare Worker that sends alerts straight away (worker/notify.js). Its address is public; it checks who is calling. */
const ALERTS_URL = "https://onedesk-alerts.aalap.workers.dev";

const FRESH_MS = 60 * 60 * 1000;
/** A Huddle chat pings the other person at most this often; the rest are summed up by the regular job. */
const HUDDLE_EVERY_MS = 5 * 60 * 1000;

/** True when this conversation hasn't pinged this person lately (shared by every OneDesk tab). */
function huddleDue(n: NotificationDoc): boolean {
  const key = `onedesk.ping.${n.taskId}.${n.recipientId}`;
  try {
    if (Date.now() - Number(localStorage.getItem(key) ?? 0) < HUDDLE_EVERY_MS) return false;
    localStorage.setItem(key, String(Date.now()));
  } catch {
    /* private mode: ping every time */
  }
  return true;
}

async function send(ids: string[]) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) return;
  await fetch(ALERTS_URL, { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
}

/**
 * Watches for alerts this person has just caused (an @mention, a leave request…) and asks the Worker to send them now.
 * Nothing depends on it: whatever it misses, the GitHub job picks up a little later.
 */
export function startInstantAlerts(uid: string): () => void {
  if (usingEmulators) return () => undefined;
  const asked = new Set<string>();
  const q = query(collection(db, "notifications"), where("actorId", "==", uid), where("emailStatus", "==", "pending"));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (s) => {
      const ids: string[] = [];
      for (const d of s.docs) {
        // Only what the database has accepted.
        if (d.metadata.hasPendingWrites || d.metadata.fromCache || asked.has(d.id)) continue;
        const n = d.data() as NotificationDoc & { chatStatus?: string };
        const at = n.createdAt?.toMillis() ?? 0;
        asked.add(d.id);
        if (n.chatStatus || Date.now() - at > FRESH_MS) continue;
        if (n.type === "huddle" && !huddleDue(n)) continue;
        ids.push(d.id);
      }
      for (let i = 0; i < ids.length; i += 10) void send(ids.slice(i, i + 10)).catch(() => undefined);
    },
    () => undefined
  );
}
