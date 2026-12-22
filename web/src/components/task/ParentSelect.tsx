import { canHaveParent, itemTypeOf, parentCandidates, parentRequired } from "@/lib/items";
import { ITEM_TYPE_LABELS, type ItemType, type TaskDoc } from "@/lib/types";

/** The "Goes under" choice is one value: an item's id, or "" for nothing. */
export const parseWhere = (v: string) => ({ parentId: v || null });
export const whereOf = (t: Pick<TaskDoc, "parentId">) => t.parentId ?? "";

/** Options for "Goes under": the items this type may sit under. */
export function WhereOptions({ type, tasks, selfId }: { type: ItemType; tasks: TaskDoc[]; selfId?: string }) {
  const items = canHaveParent(type) ? parentCandidates(type, tasks, selfId) : [];
  return (
    <>
      {/* A feature, task or story must stay under something, so "Nothing" can't be picked for those. */}
      <option value="" disabled={parentRequired(type)}>{parentRequired(type) ? "Choose one" : "Nothing"}</option>
      {items.length > 0 && <optgroup label="Items on this board">{items.map((t) => <option key={t.id} value={t.id}>{ITEM_TYPE_LABELS[itemTypeOf(t)]}: {t.title}</option>)}</optgroup>}
    </>
  );
}
