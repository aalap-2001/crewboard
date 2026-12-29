/**
 * Sends every notification still marked "pending", then exits: by email, and to a Google Chat space as an
 * @mention when GOOGLE_CHAT_WEBHOOK is set. Run on a schedule by .github/workflows/send-emails.yml, because the
 * free Firebase plan can't run Cloud Functions. Each way works on its own: with only a Chat webhook, no email is
 * needed, and with only email, nothing goes to Chat.
 * Prints only counts, ids and error codes: the logs of a public repo are public.
 */
import { db, type Timestamp } from "../lib/firebase";
import { verifySmtp } from "../email/mailer";
import { chatConfigured } from "./googleChat";
import { deliverNotification, errorCodes } from "./email";

const MAX_PER_RUN = 200;
/** After a long outage, don't surprise people with old news. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const emailConfigured = () => ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"].every((k) => !!process.env[k]);

async function main(): Promise<void> {
  const pending = await db.collection("notifications").where("emailStatus", "==", "pending").limit(MAX_PER_RUN).get();
  const counts = { sent: 0, skipped: 0, failed: 0, retryLater: 0 };

  let email = false;
  if (emailConfigured() && !pending.empty) {
    try {
      await verifySmtp();
      email = true;
    } catch (err) {
      // Server down or wrong password: email waits, everything stays pending. Google Chat carries on.
      console.error("Email is not working right now", errorCodes(err));
      process.exitCode = 1;
    }
  }
  const chat = chatConfigured();

  // A busy conversation can leave several Huddle alerts for one person. Post one Chat message for the lot:
  // the newest one speaks for the others, which are marked as covered.
  const lead = new Map<string, { id: string; at: number; count: number }>();
  const key = (d: (typeof pending.docs)[number]) => `${d.get("recipientId")}|${d.get("taskId")}|${d.get("alsoMentioned")}`;
  for (const d of pending.docs) {
    if (d.get("type") !== "huddle") continue;
    const at = (d.get("createdAt") as Timestamp | null)?.toMillis() ?? 0;
    const cur = lead.get(key(d));
    lead.set(key(d), { id: !cur || at >= cur.at ? d.id : cur.id, at: Math.max(at, cur?.at ?? 0), count: (cur?.count ?? 0) + 1 });
  }

  for (const doc of pending.docs) {
    try {
      if (doc.get("type") === "huddle") {
        const group = lead.get(key(doc))!;
        if (group.id !== doc.id) {
          await doc.ref.update({ emailStatus: "skipped", chatStatus: "skipped" });
          counts.skipped++;
          continue;
        }
        counts[await deliverNotification(doc.ref, { email, chat }, group.count - 1)]++;
        continue;
      }
      const createdAt = doc.get("createdAt") as Timestamp | null;
      if (createdAt && Date.now() - createdAt.toMillis() > MAX_AGE_MS) {
        await doc.ref.update({ emailStatus: "skipped" });
        counts.skipped++;
        continue;
      }
      counts[await deliverNotification(doc.ref, { email, chat })]++;
    } catch (err) {
      counts.retryLater++;
      console.error("Will retry", doc.id, errorCodes(err));
    }
  }
  console.log("Notifications:", counts, { email, chat });
  if (counts.retryLater) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Couldn't send notifications", errorCodes(err));
  process.exitCode = 1;
});
