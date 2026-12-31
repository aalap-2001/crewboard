import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  limit,
  type FirestoreDataConverter,
  type FirestoreError,
  type QueryDocumentSnapshot,
  type Unsubscribe,
  type WithFieldValue,
  type WriteBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { commentSnippet, diffTask } from "./activity";
import { parseMentions } from "./mentions";
import { ITEM_PREFIX, WORKSPACE_ID, itemTypeOf } from "./items";
import {
  DEFAULT_COLUMNS,
  type ActivityChange,
  type ActivityDoc,
  type Attachment,
  type BoardDoc,
  type BoardLabel,
  type ColumnDoc,
  type CommentDoc,
  type ItemType,
  type NotificationDoc,
  type NotificationPrefs,
  type UseCase,
  type LabelColor,
  type Priority,
  type ProductDoc,
  type Role,
  type TaskDoc,
  type UserDoc,
} from "./types";
import { STEP, endPosition } from "./position";

type OnError = (err: FirestoreError) => void;

/** Typed converter for docs that store their own id field (users). */
export function converter<T extends object>(): FirestoreDataConverter<T, DocumentData> {
  return {
    toFirestore: (data: WithFieldValue<T>) => data as DocumentData,
    fromFirestore: (snap: QueryDocumentSnapshot) => snap.data({ serverTimestamps: "estimate" }) as T,
  };
}

/** Typed converter that adds the Firestore doc id as `id` on read and strips it on write. */
export function idConverter<T extends { id: string }>(): FirestoreDataConverter<T, DocumentData> {
  return {
    toFirestore: (data: WithFieldValue<T>) => {
      const { id: _id, ...rest } = data as Record<string, unknown>;
      return rest as DocumentData;
    },
    fromFirestore: (snap: QueryDocumentSnapshot) => ({ ...snap.data({ serverTimestamps: "estimate" }), id: snap.id }) as T,
  };
}

// ======================= users =======================
export const usersCol = collection(db, "users").withConverter(converter<UserDoc>());
export const userRef = (uid: string) => doc(usersCol, uid);

export function watchUser(uid: string, onNext: (user: UserDoc | null) => void, onError: OnError): Unsubscribe {
  return onSnapshot(userRef(uid), (s) => onNext(s.exists() ? s.data() : null), onError);
}

