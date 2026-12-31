/**
 * Sends every notification still marked "pending", then exits: by email, and to a Google Chat space as an
 * @mention when GOOGLE_CHAT_WEBHOOK is set. Run on a schedule by .github/workflows/send-emails.yml, because the
 * free Firebase plan can't run Cloud Functions. Each way works on its own: with only a Chat webhook, no email is
 * needed, and with only email, nothing goes to Chat.
 * Prints only counts, ids and error codes: the logs of a public repo are public.
 */
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { appUrl } from "../config";
import { db, type Timestamp } from "../lib/firebase";
import type { NotificationDoc } from "../lib/types";
import { verifySmtp } from "../email/mailer";
import { chatClean, chatConfigured, postToChat } from "./googleChat";
import { claimChat, deliverNotification, errorCodes } from "./email";

const MAX_PER_RUN = 200;
/** After a long outage, don't surprise people with old news. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const emailConfigured = () => ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"].every((k) => !!process.env[k]);

type Doc = QueryDocumentSnapshot;
const millis = (d: Doc) => (d.get("createdAt") as Timestamp | null)?.toMillis() ?? 0;
/** Google Chat has it already, usually from the Cloudflare Worker within seconds. */
const posted = (d: Doc) => !!d.get("chatStatus") && d.get("chatStatus") !== "retry";

/**
 * An @all in a Huddle channel is saved as one alert. This posts it to Google Chat once (for a public channel: a list of
 * names would give away who is in a private one) and turns it into an alert for each member, which are then emailed.
 */
async function spreadToEveryone(chat: boolean): Promise<void> {
  const snap = await db.collection("notifications").where("recipientId", "==", "everyone").where("emailStatus", "==", "pending").limit(50).get();
  for (const d of snap.docs) {
    const n = d.data() as NotificationDoc;
    const channel = (await db.doc(`channels/${n.taskId}`).get()).data() as { kind?: string; memberIds?: string[] } | undefined;
    const ids = channel?.kind === "channel" && channel.memberIds?.includes(n.actorId) ? channel.memberIds.filter((id) => id !== n.actorId).slice(0, 300) : [];
    if (chat && ids.length && n.boardName === "public" && !posted(d) && (await claimChat(d.ref))) {
      const [actor, ...members] = await db.getAll(...[n.actorId, ...ids].map((id) => db.doc(`users/${id}`)));
      const at = members.filter((m) => m.get("active")).map((m) => `<users/${m.get("email")}>`).join(" ");
      try {
        await postToChat(`${at} *${chatClean(actor.get("displayName") ?? "A teammate", 60)}* mentioned everyone in *#${chatClean(n.taskTitle, 40)}* in OneDesk Huddle.\n${appUrl("/huddle")}`);
        await d.ref.update({ chatStatus: "sent" });
      } catch (err) {
        // The emails still go. Only a passing problem is worth another try.
        console.error("Google Chat post failed", errorCodes(err));
        await d.ref.update({ chatStatus: "failed" });
      }
    }
    const batch = db.batch();
    for (const id of ids) batch.set(db.doc(`notifications/${d.id}_${id}`), { ...n, recipientId: id, chatStatus: "skipped" });
    batch.update(d.ref, { emailStatus: "skipped" });
    await batch.commit();
  }
}

async function main(): Promise<void> {
  const chat = chatConfigured();
  await spreadToEveryone(chat);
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

  // A busy conversation can leave several Huddle alerts for one person. The newest one speaks for the others.
  const bursts = new Map<string, Doc[]>();
  const single: Doc[] = [];
  for (const d of pending.docs) {
    const at = millis(d);
    if (at && Date.now() - at > MAX_AGE_MS) {
      await d.ref.update({ emailStatus: "skipped" });
      counts.skipped++;
    } else if (d.get("type") === "huddle") {
      const key = `${d.get("recipientId")}|${d.get("actorId")}|${d.get("taskId")}|${d.get("alsoMentioned")}`;
      bursts.set(key, [...(bursts.get(key) ?? []), d]);
    } else single.push(d);
  }

  for (const doc of single) {
    try {
      counts[await deliverNotification(doc.ref, { email, chat })]++;
    } catch (err) {
      counts.retryLater++;
      console.error("Will retry", doc.id, errorCodes(err));
    }
  }
  for (const docs of bursts.values()) {
    docs.sort((a, b) => millis(b) - millis(a));
    const [lead, ...others] = docs;
    try {
      counts[await deliverNotification(lead.ref, { email, chat }, { email: others.length, chat: others.filter((d) => !posted(d)).length })]++;
      // Email is down: they all wait together.
      if ((await lead.ref.get()).get("emailStatus") === "pending") continue;
      for (const d of others) await d.ref.update({ emailStatus: "skipped", ...(posted(d) ? {} : { chatStatus: "skipped" }) });
      counts.skipped += others.length;
    } catch (err) {
      counts.retryLater++;
      console.error("Will retry", lead.id, errorCodes(err));
    }
  }
  console.log("Notifications:", counts, { email, chat });
  if (counts.retryLater) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Couldn't send notifications", errorCodes(err));
  process.exitCode = 1;
});
