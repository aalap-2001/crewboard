import {
  collection,
  collectionGroup,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import { formatDue } from "./dates";
import { idConverter } from "./firestore";
import { ITEM_TYPE_LABELS, PRIORITY_LABELS, type ActivityChange, type ActivityDoc, type ItemType, type Priority, type TaskDoc } from "./types";

type OnError = (err: FirestoreError) => void;

/** Every task on every board, live (admins only; the rules allow it). */
export function watchAllTasks(onNext: (t: TaskDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    collection(db, "tasks").withConverter(idConverter<TaskDoc>()),
    (s) => onNext(s.docs.map((d) => d.data())),
    onError
  );
}

/**
 * On the dashboard an "update" is a comment or a status change (moving the task to another list),
 * not every edit. Returns the entry trimmed to just that part, or null if it isn't an update.
 */
export function asUpdate<T extends ActivityDoc>(a: T): T | null {
  if (a.type === "commented") return a;
  // Creating an epic, feature, task, story or bug (and what it sits under) is an update too.
  if (a.type === "created") {
    const made = a.changes.filter((c) => c.field === "itemType" || c.field === "parent");
    return made.length ? { ...a, changes: made } : null;
  }
  if (a.type !== "updated") return null;
  const status = a.changes.filter((c) => c.field === "column" || c.field === "itemType" || c.field === "parent");
  return status.length ? { ...a, changes: status } : null;
}

/** The most recent comment or status change on a task, or null if there's none yet. */
export async function latestUpdate(taskId: string): Promise<ActivityDoc | null> {
  // Nearly always among the newest few, so look there first: every entry read counts towards the database's daily limit.
  for (const max of [4, 40]) {
    const s = await getDocs(
      query(collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>()), orderBy("createdAt", "desc"), limit(max))
    );
    for (const d of s.docs) {
      const u = asUpdate(d.data());
      if (u) return u;
    }
    if (s.size < max) return null;
  }
  return null;
}

/** The last few activity entries on a task, newest first. */
export async function recentActivity(taskId: string, max = 5): Promise<ActivityDoc[]> {
  const s = await getDocs(
    query(collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>()), orderBy("createdAt", "desc"), limit(max))
  );
  return s.docs.map((d) => d.data());
}

/** An activity entry plus the task or ticket it belongs to (from its document path). */
export interface TaskActivity extends ActivityDoc {
  /** Id of the task, or of the ticket when parent is "tickets". */
  taskId: string;
  parent: "tasks" | "tickets";
}

/** On a ticket, an "update" is its creation, a status change or a comment. */
export function asTicketUpdate<T extends ActivityDoc>(a: T): T | null {
  if (a.type === "created" || a.type === "commented") return a;
  if (a.type !== "updated") return null;
  const status = a.changes.filter((c) => c.field === "status");
  return status.length ? { ...a, changes: status } : null;
}

/** A ticket's latest creation or status change, or null. */
export async function latestTicketEvent(ticketId: string): Promise<ActivityDoc | null> {
  const s = await getDocs(
    query(collection(db, "tickets", ticketId, "activity").withConverter(idConverter<ActivityDoc>()), orderBy("createdAt", "desc"), limit(30))
  );
  for (const d of s.docs) {
    const a = d.data();
    if (a.type === "created") return a;
    const u = a.type === "updated" ? asTicketUpdate(a) : null;
    if (u) return u;
  }
  return null;
}

