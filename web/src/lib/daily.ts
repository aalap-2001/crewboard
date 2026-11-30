import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import { formatDue } from "./dates";
import { PRIORITY_LABELS, type ActivityChange, type ActivityDoc, type BoardDoc, type DailyUpdateDoc, type Priority, type TaskDoc } from "./types";

/** One activity entry plus the task it belongs to (taken from the document path). */
export interface DayActivity extends ActivityDoc {
  taskId: string;
}

/** Local midnight at the start of a YYYY-MM-DD day. */
function startOf(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** YYYY-MM-DD of a timestamp in the viewer's time zone. */
export function localDay(ts: Timestamp | null): string {
  return (ts ?? Timestamp.now()).toDate().toLocaleDateString("en-CA");
}

/**
 * Task activity between two days (inclusive), oldest first. Without actorId this reads
 * everyone's activity, which the rules allow for admins only.
 */
export async function loadActivity(fromISO: string, toISO: string, actorId?: string): Promise<DayActivity[]> {
  const end = startOf(toISO);
  end.setDate(end.getDate() + 1);
  const q = query(
    collectionGroup(db, "activity"),
    ...(actorId ? [where("actorId", "==", actorId)] : []),
    where("createdAt", ">=", Timestamp.fromDate(startOf(fromISO))),
    where("createdAt", "<", Timestamp.fromDate(end)),
    orderBy("createdAt"),
    limit(3000)
  );
  const s = await getDocs(q);
  return s.docs.map((d) => ({
    ...(d.data({ serverTimestamps: "estimate" }) as Omit<ActivityDoc, "id">),
    id: d.id,
    taskId: d.ref.parent.parent?.id ?? "",
  }));
}

/** Tasks, boards, list names and label names needed to describe a set of activity entries. */
export interface DailyContext {
  /** null = deleted, or the viewer can no longer open it. */
  tasks: Map<string, TaskDoc | null>;
  boards: Map<string, BoardDoc | null>;
  columnNames: Map<string, string>;
  labelNames: Map<string, string>;
}

export async function loadContext(taskIds: string[]): Promise<DailyContext> {
  const ids = [...new Set(taskIds.filter(Boolean))];
  const tasks = new Map<string, TaskDoc | null>();
  await Promise.all(
    ids.map(async (id) => {
      try {
        const s = await getDoc(doc(db, "tasks", id));
        tasks.set(id, s.exists() ? ({ ...(s.data({ serverTimestamps: "estimate" }) as Omit<TaskDoc, "id">), id } as TaskDoc) : null);
      } catch {
        tasks.set(id, null);
      }
    })
  );

  const boardIds = [...new Set([...tasks.values()].flatMap((t) => (t ? [t.boardId] : [])))];
  const boards = new Map<string, BoardDoc | null>();
  const columnNames = new Map<string, string>();
  const labelNames = new Map<string, string>();
  await Promise.all(
    boardIds.map(async (id) => {
      try {
        const s = await getDoc(doc(db, "boards", id));
        const b = s.exists() ? ({ ...(s.data() as Omit<BoardDoc, "id">), id } as BoardDoc) : null;
        boards.set(id, b);
        b?.labels.forEach((l) => labelNames.set(l.id, l.name));
        const cols = await getDocs(collection(db, "boards", id, "columns"));
        cols.forEach((c) => columnNames.set(c.id, String(c.data().name ?? "")));
      } catch {
        if (!boards.has(id)) boards.set(id, null);
      }
    })
  );
  return { tasks, boards, columnNames, labelNames };
}

// ---------- written notes ----------
export const dailyId = (uid: string, date: string) => `${uid}_${date}`;

const toNote = (id: string, data: Record<string, unknown>) => ({ ...data, id }) as DailyUpdateDoc;

/** Everyone's notes for one day (admins only). */
export async function loadNotesForDate(date: string): Promise<DailyUpdateDoc[]> {
  const s = await getDocs(query(collection(db, "dailyUpdates"), where("date", "==", date)));
  return s.docs.map((d) => toNote(d.id, d.data({ serverTimestamps: "estimate" })));
}

/** One person's notes between two days (inclusive). */
export async function loadNotesForUser(uid: string, fromISO: string, toISO: string): Promise<DailyUpdateDoc[]> {
  const s = await getDocs(
    query(collection(db, "dailyUpdates"), where("uid", "==", uid), where("date", ">=", fromISO), where("date", "<=", toISO))
  );
  return s.docs.map((d) => toNote(d.id, d.data({ serverTimestamps: "estimate" })));
}

export async function loadMyNote(uid: string, date: string): Promise<DailyUpdateDoc | null> {
  const s = await getDoc(doc(db, "dailyUpdates", dailyId(uid, date)));
  return s.exists() ? toNote(s.id, s.data({ serverTimestamps: "estimate" })) : null;
}

export interface NoteFields {
  done: string;
  plan: string;
  blockers: string;
}

export function saveNote(uid: string, date: string, fields: NoteFields, exists: boolean) {
  const clean = {
    done: fields.done.trim().slice(0, 4000),
    plan: fields.plan.trim().slice(0, 4000),
    blockers: fields.blockers.trim().slice(0, 4000),
  };
  const ref = doc(db, "dailyUpdates", dailyId(uid, date));
  return exists
    ? setDoc(ref, { ...clean, updatedAt: serverTimestamp() }, { merge: true })
    : setDoc(ref, { uid, date, ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

// ---------- plain-text descriptions ----------
interface Names {
  column: (id?: string | null) => string;
  label: (id: string) => string;
  user: (uid: string) => string;
}

export function namesFrom(ctx: DailyContext, user: (uid: string) => string): Names {
  return {
    column: (id) => (id && ctx.columnNames.get(id)) || "a deleted list",
    label: (id) => ctx.labelNames.get(id) ?? "a deleted label",
    user,
  };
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

