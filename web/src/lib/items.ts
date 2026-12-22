import type { ItemType, TaskDoc } from "./types";

export const itemTypeOf = (t: Pick<TaskDoc, "itemType">): ItemType => t.itemType ?? "task";

/** What an item of this type can sit under: nothing, one type of item, or (bugs) anything. */
const PARENT_RULE: Record<ItemType, ItemType | "any" | null> = { epic: null, feature: "epic", task: "feature", story: "task", bug: "any" };

/** What can be added inside an item of this type. */
export const CHILD_TYPES: Record<ItemType, ItemType[]> = {
  epic: ["feature", "bug"],
  feature: ["task", "bug"],
  task: ["story", "bug"],
  story: ["bug"],
  bug: [],
};

export const parentRuleOf = (type: ItemType) => PARENT_RULE[type];
export const canHaveParent = (type: ItemType) => PARENT_RULE[type] !== null;
/** New features, tasks and stories must be put under something. Epics and bugs don't have to be. */
export const parentRequired = (type: ItemType) => type === "feature" || type === "task" || type === "story";

export function isValidParent(type: ItemType, parent: Pick<TaskDoc, "itemType">) {
  const rule = PARENT_RULE[type];
  return rule === "any" || (rule !== null && itemTypeOf(parent) === rule);
}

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

export const childrenOf = (taskId: string, tasks: TaskDoc[]) => tasks.filter((t) => t.parentId === taskId && !t.deleted);
