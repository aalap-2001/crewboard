import type { ColumnDoc, ItemType, TaskDoc } from "./types";

/** Epics, features, stories and bugs live in one shared, hidden workspace (a board nobody sees in the board list). */
export const WORKSPACE_ID = "workspace";

/**
 * Who is shown as the owner of an item in lists. Epics, features, stories and bugs always show whoever
 * created them first, then anyone assigned; a plain task shows just its assignees.
 */
export function ownersOf(t: { itemType?: string; createdBy: string; ownerId?: string; assigneeIds: string[] }): string[] {
  if (!t.itemType || t.itemType === "task") return t.assigneeIds;
  return [...new Set([t.ownerId ?? t.createdBy, ...t.assigneeIds].filter(Boolean))];
}

/** The letters in each item's ID: EP-1, FT-1, TK-1, ST-1, BG-1. */
export const ITEM_PREFIX: Record<ItemType, string> = { epic: "EP", feature: "FT", task: "TK", story: "ST", bug: "BG" };

export const itemTypeOf = (t: Pick<TaskDoc, "itemType">): ItemType => t.itemType ?? "task";

/**
 * What an item of this type can sit under. Epics, features, stories and bugs are tickets: a feature goes under an
 * epic and a story under a feature. Bugs can go under anything. A task (everything on a board) can optionally be
 * "mapped to" any ticket.
 */
const PARENT_RULE: Record<ItemType, ItemType | "any" | "ticket" | null> = { epic: null, feature: "epic", task: "ticket", story: "feature", bug: "any" };

/** What can be added inside an item of this type (tasks are mapped to a ticket from the task itself). */
export const CHILD_TYPES: Record<ItemType, ItemType[]> = {
  epic: ["feature", "bug"],
  feature: ["story", "bug"],
  task: [],
  story: ["bug"],
  bug: [],
};

/** Epics, features, stories and bugs. Tasks are the work on boards. */
export const isTicketType = (type: ItemType) => type !== "task";

export const parentRuleOf = (type: ItemType) => PARENT_RULE[type];
export const canHaveParent = (type: ItemType) => PARENT_RULE[type] !== null;
/** New features and stories must be put under something. Epics, bugs and tasks don't have to be. */
export const parentRequired = (type: ItemType) => type === "feature" || type === "story";

export function isValidParent(type: ItemType, parent: Pick<TaskDoc, "itemType">) {
  const rule = PARENT_RULE[type];
  if (rule === "any") return true;
  if (rule === "ticket") return itemTypeOf(parent) !== "task";
  return rule !== null && itemTypeOf(parent) === rule;
}

/** A story can hold this many use cases (the database rules enforce the same limit). */
export const MAX_USE_CASES = 30;

/** The full page for an item. */
export const itemUrl = (id: string) => `/items/${id}`;
export const productUrl = (id: string) => `/products/${id}`;

/** The order types are listed in: epics first, bugs last. */
const TYPE_RANK: Record<ItemType, number> = { epic: 0, feature: 1, task: 2, story: 3, bug: 4 };
export const byTypeThenTitle = (a: TaskDoc, b: TaskDoc) =>
  TYPE_RANK[itemTypeOf(a)] - TYPE_RANK[itemTypeOf(b)] || a.title.localeCompare(b.title);

/** Children of every item, keyed by parent id (deleted items left out). */
export function childrenIndex(tasks: TaskDoc[]): Map<string, TaskDoc[]> {
  const m = new Map<string, TaskDoc[]>();
  for (const t of tasks) if (t.parentId && !t.deleted) m.set(t.parentId, [...(m.get(t.parentId) ?? []), t]);
  for (const list of m.values()) list.sort(byTypeThenTitle);
  return m;
}

/** Everything below these items, at any depth (each item once). */
export function descendantsOf(ids: string[], index: Map<string, TaskDoc[]>): TaskDoc[] {
  const out = new Map<string, TaskDoc>();
  const queue = [...ids];
  while (queue.length) {
    for (const k of index.get(queue.shift()!) ?? []) if (!out.has(k.id)) { out.set(k.id, k); queue.push(k.id); }
  }
  return [...out.values()];
}

/** Done: marked done, or sitting in a list marked "tasks here are done". */
export const isItemDone = (t: TaskDoc, columns: Map<string, ColumnDoc>) => t.done || !!columns.get(t.columnId)?.isDone;

/** Items that can be chosen as the parent of an item of this type (same board, not deleted). */
export function parentCandidates(type: ItemType, tasks: TaskDoc[], selfId?: string): TaskDoc[] {
  return tasks
    .filter((t) => !t.deleted && t.id !== selfId && isValidParent(type, t))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** The chain above an item, top first (epic, then feature, then task). */
export function ancestorsOf(task: TaskDoc, byId: Map<string, TaskDoc>): TaskDoc[] {
  const out: TaskDoc[] = [];
  const seen = new Set([task.id]);
  let cur = task.parentId ? byId.get(task.parentId) : undefined;
  while (cur && !seen.has(cur.id) && out.length < 6) {
    out.unshift(cur);
    seen.add(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
}

/** The product an item belongs to: its own (epics, loose bugs) or the one of the epic it sits under. */
export function productIdOf(task: TaskDoc, byId: Map<string, TaskDoc>): string | null {
  const top = ancestorsOf(task, byId)[0] ?? task;
  return top.productId ?? task.productId ?? null;
}

export const childrenOf = (taskId: string, tasks: TaskDoc[]) => tasks.filter((t) => t.parentId === taskId && !t.deleted);
