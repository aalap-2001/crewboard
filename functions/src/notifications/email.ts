import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import type { DocumentReference } from "firebase-admin/firestore";
import { appUrl, SMTP_SECRETS } from "../config";
import { db } from "../lib/firebase";
import type { LeaveDetails, LeaveDoc, NotificationDoc, UserDoc } from "../lib/types";
import { sendEmail } from "../email/mailer";
import { leaveDecisionEmail, leaveRequestEmail, mentionEmail } from "../email/messages";
import type { RenderedEmail } from "../email/render";

/** The email for a notification, or null when this kind isn't emailed or the person opted out. */
async function buildEmail(n: NotificationDoc, recipient: UserDoc, actorName: string): Promise<RenderedEmail | null> {
  const name = recipient.displayName;

  if (n.type === "mentioned" || (n.type === "assigned" && n.alsoMentioned)) {
    if (!recipient.notificationPrefs?.emailOnMention) return null;
    return mentionEmail({
      name,
      actorName,
      taskTitle: n.taskTitle,
      boardName: n.boardName,
      isTicket: !!n.ticketId,
      snippet: n.snippet,
      inComment: !!n.commentId,
      url: appUrl(n.ticketId ? `/tickets/${n.ticketId}` : `/boards/${n.boardId}/tasks/${n.taskId}`),
    });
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
      return leaveRequestEmail({ name, applicantName: actorName, leave, reason: details?.reason ?? "", url });
    }
    if (leave.status === "pending") return null;
    // The saved comment belongs to the approve/decline reply, not to a later cancellation.
    const comment = leave.status === "cancelled" ? "" : (details?.decisionComment ?? "");
    return leaveDecisionEmail({ name, approverName: actorName, leave, decision: leave.status, comment, url });
  }

  return null;
}

/** Only codes, never the message: SMTP errors can quote the recipient's address, and Actions logs may be public. */
export function errorCodes(err: unknown) {
  const e = err as { code?: unknown; responseCode?: unknown; command?: unknown } | null;
  return { code: e?.code, responseCode: e?.responseCode, command: e?.command };
}

export type DeliveryResult = "sent" | "skipped" | "failed";

/**
 * Emails one "pending" notification and records the result: @mentions, leave requests (to each
 * approver) and the approver's reply (to the applicant). An address the mail server refuses for good
 * is marked "failed"; any other error is thrown and the notification stays "pending".
 */
export async function deliverNotification(ref: DocumentReference): Promise<DeliveryResult> {
  // Read it now: it may have been handled since the caller saw it.
  const n = (await ref.get()).data() as NotificationDoc | undefined;
  if (!n || n.emailStatus !== "pending") return "skipped";

  const [recipientSnap, actorSnap] = await db.getAll(db.doc(`users/${n.recipientId}`), db.doc(`users/${n.actorId}`));
  const recipient = recipientSnap.data() as UserDoc | undefined;
  const actorName = (actorSnap.data() as UserDoc | undefined)?.displayName ?? "A teammate";
  const email = recipient?.active ? await buildEmail(n, recipient, actorName) : null;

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
