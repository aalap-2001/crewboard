import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import type { DocumentReference } from "firebase-admin/firestore";
import { appUrl, SMTP_SECRETS } from "../config";
import { db } from "../lib/firebase";
import type { LeaveDetails, LeaveDoc, NotificationDoc, UserDoc } from "../lib/types";
import { sendEmail } from "../email/mailer";
import { ChatError, chatClean, postToChat } from "./googleChat";
import { leaveDecisionEmail, leaveRequestEmail, mentionEmail } from "../email/messages";
import type { RenderedEmail } from "../email/render";

interface Messages {
  /** Null when this kind isn't emailed, or the person turned that email off. */
  email: RenderedEmail | null;
  /** The same news as a Google Chat message that @mentions the recipient. */
  chat: string;
}

const dates = (l: LeaveDoc) => (l.startDate === l.endDate ? l.startDate : `${l.startDate} to ${l.endDate}`);

/** The email and Chat message for a notification, or null when this kind isn't sent or the person opted out. */
async function buildMessages(n: NotificationDoc, recipient: UserDoc, actorName: string, more = 0): Promise<Messages | null> {
  const name = recipient.displayName;
  const at = `<users/${recipient.email}>`;
  const who = `*${chatClean(actorName, 60)}*`;

  if (n.type === "huddle") {
    // Huddle can be private, so the alert never says what was written, and a private conversation is never named.
    const url = appUrl("/huddle");
    const sent = more > 0 ? `sent you ${more + 1} messages` : "sent you a message";
    if (!n.alsoMentioned) return { email: null, chat: `${at} ${who} ${sent.replace("message", "direct message")} in OneDesk Huddle.\n${url}` };
    const where = n.boardName === "public" && n.taskTitle ? `*#${chatClean(n.taskTitle, 40)}*` : "a private channel";
    return { email: null, chat: `${at} ${who} mentioned you in ${where} in OneDesk Huddle.${more > 0 ? ` (${more + 1} times)` : ""}\n${url}` };
  }

  if (n.type === "mentioned" || (n.type === "assigned" && n.alsoMentioned)) {
    const url = appUrl(n.ticketId ? `/tickets/${n.ticketId}` : `/boards/${n.boardId}/tasks/${n.taskId}`);
    // The email follows the person's email setting; Google Chat is how the team asked to be reached, so it always goes.
    const email = !recipient.notificationPrefs?.emailOnMention ? null : mentionEmail({
      name,
      actorName,
      taskTitle: n.taskTitle,
      boardName: n.boardName,
      isTicket: !!n.ticketId,
      snippet: n.snippet,
      inComment: !!n.commentId,
      url,
    });
    const what = n.type === "assigned" ? "assigned you and mentioned you in" : n.commentId ? "mentioned you in a comment on" : "mentioned you in";
    const where = !n.ticketId && n.boardName ? ` (${chatClean(n.boardName, 60)})` : "";
    const quote = n.snippet ? `\n> ${chatClean(n.snippet)}` : "";
    return { email, chat: `${at} ${who} ${what} *${chatClean(n.taskTitle, 120)}*${where}${quote}\n${url}` };
  }

  if ((n.type === "leave_request" || n.type === "leave_decision") && n.leaveId) {
    // Read the request itself rather than trusting the text the browser put in the notification.
    const ref = db.doc(`leaves/${n.leaveId}`);
    const [leaveSnap, detailsSnap] = await db.getAll(ref, ref.collection("details").doc("info"));
    const leave = leaveSnap.data() as LeaveDoc | undefined;
    const details = detailsSnap.data() as LeaveDetails | undefined;
    if (!leave) return null;
    const url = appUrl("/updates");

    if (n.type === "leave_request") {
      if (leave.status !== "pending") return null; // already withdrawn or decided
      const email = leaveRequestEmail({ name, applicantName: actorName, leave, reason: details?.reason ?? "", url });
      const kind = `${leave.type}${leave.halfDay ? ", half day" : ""}`;
      return { email, chat: `${at} ${who} asked for leave: ${dates(leave)} (${chatClean(kind, 40)}). It is waiting for your decision.\n${url}` };
    }
    if (leave.status === "pending") return null;
    // The saved comment belongs to the approve/decline reply, not to a later cancellation.
    const comment = leave.status === "cancelled" ? "" : (details?.decisionComment ?? "");
    const email = leaveDecisionEmail({ name, approverName: actorName, leave, decision: leave.status, comment, url });
    const said = comment ? ` > ${chatClean(comment)}` : "";
    return { email, chat: `${at} ${who} ${chatClean(leave.status, 20)} your leave request for ${dates(leave)}.${said}\n${url}` };
  }

  return null;
}

