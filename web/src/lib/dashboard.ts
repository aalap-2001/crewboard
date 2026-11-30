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
import { PRIORITY_LABELS, type ActivityChange, type ActivityDoc, type Priority, type TaskDoc } from "./types";

type OnError = (err: FirestoreError) => void;

/** Every task on every board, live (admins only; the rules allow it). */
export function watchAllTasks(onNext: (t: TaskDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    collection(db, "tasks").withConverter(idConverter<TaskDoc>()),
    (s) => onNext(s.docs.map((d) => d.data())),
    onError
  );
}

/** The most recent activity entry on a task, or null if it has none. */
export async function latestActivity(taskId: string): Promise<ActivityDoc | null> {
  const s = await getDocs(
    query(collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>()), orderBy("createdAt", "desc"), limit(1))
  );
  return s.empty ? null : s.docs[0].data();
}

/** The last few activity entries on a task, newest first. */
export async function recentActivity(taskId: string, max = 5): Promise<ActivityDoc[]> {
  const s = await getDocs(
    query(collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>()), orderBy("createdAt", "desc"), limit(max))
  );
  return s.docs.map((d) => d.data());
}

/** Everyone's activity since a moment, live (admins only). Used for "updates today". */
export function watchActivitySince(since: Date, onNext: (a: ActivityDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(collectionGroup(db, "activity"), where("createdAt", ">=", Timestamp.fromDate(since)), orderBy("createdAt", "desc"), limit(2000)),
    (s) => onNext(s.docs.map((d) => ({ ...(d.data({ serverTimestamps: "estimate" }) as Omit<ActivityDoc, "id">), id: d.id }))),
    onError
  );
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
      if (c.action === "added") return `Added “${c.text}” to the checklist`;
      if (c.action === "removed") return `Removed checklist item “${c.text}”`;
      return `${c.action === "checked" ? "Checked off" : "Unchecked"} “${c.text}”`;
    case "attachments":
      return both(
        c.added?.length ? `Added link ${list(c.added)}` : "",
        c.removed?.length ? `removed link ${list(c.removed)}` : ""
      );
    default:
      return "Updated the task";
  }
}

/** One or more readable lines for an activity entry. */
export function describeActivity(a: ActivityDoc, n: Names): string[] {
  const comment = a.changes.find((c) => c.field === "comment")?.text;
  const quote = comment ? `: “${comment}”` : "";
  switch (a.type) {
    case "created":
      return ["Created the task"];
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

