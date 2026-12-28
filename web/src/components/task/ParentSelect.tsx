import { canHaveParent, parentCandidates, parentRequired } from "@/lib/items";
import type { ItemType, TaskDoc } from "@/lib/types";
import { ItemPicker } from "../ItemPicker";

/** "Goes under" for a ticket: the items its type may sit under (a feature under an epic, a story under a feature). Search by ID or name. */
export function WherePicker({ type, tasks, selfId, value, onChange, id }: { type: ItemType; tasks: TaskDoc[]; selfId?: string; value: string; onChange: (id: string) => void; id?: string }) {
  const items = canHaveParent(type) ? parentCandidates(type, tasks, selfId) : [];
  const required = parentRequired(type);
  return (
    <ItemPicker
      id={id}
      items={items}
      value={value}
      onChange={onChange}
      placeholder="Choose one"
      // A feature or story must stay under something, so "Nothing" can't be picked for those.
      emptyLabel={required ? undefined : "Nothing"}
      showType
    />
  );
}

/**
 * A task's "Mapped to": any epic, feature, story or bug, with the ones made for this board first. Search by ID or name.
 * Mapping is optional. The one it is mapped to now is always listed, even if it was archived or moved.
 */
export function MappedToPicker({ tasks, boardId, currentId, onChange, id }: { tasks: TaskDoc[]; boardId: string; currentId?: string | null; onChange: (id: string) => void; id?: string }) {
  const items = parentCandidates("task", tasks).filter((t) => !t.deleted || t.id === currentId);
  const forBoard = items.some((t) => t.forBoardId === boardId);
  return (
    <ItemPicker
      id={id}
      items={items}
      value={currentId ?? ""}
      onChange={onChange}
      placeholder="Not mapped"
      emptyLabel="Not mapped"
      showType
      groupOf={(t) => (t.forBoardId === boardId ? "Tickets for this board" : forBoard ? "Other tickets" : "Tickets")}
    />
  );
}