/** Only codes, never the message: SMTP errors can quote the recipient's address, and Actions logs may be public. */
export function errorCodes(err: unknown) {
  const e = err as { code?: unknown; responseCode?: unknown; command?: unknown } | null;
  return { code: e?.code, responseCode: e?.responseCode, command: e?.command };
}

export type DeliveryResult = "sent" | "skipped" | "failed";

/** Which ways to deliver: the email, the Google Chat post, or both. */
export interface Channels {
  email: boolean;
  chat: boolean;
}

/**
 * Sends one "pending" notification and records the result: @mentions, leave requests (to each
 * approver) and the approver's reply (to the applicant). It goes by email and, when a Google Chat
 * space is connected, as an @mention there. Each way is recorded on its own, so a retry never sends
 * the same thing twice. An address the mail server refuses for good is marked "failed"; any other
 * error is thrown and the notification stays "pending".
 */
export async function deliverNotification(
  ref: DocumentReference,
  via: Channels = { email: true, chat: false },
  /** For a burst of Huddle messages that is posted as one: how many others it stands for. */
  more = 0
): Promise<DeliveryResult> {
  // Read it now: it may have been handled since the caller saw it.
  const n = (await ref.get()).data() as NotificationDoc | undefined;
  if (!n || n.emailStatus !== "pending") return "skipped";

  const [recipientSnap, actorSnap] = await db.getAll(db.doc(`users/${n.recipientId}`), db.doc(`users/${n.actorId}`));
  const recipient = recipientSnap.data() as UserDoc | undefined;
  const actorName = (actorSnap.data() as UserDoc | undefined)?.displayName ?? "A teammate";
  const msgs = recipient?.active ? await buildMessages(n, recipient, actorName, more) : null;
  const email = msgs?.email ?? null;

  // Google Chat first, and written down at once, so a later email problem can't make it post twice.
  if (msgs && via.chat && !n.chatStatus) {
    try {
      await postToChat(msgs.chat);
      await ref.update({ chatStatus: "sent" });
    } catch (err) {
      if (!(err instanceof ChatError) || err.temporary) throw err;
      logger.error("Google Chat refused the message", { id: ref.id, status: err.status });
      await ref.update({ chatStatus: "failed" });
    }
  }

  // Nothing to email (this kind isn't emailed, or the person turned it off): done. Email switched off for this
  // run: leave it pending for when it is switched on.
  if (!email) {
    await ref.update({ emailStatus: "skipped" });
    return "skipped";
  }
  if (!via.email) return "skipped";

  let result: DeliveryResult = "skipped";
  if (recipient && email) {
    try {
      await sendEmail(recipient.email, email);
      result = "sent";
    } catch (err) {
      const { code, responseCode } = errorCodes(err);
      if (code !== "EENVELOPE" || typeof responseCode !== "number" || responseCode < 500) throw err;
      logger.error("Mail server refused the address", { id: ref.id, responseCode });
      result = "failed";
    }
  }
  await ref.update({ emailStatus: result });
  return result;
}

/**
 * Sends each email within seconds, but needs the Blaze plan. Not deployed: on the free plan the
 * "Send notification emails" GitHub workflow runs sendPending.ts instead. Use one or the other.
 */
export const onNotificationCreated = onDocumentCreated(
  { document: "notifications/{id}", secrets: SMTP_SECRETS },
  async (event) => {
    if (event.data?.get("emailStatus") !== "pending") return;
    try {
      await deliverNotification(event.data.ref);
    } catch (err) {
      logger.error("Notification email failed", { id: event.data.ref.id, ...errorCodes(err) });
      await event.data.ref.update({ emailStatus: "failed" });
    }
  }
);
