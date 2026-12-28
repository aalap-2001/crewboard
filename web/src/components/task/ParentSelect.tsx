import { canHaveParent, itemTypeOf, parentCandidates, parentRequired } from "@/lib/items";
import { ITEM_TYPE_LABELS, type ItemType, type TaskDoc } from "@/lib/types";

const optionText = (t: TaskDoc) => `${t.key ? `${t.key} · ` : ""}${ITEM_TYPE_LABELS[itemTypeOf(t)]}: ${t.title}`;

/** Options for a ticket's "Goes under": the items this type may sit under (a feature under an epic, a story under a feature). */
export function WhereOptions({ type, tasks, selfId }: { type: ItemType; tasks: TaskDoc[]; selfId?: string }) {
  const items = canHaveParent(type) ? parentCandidates(type, tasks, selfId) : [];
  return (
    <>
      {/* A feature or story must stay under something, so "Nothing" can't be picked for those. */}
      <option value="" disabled={parentRequired(type)}>{parentRequired(type) ? "Choose one" : "Nothing"}</option>
      {items.map((t) => <option key={t.id} value={t.id}>{optionText(t)}</option>)}
    </>
  );
}

/**
 * Options for a task's "Mapped to": any epic, feature, story or bug, with the ones made for this board first.
 * Mapping is optional. The one it is mapped to now is always listed, even if it was archived or moved.
 */
export function MappedToOptions({ tasks, boardId, currentId }: { tasks: TaskDoc[]; boardId: string; currentId?: string | null }) {
  const tickets = parentCandidates("task", tasks).filter((t) => !t.deleted || t.id === currentId);
  const forBoard = tickets.filter((t) => t.forBoardId === boardId);
  const others = tickets.filter((t) => t.forBoardId !== boardId);
  const list = (items: TaskDoc[]) => items.map((t) => <option key={t.id} value={t.id}>{optionText(t)}</option>);
  return (
    <>
      <option value="">Not mapped</option>
      {forBoard.length > 0 && <optgroup label="Tickets for this board">{list(forBoard)}</optgroup>}
      {others.length > 0 && <optgroup label={forBoard.length ? "Other tickets" : "Tickets"}>{list(others)}</optgroup>}
    </>
  );
}
