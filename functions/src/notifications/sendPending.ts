/**
 * Emails every notification still marked "pending", then exits. Run on a schedule by
 * .github/workflows/send-emails.yml, because the free Firebase plan can't run Cloud Functions.
 * Prints only counts, ids and error codes: the logs of a public repo are public.
 */
import { db, type Timestamp } from "../lib/firebase";
import { verifySmtp } from "../email/mailer";
import { deliverNotification, errorCodes } from "./email";

const MAX_PER_RUN = 200;
/** After a long outage, don't surprise people with old news. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

async function main(): Promise<void> {
  const pending = await db.collection("notifications").where("emailStatus", "==", "pending").limit(MAX_PER_RUN).get();
  const counts = { sent: 0, skipped: 0, failed: 0, retryLater: 0 };

  if (!pending.empty) await verifySmtp(); // server down or wrong password: stop, leaving all of them pending

  for (const doc of pending.docs) {
    try {
      const createdAt = doc.get("createdAt") as Timestamp | null;
      if (createdAt && Date.now() - createdAt.toMillis() > MAX_AGE_MS) {
        await doc.ref.update({ emailStatus: "skipped" });
        counts.skipped++;
        continue;
      }
      counts[await deliverNotification(doc.ref)]++;
    } catch (err) {
      counts.retryLater++;
      console.error("Will retry", doc.id, errorCodes(err));
    }
  }
  console.log("Notification emails:", counts);
  if (counts.retryLater) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Couldn't send notification emails", errorCodes(err));
  process.exitCode = 1;
});
