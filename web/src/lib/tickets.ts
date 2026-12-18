import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
  type FirestoreError,
  type Transaction,
  type Unsubscribe,
  type WriteBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { idConverter } from "./firestore";
import { commentSnippet } from "./activity";
import { addFileDeletes, addFileWrites } from "./files";
import {
  PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_TYPE_LABELS,
  ticketKey,
  type ActivityChange,
  type ActivityDoc,
  type CommentDoc,
  type Priority,
  type TaskFileDoc,
  type TicketDoc,
  type TicketStatus,
  type TicketType,
} from "./types";

type OnError = (e: FirestoreError) => void;

const ticketsCol = collection(db, "tickets").withConverter(idConverter<TicketDoc>());
const counterRef = doc(db, "counters", "tickets");

export function watchTickets(onNext: (t: TicketDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(query(ticketsCol, orderBy("number", "desc")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

export function watchTicket(id: string, onNext: (t: TicketDoc | null) => void, onError: OnError): Unsubscribe {
  return onSnapshot(doc(ticketsCol, id), (s) => onNext(s.exists() ? s.data() : null), onError);
}

export function watchTicketComments(id: string, onNext: (c: CommentDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(collection(db, "tickets", id, "comments").withConverter(idConverter<CommentDoc>()), orderBy("createdAt")),
    (s) => onNext(s.docs.map((d) => d.data())),
    onError
  );
}

export function watchTicketActivity(id: string, onNext: (a: ActivityDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(collection(db, "tickets", id, "activity").withConverter(idConverter<ActivityDoc>()), orderBy("createdAt", "desc")),
    (s) => onNext(s.docs.map((d) => d.data())),
    onError
  );
}

/** Tags are short, lower-case words: "#Login Page" → "login-page". */
export function cleanTag(raw: string): string {
  return raw.trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9_-]/g, "").slice(0, 30);
}

// ---------- activity + notifications (inside the same write) ----------
type Writer = Pick<WriteBatch, "set"> | Pick<Transaction, "set">;

function logTicketActivity(w: Writer, uid: string, ticketId: string, type: ActivityDoc["type"], changes: ActivityChange[], commentId?: string) {
  (w as WriteBatch).set(doc(collection(db, "tickets", ticketId, "activity")), {
    type,
    actorId: uid,
    changes,
    ...(commentId ? { commentId } : {}),
    createdAt: serverTimestamp(),
  });
}

function notify(
  w: Writer,
  uid: string,
  ticket: { id: string; number: number; title: string },
  recipientId: string,
  type: "assigned" | "mentioned" | "fixed",
  opts: { source?: "ticket" | "comment"; snippet?: string; commentId?: string | null } = {}
) {
  if (!recipientId || recipientId === uid) return;
  (w as WriteBatch).set(doc(collection(db, "notifications")), {
    recipientId,
    type,
    alsoMentioned: false,
    actorId: uid,
    taskId: "",
    boardId: "",
    ticketId: ticket.id,
    taskTitle: `${ticketKey(ticket.number)} ${ticket.title}`.slice(0, 200),
    boardName: "Tickets",
    source: opts.source ?? "ticket",
    commentId: opts.commentId ?? null,
    snippet: (opts.snippet ?? "").slice(0, 300),
    read: false,
    readAt: null,
    emailStatus: "skipped",
    createdAt: serverTimestamp(),
  });
}

// ---------- create ----------
export interface NewTicket {
  title: string;
  description: string;
  type: TicketType;
  priority: Priority;
  boardId: string | null;
  assigneeId: string | null;
  tags: string[];
  mentioned: string[];
}

/** Creates a ticket with the next CB-number (a transaction keeps numbers unique). Returns its id. */
export async function createTicket(uid: string, t: NewTicket): Promise<string> {
  const ref = doc(collection(db, "tickets"));
  await runTransaction(db, async (tx) => {
    const c = await tx.get(counterRef);
    const number = c.exists() ? (c.data().next as number) : 1;
    tx.set(counterRef, { next: number + 1 });
    tx.set(ref, {
      number,
      title: t.title.trim().slice(0, 200),
      description: t.description.slice(0, 20000),
      type: t.type,
      priority: t.priority,
      status: "open",
      tags: [...new Set(t.tags.map(cleanTag).filter(Boolean))].slice(0, 10),
      boardId: t.boardId,
      reporterId: uid,
      assigneeId: t.assigneeId,
      fixedById: null,
      fixedAt: null,
      fileCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    logTicketActivity(tx, uid, ref.id, "created", []);
    const info = { id: ref.id, number, title: t.title };
    if (t.assigneeId) notify(tx, uid, info, t.assigneeId, "assigned");
    t.mentioned.filter((m) => m !== t.assigneeId).slice(0, 10).forEach((m) => notify(tx, uid, info, m, "mentioned", { snippet: commentSnippet(t.description) }));
  });
  return ref.id;
}

// ---------- update ----------
export type TicketPatch = Partial<
  Pick<TicketDoc, "title" | "description" | "type" | "priority" | "status" | "tags" | "boardId" | "assigneeId" | "fixedById">
> & { mentioned?: string[] };

function diffTicket(b: TicketDoc, a: TicketDoc): ActivityChange[] {
  const out: ActivityChange[] = [];
  if (b.title !== a.title) out.push({ field: "title", from: b.title, to: a.title });
  if (b.status !== a.status) out.push({ field: "status", from: b.status, to: a.status });
  if (b.type !== a.type) out.push({ field: "type", from: b.type, to: a.type });
  if (b.priority !== a.priority) out.push({ field: "priority", from: b.priority, to: a.priority });
  if (b.assigneeId !== a.assigneeId) out.push({ field: "assignee", from: b.assigneeId, to: a.assigneeId });
  if (b.fixedById !== a.fixedById) out.push({ field: "fixedBy", from: b.fixedById, to: a.fixedById });
  if (b.boardId !== a.boardId) out.push({ field: "board", from: b.boardId, to: a.boardId });
  if ((b.description ?? "") !== (a.description ?? "")) {
    out.push({ field: "description", action: !b.description?.trim() ? "added" : !a.description?.trim() ? "removed" : undefined });
  }
  const added = a.tags.filter((x) => !b.tags.includes(x));
  const removed = b.tags.filter((x) => !a.tags.includes(x));
  if (added.length || removed.length) out.push({ field: "tags", added, removed });
  return out.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as ActivityChange);
}

/**
 * Saves a change with its activity entry and notifications in one batch.
 * Marking a ticket Fixed records who fixed it (unless chosen); moving it back to work clears that.
 */
export async function updateTicket(uid: string, before: TicketDoc, patch: TicketPatch) {
  const { mentioned = [], ...fields } = patch;
  const next: Record<string, unknown> = { ...fields };
  if (fields.tags) next.tags = [...new Set(fields.tags.map(cleanTag).filter(Boolean))].slice(0, 10);
  if (fields.status && fields.status !== before.status) {
    if (fields.status === "fixed") {
      // Whoever marks it Fixed is recorded (they can pick someone else instead).
      if (fields.fixedById === undefined) next.fixedById = uid;
      next.fixedAt = serverTimestamp();
    } else if (fields.status !== "closed") {
      // Back to work, or "Won't fix": nobody fixed it (yet).
      next.fixedById = null;
      next.fixedAt = null;
    }
  }
  const after = { ...before, ...next } as TicketDoc;
  const changes = diffTicket(before, after);
  if (!changes.length) return;

  const batch = writeBatch(db);
  batch.update(doc(db, "tickets", before.id), { ...next, updatedBy: uid, updatedAt: serverTimestamp() });
  logTicketActivity(batch, uid, before.id, "updated", changes);
  const info = { id: before.id, number: before.number, title: after.title };
  if (after.assigneeId && after.assigneeId !== before.assigneeId) notify(batch, uid, info, after.assigneeId, "assigned");
  if (after.status === "fixed" && before.status !== "fixed") notify(batch, uid, info, before.reporterId, "fixed");
  mentioned
    .filter((m) => m !== after.assigneeId)
    .slice(0, 10)
    .forEach((m) => notify(batch, uid, info, m, "mentioned", { snippet: commentSnippet(after.description) }));
  await batch.commit();
}

// ---------- comments ----------
export async function addTicketComment(uid: string, ticket: TicketDoc, body: string, mentioned: string[]) {
  const ref = doc(collection(db, "tickets", ticket.id, "comments"));
  const batch = writeBatch(db);
  batch.set(ref, { authorId: uid, body, mentionedUserIds: mentioned.slice(0, 100), edited: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  logTicketActivity(batch, uid, ticket.id, "commented", [{ field: "comment", text: commentSnippet(body) }], ref.id);
  const info = { id: ticket.id, number: ticket.number, title: ticket.title };
  mentioned.slice(0, 10).forEach((m) => notify(batch, uid, info, m, "mentioned", { source: "comment", snippet: commentSnippet(body), commentId: ref.id }));
  await batch.commit();
}

export async function editTicketComment(uid: string, ticket: TicketDoc, comment: CommentDoc, body: string, mentioned: string[]) {
  const batch = writeBatch(db);
  batch.update(doc(db, "tickets", ticket.id, "comments", comment.id), { body, mentionedUserIds: mentioned.slice(0, 100), edited: true, updatedAt: serverTimestamp() });
  logTicketActivity(batch, uid, ticket.id, "comment_edited", [{ field: "comment", text: commentSnippet(body) }], comment.id);
  const info = { id: ticket.id, number: ticket.number, title: ticket.title };
  mentioned
    .filter((m) => !comment.mentionedUserIds.includes(m))
    .slice(0, 10)
    .forEach((m) => notify(batch, uid, info, m, "mentioned", { source: "comment", snippet: commentSnippet(body), commentId: comment.id }));
  await batch.commit();
}

export async function deleteTicketComment(uid: string, ticket: TicketDoc, comment: CommentDoc) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "tickets", ticket.id, "comments", comment.id));
  logTicketActivity(batch, uid, ticket.id, "comment_deleted", [{ field: "comment", text: commentSnippet(comment.body) }], comment.id);
  await batch.commit();
}

// ---------- files ----------
export async function uploadTicketFile(uid: string, ticket: TicketDoc, file: File) {
  const batch = writeBatch(db);
  const name = await addFileWrites(batch, uid, "tickets", ticket.id, file);
  batch.update(doc(db, "tickets", ticket.id), { fileCount: (ticket.fileCount ?? 0) + 1, updatedBy: uid, updatedAt: serverTimestamp() });
  logTicketActivity(batch, uid, ticket.id, "updated", [{ field: "files", added: [name], removed: [] }]);
  await batch.commit();
}

export async function removeTicketFile(uid: string, ticket: TicketDoc, file: TaskFileDoc) {
  const batch = writeBatch(db);
  addFileDeletes(batch, "tickets", ticket.id, file);
  batch.update(doc(db, "tickets", ticket.id), { fileCount: Math.max(0, (ticket.fileCount ?? 1) - 1), updatedBy: uid, updatedAt: serverTimestamp() });
  logTicketActivity(batch, uid, ticket.id, "updated", [{ field: "files", added: [], removed: [file.name] }]);
  await batch.commit();
}

// ---------- readable activity ----------
export function describeTicketChange(c: ActivityChange, user: (uid: string) => string, board: (id: string) => string): string {
  const list = (xs: string[] = []) => xs.join(", ");
  switch (c.field) {
    case "title":
      return `renamed it to “${c.to}”`;
    case "status":
      return `changed status from ${TICKET_STATUS_LABELS[c.from as TicketStatus] ?? c.from} to ${TICKET_STATUS_LABELS[c.to as TicketStatus] ?? c.to}`;
    case "type":
      return `changed type to ${TICKET_TYPE_LABELS[c.to as TicketType] ?? c.to}`;
    case "priority":
      return `set priority to ${PRIORITY_LABELS[c.to as Priority] ?? c.to}`;
    case "assignee":
      return c.to ? `assigned it to ${user(c.to)}` : "unassigned it";
    case "fixedBy":
      return c.to ? `recorded ${user(c.to)} as the fixer` : "cleared “Fixed by”";
    case "board":
      return c.to ? `linked it to ${board(c.to)}` : "removed the board link";
    case "description":
      return c.action === "added" ? "added a description" : c.action === "removed" ? "removed the description" : "edited the description";
    case "tags":
      return [c.added?.length ? `added ${list(c.added.map((t) => "#" + t))}` : "", c.removed?.length ? `removed ${list(c.removed.map((t) => "#" + t))}` : ""]
        .filter(Boolean)
        .join(" and ");
    case "files":
      return [c.added?.length ? `uploaded ${list(c.added)}` : "", c.removed?.length ? `removed file ${list(c.removed)}` : ""].filter(Boolean).join(" and ");
    default:
      return "updated it";
  }
}
