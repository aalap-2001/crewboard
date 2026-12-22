import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Plus } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { createTask } from "@/lib/firestore";
import { CHILD_TYPES, childrenOf, itemTypeOf } from "@/lib/items";
import { endPosition } from "@/lib/position";
import { ITEM_TYPE_LABELS, type ItemType, type TaskDoc } from "@/lib/types";
import { TypeBadge } from "@/components/ItemType";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui";
import { taskUrl } from "@/components/board/TaskCard";
import { useBoard } from "@/components/board/BoardContext";

/** What sits inside this item (features in an epic, tasks in a feature, ...), with a quick way to add more. */
export function ItemChildren({ task }: { task: TaskDoc }) {
  const { user } = useSignedIn();
  const { board, tasks, columns, columnsById, usersById } = useBoard();
  const toast = useToast();
  const type = itemTypeOf(task);
  const options = CHILD_TYPES[type];
  const kids = childrenOf(task.id, tasks).sort((a, b) => Number(a.done) - Number(b.done) || a.title.localeCompare(b.title));
  const [childType, setChildType] = useState<ItemType>(options[0] ?? "task");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  if (!options.length && !kids.length) return null;
  const doneCount = kids.filter((k) => k.done || columnsById.get(k.columnId)?.isDone).length;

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
        {kids.length > 0 && <span className="rounded-full bg-slate-200 px-2 text-xs font-medium text-slate-600">{doneCount} of {kids.length} done</span>}
      </h3>
      {kids.length > 0 && (
        <ul className="mb-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
          {kids.map((k) => {
            const done = k.done || !!columnsById.get(k.columnId)?.isDone;
            const who = k.assigneeIds.map((id) => usersById.get(id)?.displayName.split(" ")[0]).filter(Boolean).join(", ");
            return (
              <li key={k.id}>
                <Link to={taskUrl(board.id, k.id)} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
                  <TypeBadge type={itemTypeOf(k)} small />
                  <span className={clsx("min-w-0 flex-1 truncate font-medium", done ? "text-slate-500 line-through" : "text-slate-900")}>{k.title}</span>
                  {who && <span className="shrink-0 text-xs text-slate-500">{who}</span>}
                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{columnsById.get(k.columnId)?.name ?? ""}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {options.length > 0 && !task.deleted && (
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <select aria-label="What to add" value={childType} onChange={(e) => setChildType(e.target.value as ItemType)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
            {options.map((o) => <option key={o} value={o}>{ITEM_TYPE_LABELS[o]}</option>)}
          </select>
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
