// Keep in sync with functions/src/lib/types.ts
import type { Timestamp } from "firebase/firestore";

export const ROLES = ["admin", "member"] as const;
export type Role = (typeof ROLES)[number];

/** Older accounts may still say "manager"; that role no longer exists and counts as member. */
export const normalizeRole = (r: string | null | undefined): Role => (r === "admin" ? "admin" : "member");

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  member: "Member",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Manages people, boards and lists, and sees the dashboard",
  member: "Works on tasks in the boards they're added to",
};

export interface NotificationPrefs {
  emailOnAssignment: boolean;
  emailOnMention: boolean;
  dailyDigest: boolean;
}

/** /users/{uid} */
export interface UserDoc {
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  active: boolean;
  avatarUrl: string | null;
  notificationPrefs: NotificationPrefs;
  invitedBy: string | null;
  lastInviteSentAt: Timestamp | null;
  claimsUpdatedAt: Timestamp | null;
  /** Set by an admin on the People page; they fill the attendance sheet. */
  employeeId?: string;
  department?: string;
  managerName?: string;
  /** Job title, set by an admin (or from the invite). People can't edit their own. */
  designation?: string;
  /** What an admin lets this person create. Tasks and bugs are open to everyone. */
  canCreate?: { epic?: boolean; feature?: boolean; story?: boolean };
  /** An admin lets this person post announcements (admins always can). */
  canAnnounce?: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

// ---------- Phase 2: boards & tasks (keep in sync with functions/src/lib/types.ts) ----------
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

export const LABEL_COLORS = ["slate", "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "pink"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export interface BoardLabel { id: string; name: string; color: LabelColor }

/** Docs read through idConverter carry their Firestore id. */
interface WithId { id: string }

export interface BoardDoc extends WithId {
  name: string;
  description: string;
  memberIds: string[];
  labels: BoardLabel[];
  /** Card colour on the Boards page, to tell boards apart. Brand colour when unset. */
  color?: LabelColor;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ColumnDoc extends WithId {
  name: string;
  position: number;
  isDone: boolean;
  /** Background colour of the column on the board; slate when unset. */
  color?: LabelColor;
  createdAt: Timestamp | null;
}

export interface ChecklistItem { id: string; text: string; done: boolean; /** Teammate this item is assigned to. */ assigneeId?: string | null }
export interface Attachment { id: string; url: string; title: string }

/** Work item types. Epics sit at the top; features go under epics, tasks under features, stories under tasks; bugs can go under anything. */
export const ITEM_TYPES = ["epic", "feature", "task", "story", "bug"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export const ITEM_TYPE_LABELS: Record<ItemType, string> = { epic: "Epic", feature: "Feature", task: "Task", story: "Story", bug: "Bug" };
export const ITEM_TYPE_PLURALS: Record<ItemType, string> = { epic: "Epics", feature: "Features", task: "Tasks", story: "Stories", bug: "Bugs" };

/** One use case of a story: a title and the steps and expected result. */
export interface UseCase {
  id: string;
  title: string;
  details: string;
}

export interface TaskDoc extends WithId {
  boardId: string;
  columnId: string;
  position: number;
  title: string;
  description: string;
  priority: Priority;
  labelIds: string[];
  dueDate: string | null;
  /** When work starts (optional). The Gantt bar runs from here to the due date. */
  startDate?: string | null;
  /** Tasks on the same board that must be finished before this one. */
  dependsOn?: string[];
  /** Epics, features, stories and bugs: the board (team) this ticket is for. They never show on that board's lists. */
  forBoardId?: string | null;
  assigneeIds: string[];
  mentionedUserIds: string[];
  memberIds: string[];
  checklist: ChecklistItem[];
  attachments: Attachment[];
  done: boolean;
  /** Epic, feature, task, story or bug. Older tasks have none and count as "task". */
  itemType?: ItemType;
  /** The item this one sits under (same board), or null. */
  parentId?: string | null;
  /** The product this sits straight inside: epics, and bugs with no parent. The rest get their product through their parent. */
  productId?: string | null;
  /** Soft delete: only admins can delete, and a deleted task stays (struck through) so it can be reopened. */
  deleted?: boolean;
  deletedBy?: string | null;
  deletedAt?: Timestamp | null;
  /** Number of uploaded files (tasks/{id}/files). */
  fileCount?: number;
  /** Stories: the use cases it covers. Copying one from another story makes an independent copy. */
  useCases?: UseCase[];
  /** The ID: EP-3, FT-7, TK-12, ST-4, BG-9. Older items get theirs from the admin button. */
  key?: string;
  number?: number;
  /** Who owns it. Starts as the person who created it and can be changed. Older items have none: they show their creator. */
  ownerId?: string;
  /** Set when the task was converted to a ticket (the task stays; both link to each other). */
  ticketId?: string | null;
  ticketNumber?: number | null;
  commentCount: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** A product: the top level of the Tasks area. Admins create them; any type of item can go inside. */
export interface ProductDoc extends WithId {
  name: string;
  description: string;
  color: LabelColor;
  /** Archived products are hidden from the lists but keep everything inside them. */
  archived: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CommentDoc extends WithId {
  authorId: string;
  body: string;
  mentionedUserIds: string[];
  edited: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ActivityField =
  | "title" | "column" | "priority" | "dueDate" | "startDate" | "dependsOn" | "description"
  | "assignees" | "labels" | "checklist" | "attachments" | "comment" | "files"
  // ticket fields
  | "status" | "type" | "assignee" | "owner" | "fixedBy" | "board" | "tags"
  // task ↔ ticket link: "ticket" on a task (converted to CB-n), "task" on a ticket (created from a task)
  | "ticket" | "task"
  // work item type and parent
  | "itemType" | "parent" | "product"
  // a story's use cases
  | "useCases";

export interface ActivityChange {
  field: ActivityField;
  from?: string | null;
  to?: string | null;
  added?: string[];
  removed?: string[];
  action?: "added" | "removed" | "checked" | "unchecked" | "renamed" | "assigned" | "unassigned" | "edited";
  text?: string;
}

export interface ActivityDoc extends WithId {
  type: "created" | "updated" | "commented" | "comment_edited" | "comment_deleted" | "deleted" | "restored";
  actorId: string;
  changes: ActivityChange[];
  commentId?: string;
  createdAt: Timestamp | null;
}

export const DEFAULT_COLUMNS: { name: string; isDone: boolean }[] = [
  { name: "To Do", isDone: false },
  { name: "In Progress", isDone: false },
  { name: "Testing", isDone: false },
  { name: "Done", isDone: true },
];

// ---------- Phase 3: notifications ----------
export type NotificationType = "assigned" | "mentioned" | "fixed" | "leave_request" | "leave_decision" | "leave_cancel" | "punch_in" | "punch_out" | "huddle";

export interface NotificationDoc extends WithId {
  recipientId: string;
  type: NotificationType;
  alsoMentioned: boolean;
  actorId: string;
  taskId: string;
  boardId: string;
  taskTitle: string;
  boardName: string;
  source: "task" | "description" | "comment" | "checklist" | "ticket" | "leave" | "punch" | "huddle";
  /** Set when the notification is about a ticket (then boardId/taskId are empty). */
  ticketId?: string;
  /** Set when the notification is about a leave request (then boardId/taskId are empty). */
  leaveId?: string;
  /** Set when the notification is about someone signing in or out (then boardId/taskId are empty). */
  punchId?: string;
  commentId: string | null;
  snippet: string;
  read: boolean;
  readAt: Timestamp | null;
  emailStatus: "pending" | "sent" | "skipped" | "failed";
  createdAt: Timestamp | null;
}

// ---------- Task files ----------
/** An uploaded file. Bytes live in tasks/{taskId}/files/{id}/chunks (free-plan friendly, max 5 MB). */
export interface TaskFileDoc extends WithId {
  name: string;
  size: number;
  contentType: string;
  chunkCount: number;
  uploadedBy: string;
  createdAt: Timestamp | null;
}

// ---------- Invites ----------
/** An admin's invite for someone without an account. Doc id: the email, lower-case. */
export interface InviteDoc extends WithId {
  email: string;
  displayName: string;
  designation?: string;
  role: Role;
  invitedBy: string;
  createdAt: Timestamp | null;
  lastSentAt: Timestamp | null;
}

// ---------- Tickets (bugs, improvements, small jobs) ----------
export const TICKET_TYPES = ["bug", "improvement", "task"] as const;
export type TicketType = (typeof TICKET_TYPES)[number];
export const TICKET_TYPE_LABELS: Record<TicketType, string> = { bug: "Bug", improvement: "Improvement", task: "Task" };

export const TICKET_STATUSES = ["open", "in_progress", "in_review", "fixed", "closed", "wont_fix"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  in_review: "In review",
  fixed: "Fixed",
  closed: "Closed",
  wont_fix: "Won't fix",
};
/** Statuses where the ticket still needs work. */
export const OPEN_TICKET_STATUSES: TicketStatus[] = ["open", "in_progress", "in_review"];

export interface TicketDoc extends WithId {
  /** Sequential number, shown as CB-<number>. */
  number: number;
  title: string;
  description: string;
  type: TicketType;
  priority: Priority;
  status: TicketStatus;
  /** Lower-case #tags, shared across all tickets. */
  tags: string[];
  boardId: string | null;
  reporterId: string;
  /** Who owns the ticket. Starts as the person who raised it and can be changed. Older tickets show their reporter. */
  ownerId?: string;
  assigneeId: string | null;
  fixedById: string | null;
  fixedAt: Timestamp | null;
  fileCount?: number;
  /** The task this ticket was converted from, if any. */
  taskId?: string | null;
  taskBoardId?: string | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  updatedBy: string;
}

export const ticketKey = (n: number) => `CB-${n}`;


// ---------- Leave, birthdays and holidays ----------
export const LEAVE_TYPES = ["casual", "sick", "unpaid", "other", "wfh", "optional", "regularize"] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];
export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  casual: "Casual",
  sick: "Sick",
  unpaid: "LOP",
  other: "Other",
  wfh: "Work from home",
  optional: "Optional holiday",
  regularize: "Regularize attendance",
};
export const LEAVE_STATUSES = ["pending", "approved", "declined", "cancelled"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];
export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  pending: "Waiting for approval",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
};
/** Paid leave days each person gets per calendar year (unpaid leave is not counted). */
export const LEAVE_YEARLY_DAYS = 12;

/** Public part of a leave request. The reason and the approver's comment live in the private details doc. */
export interface LeaveDoc extends WithId {
  applicantId: string;
  /** The first person chosen to approve (kept so older requests still work). */
  approverId: string;
  /** Everyone chosen to approve; any one of them can decide. Older requests only have approverId. */
  approverIds?: string[];
  /** Who approved or declined it (older requests only have approverId). */
  decidedBy?: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  halfDay: boolean;
  /** Only when type is "regularize": the hours the person really worked that day, "09:30". checkOut is "" while today is still going. */
  checkIn?: string;
  checkOut?: string;
  place?: "office" | "home";
  status: LeaveStatus;
  cancelRequested: boolean;
  decidedAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Readable only by the applicant, the chosen approver and admins. */
export interface LeaveDetails {
  reason: string;
  decisionComment: string;
}

/** A short announcement that disappears by itself at expiresAt (24 hours after posting unless the author chose a time). */
export interface NoticeDoc extends WithId {
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: Timestamp | null;
  expiresAt: Timestamp;
  /** Set when it has a picture; the picture itself is in notices/{id}/image/main. */
  image?: { width: number; height: number };
}

/** A holiday closes the office; a festival is only celebrated (a banner on sign-in), so it is not counted as a day off. */
export type AnnouncementKind = "birthday" | "holiday" | "festival" | "optional";

export interface AnnouncementDoc extends WithId {
  kind: AnnouncementKind;
  name: string;
  /** Holidays and festivals: YYYY-MM-DD. Birthdays: empty (month and day are used, the year is ignored). */
  date: string;
  month: number;
  day: number;
  note: string;
  updatedBy: string;
  updatedAt: Timestamp | null;
}
