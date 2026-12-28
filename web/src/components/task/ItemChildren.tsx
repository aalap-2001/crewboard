import { useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { createTask } from "@/lib/firestore";
import { CHILD_TYPES, childrenIndex, descendantsOf, isItemDone, itemTypeOf } from "@/lib/items";
import { endPosition } from "@/lib/position";
import { ITEM_TYPE_LABELS, type ItemType, type TaskDoc } from "@/lib/types";
import { ItemTree } from "@/components/tasks/ItemTree";
import { useToast } from "@/components/Toast";
import { Button, InlineSelect } from "@/components/ui";
import { useBoard } from "@/components/board/BoardContext";

/** What sits inside this item (features in an epic, tasks in a feature, ...), with a quick way to add more. */
export function ItemChildren({ task, expand }: { task: TaskDoc; expand?: boolean }) {
  const { user, profile, role } = useSignedIn();
  const { board, tasks, columns, columnsById, usersById, itemHref } = useBoard();
  const toast = useToast();
  const type = itemTypeOf(task);
  // Epics, features and stories only where an admin allows it. Tasks and bugs are open to everyone.
  const options = CHILD_TYPES[type].filter((t) => t === "task" || t === "bug" || role === "admin" || !!profile.canCreate?.[t as "epic" | "feature" | "story"]);
  const index = useMemo(() => childrenIndex(tasks), [tasks]);
  const kids = index.get(task.id) ?? [];
  const [childType, setChildType] = useState<ItemType>(options[0] ?? "bug");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  if (!options.length && !kids.length) return null;
  const below = descendantsOf([task.id], index);
  const doneCount = below.filter((k) => isItemDone(k, columnsById)).length;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t || task.deleted) return;
    // New items start in the board's "To Do" list (else its first open list).
    const col = columns.find((c) => /^to ?do$/i.test(c.name.trim())) ?? columns.find((c) => !c.isDone) ?? columns[0];
    if (!col) return;
    setBusy(true);
    try {
      await createTask(user.uid, {
        board,
        columnId: col.id,
        columnIsDone: col.isDone,
        position: endPosition(tasks.filter((x) => x.columnId === col.id).map((x) => x.position)),
        title: t,
        itemType: childType,
        parentId: task.id,
        parentTitle: task.title,
        // Inside a ticket: the same product and board.
        productId: task.productId ?? null,
        forBoardId: task.forBoardId ?? null,
      });
      setTitle("");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Inside this item">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
        Inside this {ITEM_TYPE_LABELS[type].toLowerCase()}
        {kids.length > 0 && <span className="rounded-full bg-slate-200 px-2 text-xs font-medium text-slate-600">{doneCount} of {below.length} done</span>}
      </h3>
      {kids.length > 0 && (
        <div className="mb-3">
          <ItemTree label={`Inside ${task.title}`} roots={kids} openTo={expand ? 2 : 0} data={{ index, columns: columnsById, usersById, href: (t) => itemHref(t.id) }} />
        </div>
      )}
      {options.length > 0 && !task.deleted && (
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <InlineSelect aria-label="What to add" className="w-32 shrink-0" value={childType} onChange={(e) => setChildType(e.target.value as ItemType)}>
            {options.map((o) => <option key={o} value={o}>{ITEM_TYPE_LABELS[o]}</option>)}
          </InlineSelect>
          <input
            aria-label="Title"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Add a ${ITEM_TYPE_LABELS[childType].toLowerCase()}…`}
            className="h-9 min-w-0 flex-1 basis-48 rounded-lg border border-slate-300 px-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
          />
          <Button type="submit" size="sm" variant="secondary" icon={Plus} loading={busy} disabled={!title.trim()}>Add</Button>
        </form>
      )}
    </section>
  );
}