export function watchUsers(onNext: (users: UserDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(query(usersCol, orderBy("displayName")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

export interface ProfilePatch {
  displayName: string;
  avatarUrl: string | null;
  notificationPrefs: NotificationPrefs;
}

/**
 * First sign-in: creates the signed-in (verified) user's own profile. New people are members,
 * unless an admin invited them with another role (rules check the invite).
 */
export async function createMyProfile(uid: string, email: string, displayName: string) {
  const lower = email.toLowerCase();
  type Invite = { role?: string; invitedBy?: string; displayName?: string; designation?: string };
  let invite: Invite | null = null;
  try {
    const s = await getDoc(doc(db, "invites", lower));
    invite = s.exists() ? (s.data() as Invite) : null;
  } catch {
    invite = null;
  }
  return setDoc(doc(db, "users", uid), {
    uid,
    email: lower,
    displayName: displayName.trim().slice(0, 80) || invite?.displayName?.trim() || email.split("@")[0],
    role: invite?.role === "admin" ? "admin" : "member",
    active: true,
    avatarUrl: null,
    notificationPrefs: { emailOnAssignment: true, emailOnMention: true, dailyDigest: true },
    invitedBy: invite?.invitedBy ?? null,
    ...(invite?.designation?.trim() ? { designation: invite.designation.trim().slice(0, 80) } : {}),
    lastInviteSentAt: null,
    claimsUpdatedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/** Only these fields are writable by the user (enforced in firestore.rules). */
export function updateMyProfile(uid: string, patch: ProfilePatch) {
  return updateDoc(doc(db, "users", uid), { ...patch, updatedAt: serverTimestamp() });
}

// ======================= boards =======================
const boardsCol = collection(db, "boards").withConverter(idConverter<BoardDoc>());
const boardRef = (id: string) => doc(boardsCol, id);
const columnsCol = (boardId: string) => collection(db, "boards", boardId, "columns").withConverter(idConverter<ColumnDoc>());

/** Admins see every board (firestore.rules allows it), sorted by name. */
export function watchAllBoards(onNext: (boards: BoardDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    boardsCol,
    (s) => onNext(s.docs.map((d) => d.data()).filter((b) => b.id !== WORKSPACE_ID).sort((a, b) => a.name.localeCompare(b.name))),
    onError
  );
}

/** Admin-only: change someone's role or active status (rules block self-changes). */
export function setUserAccess(uid: string, patch: Partial<{ role: Role; active: boolean }>) {
  return updateDoc(doc(db, "users", uid), { ...patch, claimsUpdatedAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

/** Admin only: fix a person's name and the details used on the attendance sheet. */
export function updateUserDetails(
  uid: string,
  d: {
    displayName: string; employeeId: string; department: string; managerName: string;
    designation: string; canCreate: { epic: boolean; feature: boolean; story: boolean };
  }
) {
  return updateDoc(doc(db, "users", uid), {
    displayName: d.displayName.trim(),
    employeeId: d.employeeId.trim(),
    department: d.department.trim(),
    managerName: d.managerName.trim(),
    designation: d.designation.trim().slice(0, 80),
    canCreate: { epic: d.canCreate.epic, feature: d.canCreate.feature, story: d.canCreate.story },
    updatedAt: serverTimestamp(),
  });
}

/** Admin only: sets just a person's designation (the team seeding uses this). */
export function setUserDesignation(uid: string, designation: string) {
  return updateDoc(doc(db, "users", uid), { designation: designation.trim().slice(0, 80), updatedAt: serverTimestamp() });
}

export function watchMyBoards(uid: string, onNext: (boards: BoardDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(boardsCol, where("memberIds", "array-contains", uid)),
    (s) => onNext(s.docs.map((d) => d.data()).filter((b) => b.id !== WORKSPACE_ID).sort((a, b) => a.name.localeCompare(b.name))),
    onError
  );
}

export function watchBoard(boardId: string, onNext: (b: BoardDoc | null) => void, onError: OnError): Unsubscribe {
  return onSnapshot(boardRef(boardId), (s) => onNext(s.exists() ? s.data() : null), onError);
}

export function watchColumns(boardId: string, onNext: (c: ColumnDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(query(columnsCol(boardId), orderBy("position")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

/** Creates a board with the default columns in one batch. Returns the new board id. */
export async function createBoard(uid: string, input: { name: string; description: string; memberIds: string[] }) {
  const batch = writeBatch(db);
  const ref = doc(collection(db, "boards"));
  batch.set(ref, {
    name: input.name,
    description: input.description,
    memberIds: Array.from(new Set([uid, ...input.memberIds])),
    labels: [],
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  DEFAULT_COLUMNS.forEach((c, i) => {
    batch.set(doc(collection(db, "boards", ref.id, "columns")), {
      name: c.name,
      isDone: c.isDone,
      position: (i + 1) * STEP,
      createdAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return ref.id;
}

export function updateBoard(
  boardId: string,
  patch: Partial<{ name: string; description: string; memberIds: string[]; labels: BoardLabel[]; color: LabelColor }>
) {
  return updateDoc(doc(db, "boards", boardId), { ...patch, updatedAt: serverTimestamp() });
}

/**
 * Changes a board's members and, in the same batch, copies them onto every task on the board
 * (clearing assignees/mentions of anyone removed). Replaces the onBoardWritten Cloud Function.
 */
export async function setBoardMembers(uid: string, boardId: string, memberIds: string[], asAdmin = false) {
  // Admins joining a board they aren't on yet can read all its tasks (rules allow it).
  const tasks = await getDocs(
    asAdmin
      ? query(collection(db, "tasks"), where("boardId", "==", boardId))
      : query(collection(db, "tasks"), where("boardId", "==", boardId), where("memberIds", "array-contains", uid))
  );
  const keep = new Set(memberIds);
  const batch = writeBatch(db);
  batch.update(doc(db, "boards", boardId), { memberIds, updatedAt: serverTimestamp() });
  tasks.docs.slice(0, 450).forEach((t) => {
    const d = t.data();
    batch.update(t.ref, {
      memberIds,
      assigneeIds: (d.assigneeIds ?? []).filter((id: string) => keep.has(id)),
      mentionedUserIds: (d.mentionedUserIds ?? []).filter((id: string) => keep.has(id)),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
}

/**
 * Deletes a board (admins only), then its tasks. Tasks can only be removed once their board
 * is gone (firestore.rules), so single tasks can never be hard-deleted.
 */
export async function deleteBoard(uid: string, boardId: string) {
  const tasks = await getDocs(query(collection(db, "tasks"), where("boardId", "==", boardId), where("memberIds", "array-contains", uid)));
  await deleteDoc(doc(db, "boards", boardId));
  for (let i = 0; i < tasks.docs.length; i += 400) {
    const batch = writeBatch(db);
    tasks.docs.slice(i, i + 400).forEach((t) => batch.delete(t.ref));
    await batch.commit();
  }
}

export function addColumn(boardId: string, name: string, position: number) {
  return addDoc(collection(db, "boards", boardId, "columns"), { name, position, isDone: false, createdAt: serverTimestamp() });
}

export function updateColumn(boardId: string, columnId: string, patch: Partial<{ name: string; position: number; isDone: boolean; color: LabelColor }>) {
  return updateDoc(doc(db, "boards", boardId, "columns", columnId), patch);
}

export const deleteColumn = (boardId: string, columnId: string) => deleteDoc(doc(db, "boards", boardId, "columns", columnId));

// ======================= tasks =======================
const tasksCol = collection(db, "tasks").withConverter(idConverter<TaskDoc>());

export function watchBoardTasks(boardId: string, uid: string, onNext: (t: TaskDoc[]) => void, onError: OnError): Unsubscribe {
  // memberIds filter is required so the query is provable against the security rules.
  return onSnapshot(
    query(tasksCol, where("boardId", "==", boardId), where("memberIds", "array-contains", uid)),
    (s) => onNext(s.docs.map((d) => d.data())),
    onError
  );
}

/** Every item on every board this person is on (the memberIds filter makes it provable by the rules). */
export function watchMemberTasks(uid: string, onNext: (t: TaskDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(query(tasksCol, where("memberIds", "array-contains", uid)), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

/** Tasks where `field` (assigneeIds or mentionedUserIds) contains uid — provable by the rules. */
export function watchTasksFor(
  field: "assigneeIds" | "mentionedUserIds",
  uid: string,
  onNext: (t: TaskDoc[]) => void,
  onError: OnError
): Unsubscribe {
  return onSnapshot(query(tasksCol, where(field, "array-contains", uid)), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

export function watchTask(taskId: string, onNext: (t: TaskDoc | null) => void, onError: OnError): Unsubscribe {
  return onSnapshot(doc(tasksCol, taskId), (s) => onNext(s.exists() ? s.data() : null), onError);
}

export interface NewTask {
  board: BoardDoc;
  columnId: string;
  columnIsDone: boolean;
  position: number;
  title: string;
  priority?: Priority;
  /** Epic, feature, task, story or bug (default task). */
  itemType?: ItemType;
  parentId?: string | null;
  parentTitle?: string;
  /** The product a ticket belongs to (or the label on a task). */
  productId?: string | null;
  productName?: string;
  /** Tickets (epic, feature, story, bug): the board this is for. */
  forBoardId?: string | null;
  /** Who owns it (defaults to the person creating it). */
  ownerId?: string;
  assigneeIds?: string[];
  dueDate?: string | null;
  /** People @mentioned in it are told about it. */
  description?: string;
  attachments?: Attachment[];
  /** Stories: the use cases it covers. */
  useCases?: UseCase[];
}

export type ActivityEntry = { type: ActivityDoc["type"]; changes: ActivityChange[]; commentId?: string };

/** Adds an activity-log entry to a batch (rules: actor must be the signed-in user, on a task they're a member of). */
export function logActivity(batch: WriteBatch, uid: string, taskId: string, entry: ActivityEntry) {
  batch.set(doc(collection(db, "tasks", taskId, "activity")), {
    type: entry.type,
    actorId: uid,
    changes: entry.changes,
    ...(entry.commentId ? { commentId: entry.commentId } : {}),
    createdAt: serverTimestamp(),
  });
}

/** Makes a task or item with the next ID of its type (EP-1, FT-1, TK-1, ST-1, BG-1). */
export async function createTask(uid: string, t: NewTask) {
  const prefix = ITEM_PREFIX[t.itemType ?? "task"];
  const counter = doc(db, "counters", prefix);
  for (let attempt = 0; ; attempt++) {
    const snap = await getDoc(counter);
    const number = snap.exists() ? (snap.data().next as number) : 1;
    try {
      return await commitNewTask(uid, t, prefix, number, counter);
    } catch (e) {
      // Someone took this number a moment ago: look at the counter again.
      if (attempt < 3 && (e as { code?: string }).code === "permission-denied") continue;
      throw e;
    }
  }
}

async function commitNewTask(uid: string, t: NewTask, prefix: string, number: number, counter: ReturnType<typeof doc>) {
  const ref = doc(collection(db, "tasks"));
  const assigneeIds = (t.assigneeIds ?? []).filter((id) => t.board.memberIds.includes(id)).slice(0, 20);
  const mentioned = parseMentions(t.description ?? "", t.board.memberIds).slice(0, 100);
  const batch = writeBatch(db);
  batch.set(ref, {
    boardId: t.board.id,
    columnId: t.columnId,
    position: t.position,
    title: t.title,
    description: t.description ?? "",
    priority: t.priority ?? "medium",
    labelIds: [],
    dueDate: t.dueDate ?? null,
    assigneeIds,
    mentionedUserIds: mentioned,
    memberIds: t.board.memberIds,
    checklist: [],
    attachments: t.attachments ?? [],
    ...(t.useCases?.length ? { useCases: t.useCases } : {}),
    done: t.columnIsDone,
    itemType: t.itemType ?? "task",
    key: `${prefix}-${number}`,
    number,
    parentId: t.parentId ?? null,
    ...(t.productId ? { productId: t.productId } : {}),
    ...(t.forBoardId ? { forBoardId: t.forBoardId } : {}),
    commentCount: 0,
    createdBy: uid,
    ownerId: t.ownerId ?? uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  // The first entry records what kind of item it is (and what it sits under), so creation counts as an update.
  logActivity(batch, uid, ref.id, {
    type: "created",
    changes: [
      { field: "itemType", to: t.itemType ?? "task" },
      ...(t.parentId ? [{ field: "parent" as const, to: t.parentId, ...(t.parentTitle ? { text: t.parentTitle.slice(0, 200) } : {}) }] : []),
      ...(t.productId ? [{ field: "product" as const, to: t.productId, ...(t.productName ? { text: t.productName } : {}) }] : []),
      ...(t.useCases ?? []).map((u) => ({ field: "useCases" as const, action: "added" as const, text: u.title })),
    ],
  });
  const more = addNotifications(
    batch,
    uid,
    { taskId: ref.id, boardId: t.board.id, taskTitle: t.title, boardName: t.board.name },
    { assigned: assigneeIds, mentioned, source: "description", snippet: mentioned.length ? commentSnippet(t.description ?? "") : "" }
  );
  batch.set(counter, { next: number + 1 });
  await batch.commit();
  await more();
  return ref.id;
}

/**
 * Admin only: turns a ticket into another type (epic, feature, story or bug). It takes the next ID of its new type
 * (the old number is simply retired), and `parentId` is what it sits under afterwards (null for an epic).
 */
export async function changeItemType(uid: string, task: TaskDoc, to: ItemType, parentId: string | null, parentTitle?: string) {
  const from = itemTypeOf(task);
  const prefix = ITEM_PREFIX[to];
  const counter = doc(db, "counters", prefix);
  const ref = doc(db, "tasks", task.id);
  await runTransaction(db, async (tx) => {
    const c = await tx.get(counter);
    const number = c.exists() ? (c.data().next as number) : 1;
    tx.update(ref, { itemType: to, parentId, key: `${prefix}-${number}`, number, updatedBy: uid, updatedAt: serverTimestamp() });
    tx.set(counter, { next: number + 1 });
    const changes: ActivityChange[] = [{ field: "itemType", from, to }];
    if ((task.parentId ?? null) !== parentId) changes.push({ field: "parent", from: task.parentId ?? null, to: parentId, ...(parentId && parentTitle ? { text: parentTitle.slice(0, 200) } : {}) });
    tx.set(doc(collection(db, "tasks", task.id, "activity")), { type: "updated", actorId: uid, changes, createdAt: serverTimestamp() });
  });
}

/** The board a ticket is for (or sits on), if it has one. */
export const boardOfTicket = (t: TaskDoc) => t.forBoardId ?? (t.boardId !== WORKSPACE_ID ? t.boardId : null);

/**
 * Admin only: turns a ticket into a task. A task lives on a board and a ticket in the shared workspace, so this makes a
 * new task on the ticket's board (first status, next TK ID) carrying its details, then archives the ticket (an admin can
 * reopen it). Returns the new task's id.
 */
export async function convertTicketToTask(uid: string, ticket: TaskDoc, parentTitle?: string): Promise<string> {
  const boardId = boardOfTicket(ticket);
  if (!boardId) throw new Error("This ticket has no board, so there is nowhere to put the task.");
  const bs = await getDoc(boardRef(boardId));
  if (!bs.exists()) throw new Error("The board for this ticket no longer exists.");
  const board = bs.data();
  const cols = (await getDocs(query(columnsCol(boardId), orderBy("position")))).docs.map((d) => d.data());
  const col = cols.find((c) => !c.isDone) ?? cols[0];
  if (!col) throw new Error("The board has no statuses yet.");
  const there = await getDocs(query(collection(db, "tasks"), where("boardId", "==", boardId), where("columnId", "==", col.id)));
  const members = new Set(board.memberIds);
  const owner = ticket.ownerId ?? ticket.createdBy;
  let id: string;
  try {
    id = await createTask(uid, {
      board,
      columnId: col.id,
      columnIsDone: col.isDone,
      position: endPosition(there.docs.map((d) => d.data().position as number)),
      title: ticket.title,
      priority: ticket.priority,
      itemType: "task",
      parentId: ticket.parentId ?? null,
      parentTitle,
      productId: ticket.productId ?? null,
      ownerId: members.has(owner) ? owner : uid,
      assigneeIds: ticket.assigneeIds,
      dueDate: ticket.dueDate,
      description: ticket.description,
      attachments: ticket.attachments,
    });
  } catch (e) {
    if ((e as { code?: string }).code === "permission-denied") throw new Error(`You need to be a member of ${board.name} to turn this into a task on it. Add yourself to the board first.`);
    throw e;
  }
  if (ticket.checklist.length) {
    await updateTask(uid, id, { checklist: ticket.checklist.map((i) => ({ ...i, assigneeId: i.assigneeId && members.has(i.assigneeId) ? i.assigneeId : null })) });
  }
  await setTaskDeleted(uid, ticket.id, true);
  return id;
}

/**
 * Admin-only, one time: gives every older item without an ID the next number of its type, oldest first.
 * One item at a time, so numbers never clash. Returns how many it numbered.
 */
export async function assignMissingKeys(uid: string, onProgress?: (done: number, total: number) => void): Promise<number> {
  const all = await getDocs(collection(db, "tasks"));
  const todo = all.docs
    .filter((d) => !d.data().key && !d.data().deleted)
    .sort((a, b) => (a.data().createdAt?.toMillis?.() ?? 0) - (b.data().createdAt?.toMillis?.() ?? 0));
  let done = 0;
  for (const d of todo) {
    const prefix = ITEM_PREFIX[itemTypeOf(d.data() as TaskDoc)];
    const counter = doc(db, "counters", prefix);
    await runTransaction(db, async (tx) => {
      const c = await tx.get(counter);
      const number = c.exists() ? (c.data().next as number) : 1;
      tx.update(d.ref, { key: `${prefix}-${number}`, number, updatedBy: uid, updatedAt: serverTimestamp() });
      tx.set(counter, { next: number + 1 });
    });
    onProgress?.(++done, todo.length);
  }
  return done;
}

/** Fields for creating many tasks at once (copy board, Excel import). */
export interface TaskSeed {
  columnId: string;
  columnIsDone: boolean;
  position: number;
  title: string;
  description?: string;
  priority?: Priority;
  labelIds?: string[];
  dueDate?: string | null;
  assigneeIds?: string[];
  checklist?: TaskDoc["checklist"];
  attachments?: TaskDoc["attachments"];
}

/**
 * Creates tasks on a board in batches (each with a "created" activity entry).
 * The board and its columns must already exist (the rules read them).
 */
export async function createTasks(uid: string, board: { id: string; memberIds: string[] }, seeds: TaskSeed[]) {
  const members = new Set(board.memberIds);
  for (let i = 0; i < seeds.length; i += 200) {
    const batch = writeBatch(db);
    for (const t of seeds.slice(i, i + 200)) {
      const ref = doc(collection(db, "tasks"));
      batch.set(ref, {
        boardId: board.id,
        columnId: t.columnId,
        position: t.position,
        title: t.title.slice(0, 200),
        description: (t.description ?? "").slice(0, 20000),
        priority: t.priority ?? "medium",
        labelIds: (t.labelIds ?? []).slice(0, 20),
        dueDate: t.dueDate ?? null,
        assigneeIds: (t.assigneeIds ?? []).filter((id) => members.has(id)).slice(0, 20),
        mentionedUserIds: [],
        memberIds: board.memberIds,
        checklist: (t.checklist ?? []).slice(0, 100),
        attachments: (t.attachments ?? []).slice(0, 50),
        done: t.columnIsDone,
        commentCount: 0,
        createdBy: uid,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      logActivity(batch, uid, ref.id, { type: "created", changes: [] });
    }
    await batch.commit();
  }
}

/**
 * Duplicates a board: same description, members, labels, lists (with colours) and every task
 * (checklists, owners, due dates, links). Comments and activity history aren't copied.
 * Returns the new board id.
 */
export async function copyBoard(uid: string, source: BoardDoc, name: string) {
  const [colSnap, taskSnap] = await Promise.all([
    getDocs(query(collection(db, "boards", source.id, "columns"), orderBy("position"))),
    getDocs(query(collection(db, "tasks"), where("boardId", "==", source.id), where("memberIds", "array-contains", uid))),
  ]);
  const memberIds = Array.from(new Set([uid, ...source.memberIds]));
  const boardRef = doc(collection(db, "boards"));
  const batch = writeBatch(db);
  batch.set(boardRef, {
    name: name.trim().slice(0, 80),
    description: source.description,
    memberIds,
    labels: source.labels,
    ...(source.color ? { color: source.color } : {}),
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const colMap = new Map<string, { id: string; isDone: boolean }>();
  colSnap.docs.forEach((c) => {
    const d = c.data() as ColumnDoc;
    const ref = doc(collection(db, "boards", boardRef.id, "columns"));
    colMap.set(c.id, { id: ref.id, isDone: d.isDone });
    batch.set(ref, { name: d.name, position: d.position, isDone: d.isDone, ...(d.color ? { color: d.color } : {}), createdAt: serverTimestamp() });
  });
  await batch.commit();

  const seeds: TaskSeed[] = taskSnap.docs.flatMap((t) => {
    const d = t.data() as TaskDoc;
    const col = colMap.get(d.columnId);
    if (!col) return [];
    return [{
      columnId: col.id,
      columnIsDone: col.isDone,
      position: d.position,
      title: d.title,
      description: d.description,
      priority: d.priority,
      labelIds: d.labelIds,
      dueDate: d.dueDate,
      assigneeIds: d.assigneeIds,
      checklist: d.checklist,
      attachments: d.attachments,
    }];
  });
  await createTasks(uid, { id: boardRef.id, memberIds }, seeds);
  return boardRef.id;
}

/** Client-editable task fields. */
export type TaskPatch = Partial<
  Pick<
    TaskDoc,
    | "columnId" | "position" | "title" | "description" | "priority" | "labelIds" | "dueDate" | "startDate" | "dependsOn"
    | "assigneeIds" | "mentionedUserIds" | "checklist" | "attachments" | "done" | "itemType" | "parentId" | "productId" | "forBoardId" | "useCases" | "ownerId"
  >
>;

/**
 * Saves a task change. Pass the task as it was before (`before`) and the change is also written
 * to the task's Activity log in the same atomic batch. Position-only moves aren't logged.
 */
export async function updateTask(uid: string, taskId: string, patch: TaskPatch, before?: TaskDoc, boardName?: string, parentTitle?: string) {
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", taskId), { ...patch, updatedBy: uid, updatedAt: serverTimestamp() });
  const more: (() => Promise<void>)[] = [];
  if (before) {
    const changes = diffTask(before, { ...before, ...patch } as TaskDoc).map((c) =>
      c.field === "parent" && c.to && parentTitle ? { ...c, text: parentTitle.slice(0, 200) } : c
    );
    if (changes.length) logActivity(batch, uid, taskId, { type: "updated", changes });
    // Notify people newly assigned, or newly @mentioned in the description.
    const assigned = patch.assigneeIds ? patch.assigneeIds.filter((id) => !before.assigneeIds.includes(id)) : [];
    // Compared with the old description, so someone mentioned earlier in a comment still hears about this one.
    const already = parseMentions(before.description, before.memberIds);
    const mentioned = patch.description !== undefined ? parseMentions(patch.description, before.memberIds).filter((id) => !already.includes(id)) : [];
    if (assigned.length || mentioned.length) {
      more.push(addNotifications(
        batch,
        uid,
        { taskId, boardId: before.boardId, taskTitle: patch.title ?? before.title, boardName: boardName ?? "" },
        { assigned, mentioned, source: "description", snippet: mentioned.length ? commentSnippet(patch.description ?? "") : "" }
      ));
    }
    // Notify whoever a checklist item was just assigned to.
    if (patch.checklist) {
      const prevById = new Map(before.checklist.map((i) => [i.id, i]));
      for (const item of patch.checklist) {
        if (item.assigneeId && item.assigneeId !== (prevById.get(item.id)?.assigneeId ?? null)) {
          addNotifications(
            batch,
            uid,
            { taskId, boardId: before.boardId, taskTitle: patch.title ?? before.title, boardName: boardName ?? "" },
            { assigned: [item.assigneeId], source: "checklist", snippet: item.text }
          );
        }
      }
    }
  }
  await batch.commit();
  for (const m of more) await m();
}

/** Renumbers a column's tasks evenly when fractional positions get too close. */
export async function rebalanceColumn(uid: string, orderedTaskIds: string[]) {
  const batch = writeBatch(db);
  orderedTaskIds.forEach((id, i) =>
    batch.update(doc(db, "tasks", id), { position: (i + 1) * STEP, updatedBy: uid, updatedAt: serverTimestamp() })
  );
  await batch.commit();
}

/**
 * Admin-only soft delete (rules enforce it): the task stays on the board, struck through,
 * and can be reopened. Both are recorded in the task's Activity log.
 */
export async function setTaskDeleted(uid: string, taskId: string, deleted: boolean) {
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", taskId), {
    deleted,
    deletedBy: deleted ? uid : null,
    deletedAt: deleted ? serverTimestamp() : null,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
  logActivity(batch, uid, taskId, { type: deleted ? "deleted" : "restored", changes: [] });
  await batch.commit();
}

// ======================= products =======================
const productsCol = collection(db, "products").withConverter(idConverter<ProductDoc>());

export function watchProducts(onNext: (p: ProductDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(productsCol, (s) => onNext(s.docs.map((d) => d.data()).sort((a, b) => a.name.localeCompare(b.name))), onError);
}

export type ProductInput = Pick<ProductDoc, "name" | "description" | "color">;

/** Admin-only (rules enforce it). Returns the new product's id. */
export async function createProduct(uid: string, p: ProductInput) {
  const ref = doc(collection(db, "products"));
  await setDoc(ref, { ...p, archived: false, createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}

/**
 * One-time admin clean-up: labels and products are the same thing, so every distinct board label name
 * becomes a company-wide product (same colour), and epics (and loose bugs) that carried the label are
 * put in that product. Labels themselves are left untouched. Safe to run again: it only adds what's missing.
 */
export async function convertLabelsToProducts(uid: string): Promise<{ products: number; items: number }> {
  const [boardsSnap, productsSnap, tasksSnap] = await Promise.all([
    getDocs(collection(db, "boards")),
    getDocs(collection(db, "products")),
    getDocs(collection(db, "tasks")),
  ]);
  const key = (n: string) => n.trim().toLowerCase();
  const byName = new Map<string, string>();
  productsSnap.docs.forEach((d) => byName.set(key(String(d.data().name ?? "")), d.id));
  const labelOf = new Map<string, { name: string }>();
  let products = 0;
  for (const b of boardsSnap.docs) {
    for (const l of (b.data().labels ?? []) as { id: string; name: string; color: LabelColor }[]) {
      labelOf.set(`${b.id}:${l.id}`, l);
      const k = key(l.name);
      if (!k || byName.has(k)) continue;
      byName.set(k, await createProduct(uid, { name: l.name.trim().slice(0, 80), description: "", color: l.color }));
      products++;
    }
  }
  let items = 0;
  for (const d of tasksSnap.docs) {
    const t = { id: d.id, ...d.data() } as TaskDoc;
    const type = t.itemType ?? "task";
    if (t.deleted || t.productId || !(type === "epic" || (type === "bug" && !t.parentId))) continue;
    const label = (t.labelIds ?? []).map((id) => labelOf.get(`${t.boardId}:${id}`)).find((l) => !!l);
    const productId = label ? byName.get(key(label.name)) : undefined;
    if (!productId) continue;
    await updateTask(uid, t.id, { productId }, t);
    items++;
  }
  return { products, items };
}

/** Admin-only. Products are archived, never deleted, so nothing inside them is lost. */
export function updateProduct(id: string, patch: Partial<ProductInput & { archived: boolean }>) {
  return updateDoc(doc(db, "products", id), { ...patch, updatedAt: serverTimestamp() });
}

// ======================= comments & activity =======================
const commentsCol = (taskId: string) => collection(db, "tasks", taskId, "comments").withConverter(idConverter<CommentDoc>());
const activityCol = (taskId: string) => collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>());

export function watchComments(taskId: string, onNext: (c: CommentDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(query(commentsCol(taskId), orderBy("createdAt")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

export function watchActivity(taskId: string, onNext: (a: ActivityDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(query(activityCol(taskId), orderBy("createdAt", "desc")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

// ---------- notifications (written by the app in the same batch as the change) ----------
/** What a notification needs to say and link to. */
export interface NotifyContext {
  taskId: string;
  boardId: string;
  taskTitle: string;
  boardName: string;
}

/** Most alerts saved together with the change itself. */
const MAX_NOTIFY = 10;

/**
 * Queues "assigned" / "mentioned" notifications in a batch. Never notifies the actor themself;
 * someone both assigned and mentioned gets one notification.
 * One write can only hold so many, so run what it returns once the batch is saved: it tells everyone else (say, after @all).
 */
function addNotifications(
  batch: WriteBatch,
  uid: string,
  ctx: NotifyContext,
  opts: { assigned?: string[]; mentioned?: string[]; source: "task" | "description" | "comment" | "checklist"; snippet?: string; commentId?: string | null }
): () => Promise<void> {
  const assigned = new Set((opts.assigned ?? []).filter((id) => id !== uid));
  const mentioned = new Set((opts.mentioned ?? []).filter((id) => id !== uid));
  const recipients = [...new Set([...assigned, ...mentioned])];
  const add = (w: WriteBatch, r: string) => {
    const isAssigned = assigned.has(r);
    w.set(doc(collection(db, "notifications")), {
      recipientId: r,
      type: isAssigned ? "assigned" : "mentioned",
      alsoMentioned: isAssigned && mentioned.has(r),
      actorId: uid,
      taskId: ctx.taskId,
      boardId: ctx.boardId,
      taskTitle: ctx.taskTitle.slice(0, 200),
      boardName: ctx.boardName.slice(0, 80),
      source: opts.source === "checklist" ? "checklist" : isAssigned ? "task" : opts.source,
      commentId: opts.commentId ?? null,
      snippet: (opts.snippet ?? "").slice(0, 300),
      read: false,
      readAt: null,
      // "pending" asks for a Google Chat message and an email.
      emailStatus: "pending",
      createdAt: serverTimestamp(),
    });
  };
  recipients.slice(0, MAX_NOTIFY).forEach((r) => add(batch, r));
  return async () => {
    for (let i = MAX_NOTIFY; i < recipients.length; i += MAX_NOTIFY) {
      const w = writeBatch(db);
      recipients.slice(i, i + MAX_NOTIFY).forEach((r) => add(w, r));
      // The change itself is saved by now, so a missed alert must not look like a failed save.
      await w.commit().catch(() => undefined);
    }
  };
}

/** People @mentioned in a comment also count as "mentioned" on the task, so it shows in their My Tasks. */
function rememberMentions(batch: WriteBatch, uid: string, taskId: string, ids: string[]) {
  const others = [...new Set(ids)].filter((id) => id !== uid);
  if (!others.length) return;
  batch.update(doc(db, "tasks", taskId), { mentionedUserIds: arrayUnion(...others), updatedBy: uid, updatedAt: serverTimestamp() });
}

export async function addComment(uid: string, taskId: string, body: string, mentionedUserIds: string[] = [], ctx?: NotifyContext) {
  const ref = doc(collection(db, "tasks", taskId, "comments"));
  const batch = writeBatch(db);
  batch.set(ref, {
    authorId: uid,
    body,
    mentionedUserIds,
    edited: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  logActivity(batch, uid, taskId, { type: "commented", commentId: ref.id, changes: [{ field: "comment", text: commentSnippet(body) }] });
  const more = ctx && addNotifications(batch, uid, ctx, { mentioned: mentionedUserIds, source: "comment", snippet: commentSnippet(body), commentId: ref.id });
  rememberMentions(batch, uid, taskId, mentionedUserIds);
  await batch.commit();
  await more?.();
}

export async function editComment(
  uid: string,
  taskId: string,
  commentId: string,
  body: string,
  mentionedUserIds: string[] = [],
  ctx?: NotifyContext,
  previouslyMentioned: string[] = []
) {
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", taskId, "comments", commentId), {
    body,
    mentionedUserIds,
    edited: true,
    updatedAt: serverTimestamp(),
  });
  logActivity(batch, uid, taskId, { type: "comment_edited", commentId, changes: [{ field: "comment", text: commentSnippet(body) }] });
  // Only people newly @mentioned by the edit are notified.
  const added = mentionedUserIds.filter((id) => !previouslyMentioned.includes(id));
  const more = ctx && added.length ? addNotifications(batch, uid, ctx, { mentioned: added, source: "comment", snippet: commentSnippet(body), commentId }) : undefined;
  rememberMentions(batch, uid, taskId, added);
  await batch.commit();
  await more?.();
}

export async function deleteComment(uid: string, taskId: string, commentId: string, body: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "tasks", taskId, "comments", commentId));
  logActivity(batch, uid, taskId, { type: "comment_deleted", commentId, changes: [{ field: "comment", text: commentSnippet(body) }] });
  await batch.commit();
}

// ======================= notifications =======================
const notificationsCol = collection(db, "notifications").withConverter(idConverter<NotificationDoc>());

/**
 * Not shown in the bell: sign-in and sign-out alerts (the Attendance table shows them; old ones are hidden) and
 * Huddle alerts, which exist only to ping Google Chat (Huddle has its own unread badges).
 */
const isPunchNote = (n: NotificationDoc) => n.type === "punch_in" || n.type === "punch_out" || n.type === "huddle";

/** Latest notifications for the bell (the recipientId filter is required by the rules). */
export function watchNotifications(uid: string, max: number, onNext: (n: NotificationDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(notificationsCol, where("recipientId", "==", uid), orderBy("createdAt", "desc"), limit(max)),
    (s) => onNext(s.docs.map((d) => d.data()).filter((n) => !isPunchNote(n))),
    onError
  );
}

/** Live unread notifications (capped) — used for the badge count and "Mark all read". */
export function watchUnread(uid: string, onNext: (ids: string[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(notificationsCol, where("recipientId", "==", uid), where("read", "==", false), limit(100)),
    (s) => onNext(s.docs.filter((d) => !isPunchNote(d.data())).map((d) => d.id)),
    onError
  );
}

export function setNotificationRead(id: string, read: boolean) {
  return updateDoc(doc(db, "notifications", id), { read, readAt: read ? serverTimestamp() : null });
}

export async function markAllRead(ids: string[]) {
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => batch.update(doc(db, "notifications", id), { read: true, readAt: serverTimestamp() }));
    await batch.commit();
  }
}

export const newId = () => doc(collection(db, "_ids")).id;