/** Everyone's activity in [from, to), newest first, live (admins only). */
export function watchActivityBetween(from: Date, to: Date | null, onNext: (a: TaskActivity[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(
      collectionGroup(db, "activity"),
      where("createdAt", ">=", Timestamp.fromDate(from)),
      ...(to ? [where("createdAt", "<", Timestamp.fromDate(to))] : []),
      orderBy("createdAt", "desc"),
      limit(3000)
    ),
    (s) =>
      onNext(
        s.docs.map((d) => ({
          ...(d.data({ serverTimestamps: "estimate" }) as Omit<ActivityDoc, "id">),
          id: d.id,
          taskId: d.ref.parent.parent?.id ?? "",
          parent: d.ref.parent.parent?.parent.id === "tickets" ? "tickets" : "tasks",
        }))
      ),
    onError
  );
}

/** Local midnight at the start of a YYYY-MM-DD day. */
export function startOfDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// ---------- plain-text descriptions ----------
export interface Names {
  column: (id?: string | null) => string;
  label: (id: string) => string;
  user: (uid: string) => string;
}


function describeChange(c: ActivityChange, n: Names): string {
  const list = (xs: string[] = []) => xs.join(", ");
  const both = (a: string, b: string) => [a, b].filter(Boolean).join(" and ");
  switch (c.field) {
    case "title":
      return `Renamed the task to “${c.to}”`;
    case "column":
      return `Moved it from ${n.column(c.from)} to ${n.column(c.to)}`;
    case "priority":
      return `Set priority to ${PRIORITY_LABELS[c.to as Priority] ?? c.to}`;
    case "dueDate":
      return c.to ? `Set the due date to ${formatDue(c.to)}` : "Removed the due date";
    case "description":
      return c.action === "added" ? "Added a description" : c.action === "removed" ? "Removed the description" : "Edited the description";
    case "owner":
      return `Changed the owner to ${n.user(c.to ?? "")}`;
    case "assignees":
      return both(
        c.added?.length ? `Assigned ${list(c.added.map(n.user))}` : "",
        c.removed?.length ? `unassigned ${list(c.removed.map(n.user))}` : ""
      );
    case "labels":
      return both(
        c.added?.length ? `Added label ${list(c.added.map(n.label))}` : "",
        c.removed?.length ? `removed label ${list(c.removed.map(n.label))}` : ""
      );
    case "checklist":
      if (c.action === "renamed") return `Renamed checklist item “${c.from}” to “${c.text}”`;
      if (c.action === "assigned") return `Assigned checklist item “${c.text}” to ${n.user(c.to ?? "")}`;
      if (c.action === "unassigned") return `Unassigned checklist item “${c.text}”`;
      if (c.action === "added") return `Added “${c.text}” to the checklist`;
      if (c.action === "removed") return `Removed checklist item “${c.text}”`;
      return `${c.action === "checked" ? "Checked off" : "Unchecked"} “${c.text}”`;
    case "files":
      return both(
        c.added?.length ? `Uploaded ${list(c.added)}` : "",
        c.removed?.length ? `removed file ${list(c.removed)}` : ""
      );
    case "attachments":
      return both(
        c.added?.length ? `Added link ${list(c.added)}` : "",
        c.removed?.length ? `removed link ${list(c.removed)}` : ""
      );
    case "ticket":
      return `Converted it to ticket ${c.to}`;
    case "itemType":
      return c.from ? `Changed the type from ${ITEM_TYPE_LABELS[c.from as ItemType] ?? c.from} to ${ITEM_TYPE_LABELS[c.to as ItemType] ?? c.to}` : "";
    case "parent":
      return c.to ? `Put it under ${c.text || "another item"}` : "Took it out from under its parent";
    case "product":
      return c.to ? "Put it in a product" : "Took it out of its product";
    default:
      return "Updated the task";
  }
}

/** One or more readable lines for an activity entry. */
export function describeActivity(a: ActivityDoc, n: Names): string[] {
  const comment = a.changes.find((c) => c.field === "comment")?.text;
  const quote = comment ? `: “${comment}”` : "";
  switch (a.type) {
    case "created": {
      const t = a.changes.find((c) => c.field === "itemType")?.to as ItemType | undefined;
      const under = a.changes.find((c) => c.field === "parent");
      const made = `Created the ${t && ITEM_TYPE_LABELS[t] ? ITEM_TYPE_LABELS[t].toLowerCase() : "task"}`;
      return [under?.to ? `${made} under ${under.text || "another item"}` : made];
    }
    case "deleted":
      return ["Deleted the task"];
    case "restored":
      return ["Reopened the task"];
    case "commented":
      return [`Commented${quote}`];
    case "comment_edited":
      return [`Edited a comment${quote}`];
    case "comment_deleted":
      return [`Deleted a comment${quote}`];
    default:
      return a.changes.length ? a.changes.map((c) => describeChange(c, n)).filter(Boolean) : ["Updated the task"];
  }
}

