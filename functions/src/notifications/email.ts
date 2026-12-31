import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import type { DocumentReference, Timestamp } from "firebase-admin/firestore";
import { appUrl, SMTP_SECRETS } from "../config";
import { db } from "../lib/firebase";
import type { LeaveDetails, LeaveDoc, NotificationDoc, PunchDoc, UserDoc } from "../lib/types";
import { sendEmail } from "../email/mailer";
import { ChatError, chatClean, postToChat } from "./googleChat";
import { assignmentEmail, autoCheckoutEmail, huddleEmail, leaveDecisionEmail, leaveRequestEmail, mentionEmail } from "../email/messages";
import type { RenderedEmail } from "../email/render";

interface Messages {
  /** Null when this kind isn't emailed, or the person turned that email off. */
  email: RenderedEmail | null;
  /** The same news as a Google Chat message that @mentions the recipient. Null when it is for them alone. */
  chat: string | null;
}

/** For a burst of Huddle messages told as one: how many others the Chat post and the email each stand for. */
export interface Burst {
  chat: number;
  email: number;
}

const dates = (l: LeaveDoc) => (l.startDate === l.endDate ? l.startDate : `${l.startDate} to ${l.endDate}`);

/** The email and Chat message for a notification, or null when this kind isn't sent or the person opted out. */
async function buildMessages(n: NotificationDoc, recipient: UserDoc, actorName: string, more: Burst): Promise<Messages | null> {
  const name = recipient.displayName;
  const at = `<users/${recipient.email}>`;
  const who = `*${chatClean(actorName, 60)}*`;

  if (n.type === "huddle") {
    // Huddle can be private, so the alert never says what was written, and a private conversation is never named.
    const url = appUrl("/huddle");
    const channel = n.boardName === "public" && n.taskTitle ? chatClean(n.taskTitle, 40) : null;
    // No email about something they have already looked at.
    const readAt = (await db.doc(`huddleReads/${n.recipientId}`).get()).data()?.[n.taskId] as Timestamp | undefined;
    const seen = !!readAt && readAt.toMillis() >= ((n.createdAt as Timestamp | null)?.toMillis() ?? Infinity);
    const wanted = !seen && recipient.notificationPrefs?.emailOnMention !== false;
    const email = wanted ? huddleEmail({ name, actorName, direct: !n.alsoMentioned, channel, count: more.email + 1, url }) : null;
    const sent = more.chat > 0 ? `sent you ${more.chat + 1} direct messages` : "sent you a direct message";
    if (!n.alsoMentioned) return { email, chat: `${at} ${who} ${sent} in OneDesk Huddle.\n${url}` };
    return { email, chat: `${at} ${who} mentioned you in ${channel ? `*#${channel}*` : "a private channel"} in OneDesk Huddle.${more.chat > 0 ? ` (${more.chat + 1} times)` : ""}\n${url}` };
  }

  if (n.type === "assigned") {
    const url = appUrl(n.ticketId ? `/tickets/${n.ticketId}` : `/boards/${n.boardId}/tasks/${n.taskId}`);
    const prefs = recipient.notificationPrefs;
    const wanted = prefs?.emailOnAssignment !== false || (n.alsoMentioned && prefs?.emailOnMention !== false);
    const item = n.source === "checklist";
    const board = n.ticketId ? "" : n.boardName;
    const email = wanted ? assignmentEmail({ name, actorName, taskTitle: n.taskTitle, boardName: board, snippet: n.snippet, alsoMentioned: n.alsoMentioned, checklist: item, url }) : null;
    const what = item ? "assigned you a checklist item on" : n.alsoMentioned ? "assigned you and mentioned you in" : "assigned you to";
    const quote = n.snippet ? `\n> ${chatClean(n.snippet)}` : "";
    return { email, chat: `${at} ${who} ${what} *${chatClean(n.taskTitle, 120)}*${board ? ` (${chatClean(board, 60)})` : ""}${quote}\n${url}` };
  }

  if (n.type === "mentioned") {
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
    const what = n.commentId ? "mentioned you in a comment on" : "mentioned you in";
    const where = !n.ticketId && n.boardName ? ` (${chatClean(n.boardName, 60)})` : "";
    const quote = n.snippet ? `\n> ${chatClean(n.snippet)}` : "";
    return { email, chat: `${at} ${who} ${what} *${chatClean(n.taskTitle, 120)}*${where}${quote}\n${url}` };
  }

  if (n.type === "punch_out" && n.punchId) {
    const out = (await db.doc(`punches/${n.punchId}`).get()).data() as PunchDoc | undefined;
    if (!out?.auto || out.userId !== n.recipientId) return null;
    return { email: autoCheckoutEmail({ name, out: out.at.toDate(), url: appUrl("/updates") }), chat: null };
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

/** Takes the Google Chat post for this run. False when someone else already has it. */
export function claimChat(ref: DocumentReference): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const status = (await tx.get(ref)).get("chatStatus") as NotificationDoc["chatStatus"];
    if (status && status !== "retry") return false;
    tx.update(ref, { chatStatus: "sending" });
    return true;
  });
}

export type DeliveryResult = "sent" | "skipped" | "failed";

/** Which ways to deliver: the email, the Google Chat post, or both. */
export interface Channels {
  email: boolean;
  chat: boolean;
}

/**
 * Sends one "pending" notification and records the result: @mentions, assignments, Huddle messages, leave requests (to each
 * approver) and the approver's reply (to the applicant). It goes by email and, when a Google Chat
 * space is connected, as an @mention there. Each way is recorded on its own, so a retry never sends
 * the same thing twice. An address the mail server refuses for good is marked "failed"; any other
 * error is thrown and the notification stays "pending".
 */
export async function deliverNotification(
  ref: DocumentReference,
  via: Channels = { email: true, chat: false },
  more: Burst = { chat: 0, email: 0 }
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
  // The Cloudflare Worker may be sending the same one, so claim it: only one of us can change it from here.
  if (msgs?.chat && via.chat && (!n.chatStatus || n.chatStatus === "retry") && (await claimChat(ref))) {
    try {
      await postToChat(msgs.chat);
      await ref.update({ chatStatus: "sent" });
    } catch (err) {
      if (!(err instanceof ChatError) || err.temporary) {
        await ref.update({ chatStatus: "retry" });
        throw err;
      }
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
