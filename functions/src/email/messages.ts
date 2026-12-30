import { renderEmail, type RenderedEmail } from "./render";
import type { LeaveDoc, LeaveType, Role } from "../lib/types";

const roleWithArticle: Record<Role, string> = {
  admin: "an admin",
  manager: "a manager",
  member: "a member",
};

export function welcomeEmail(p: { name: string; inviterName: string; role: Role; setupUrl: string }): RenderedEmail {
  return renderEmail({
    subject: "Welcome to OneDesk — set up your account",
    preheader: `${p.inviterName} invited you to OneDesk. Choose a password to get started.`,
    heading: "Welcome to OneDesk",
    paragraphs: [
      `Hi ${p.name},`,
      `${p.inviterName} added you to your team's OneDesk as ${roleWithArticle[p.role]}. OneDesk is where your crew plans work, picks up tasks and keeps everything moving.`,
      "Choose a password to finish setting up your account.",
    ],
    cta: { label: "Set up my account", url: p.setupUrl },
    footnote:
      "This link works for 1 hour. If it expires, ask your admin to resend the invite. If you weren't expecting this, you can ignore this email.",
  });
}

export function passwordResetEmail(p: { name: string; resetUrl: string }): RenderedEmail {
  return renderEmail({
    subject: "Reset your OneDesk password",
    preheader: "Use this link to choose a new OneDesk password.",
    heading: "Reset your password",
    paragraphs: [`Hi ${p.name},`, "We got a request to reset your OneDesk password. Choose a new one below."],
    cta: { label: "Choose a new password", url: p.resetUrl },
    footnote: "This link works for 1 hour. If you didn't ask for a reset, ignore this email — your password stays the same.",
  });
}

const PREFS_FOOTNOTE = "You can change which emails you get under Profile and notifications in OneDesk.";

export function assignmentEmail(p: {
  name: string;
  actorName: string;
  taskTitle: string;
  boardName: string;
  snippet: string;
  alsoMentioned: boolean;
  taskUrl: string;
}): RenderedEmail {
  return renderEmail({
    subject: `${p.actorName} assigned you: ${p.taskTitle}`,
    preheader: `On ${p.boardName}${p.alsoMentioned ? " — and mentioned you" : ""}.`,
    heading: "You've been assigned a task",
    paragraphs: [
      `Hi ${p.name},`,
      `${p.actorName} assigned you to “${p.taskTitle}” on the ${p.boardName} board${p.alsoMentioned ? " and mentioned you" : ""}.`,
    ],
    quote: p.snippet || undefined,
    cta: { label: "View task", url: p.taskUrl },
    footnote: PREFS_FOOTNOTE,
  });
}

export function mentionEmail(p: {
  name: string;
  actorName: string;
  /** Task title, or "CB-12 Title" for a ticket. */
  taskTitle: string;
  boardName: string;
  isTicket: boolean;
  snippet: string;
  inComment: boolean;
  url: string;
}): RenderedEmail {
  const where = p.isTicket ? "" : p.boardName ? ` on the ${p.boardName} board` : "";
  return renderEmail({
    subject: `${p.actorName} mentioned you in ${p.taskTitle}`,
    preheader: p.snippet || `${p.actorName} mentioned you in OneDesk.`,
    heading: `${p.actorName} mentioned you`,
    paragraphs: [
      `Hi ${p.name},`,
      `${p.actorName} mentioned you ${p.inComment ? "in a comment on" : "in the description of"} “${p.taskTitle}”${where}.`,
    ],
    quote: p.snippet || undefined,
    cta: { label: p.isTicket ? "View ticket" : "View task", url: p.url },
  });
}

// ---------- leave ----------
const LEAVE_NAMES: Record<LeaveType, string> = {
  casual: "Casual leave",
  sick: "Sick leave",
  unpaid: "Unpaid leave (loss of pay)",
  other: "Other leave",
  wfh: "Work from home",
  optional: "Optional holiday",
};

function fullDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "Casual leave (half day), Dec 24, 2026" or "Sick leave, Dec 24, 2026 to Dec 26, 2026". */
function leaveSummary(l: LeaveDoc): string {
  const dates = l.startDate === l.endDate ? fullDate(l.startDate) : `${fullDate(l.startDate)} to ${fullDate(l.endDate)}`;
  return `${LEAVE_NAMES[l.type]}${l.halfDay ? " (half day)" : ""}, ${dates}`;
}

/** To each approver when someone applies. */
export function leaveRequestEmail(p: { name: string; applicantName: string; leave: LeaveDoc; reason: string; url: string }): RenderedEmail {
  const summary = leaveSummary(p.leave);
  return renderEmail({
    subject: `${p.applicantName} asked for approval: ${summary}`,
    preheader: p.reason || summary,
    heading: "A request needs your approval",
    paragraphs: [`Hi ${p.name},`, `${p.applicantName} asked you to approve: ${summary}.`],
    quote: p.reason || undefined,
    cta: { label: "Review request", url: p.url },
  });
}

/** To the applicant when the approver replies (or later cancels approved leave). */
export function leaveDecisionEmail(p: {
  name: string;
  approverName: string;
  leave: LeaveDoc;
  decision: "approved" | "declined" | "cancelled";
  comment: string;
  url: string;
}): RenderedEmail {
  const summary = leaveSummary(p.leave);
  return renderEmail({
    subject: `Your request was ${p.decision}: ${summary}`,
    preheader: p.comment || `${p.approverName} ${p.decision} your request.`,
    heading: `Your request was ${p.decision}`,
    paragraphs: [`Hi ${p.name},`, `${p.approverName} ${p.decision} your request: ${summary}.`],
    quote: p.comment || undefined,
    cta: { label: "View request", url: p.url },
  });
}

export interface DigestItem { title: string; boardName: string; dueDate: string; url: string }

function prettyDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function digestEmail(p: { name: string; overdue: DigestItem[]; dueToday: DigestItem[]; myTasksUrl: string; dateLabel: string }): RenderedEmail {
  const total = p.overdue.length + p.dueToday.length;
  const parts = [
    p.dueToday.length ? `${p.dueToday.length} due today` : "",
    p.overdue.length ? `${p.overdue.length} overdue` : "",
  ].filter(Boolean);
  return renderEmail({
    subject: `Your OneDesk day: ${parts.join(", ")}`,
    preheader: `${total} ${total === 1 ? "task needs" : "tasks need"} your attention today.`,
    heading: `Your OneDesk day — ${p.dateLabel}`,
    paragraphs: [`Good morning ${p.name}, here's what's on your plate.`],
    sections: [
      ...(p.overdue.length
        ? [{ title: `Overdue (${p.overdue.length})`, tone: "danger" as const, items: p.overdue.map((t) => ({ title: t.title, meta: `${t.boardName} · was due ${prettyDate(t.dueDate)}`, url: t.url })) }]
        : []),
      ...(p.dueToday.length
        ? [{ title: `Due today (${p.dueToday.length})`, items: p.dueToday.map((t) => ({ title: t.title, meta: t.boardName, url: t.url })) }]
        : []),
    ],
    cta: { label: "Open My Tasks", url: p.myTasksUrl },
    footnote: "You're getting this because the daily digest is on. Turn it off under Profile and notifications.",
  });
}
