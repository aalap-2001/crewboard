import { Link } from "react-router-dom";
import clsx from "clsx";
import { Check, Lock, X } from "lucide-react";
import { MAX_DEPENDENCIES, dependentsOf, wouldLoop } from "@/lib/dependencies";
import { isItemDone } from "@/lib/items";
import type { TaskDoc } from "@/lib/types";
import { InlineSelect } from "@/components/ui";
import { useBoard } from "@/components/board/BoardContext";
import { useTaskUpdate } from "./useTaskUpdate";

/** "Depends on": the tasks that must be finished before this one, picked from the same board. */
export function TaskDependencies({ task }: { task: TaskDoc }) {
  const { boardTasks, tasksById, columnsById, itemHref } = useBoard();
  const save = useTaskUpdate(task.id);
  const current = task.dependsOn ?? [];
  const blockedBy = current.map((id) => tasksById.get(id)).filter((t): t is TaskDoc => !!t);
  const missing = current.length - blockedBy.length;
  const blocks = dependentsOf(task.id, boardTasks);
  const options = boardTasks
    .filter((t) => t.id !== task.id && !t.deleted && !current.includes(t.id) && !wouldLoop(task.id, t.id, tasksById))
    .sort((a, b) => a.title.localeCompare(b.title));
  const set = (next: string[]) => void save({ dependsOn: next });
  const full = current.length >= MAX_DEPENDENCIES;

  return (
    <div className="min-w-0 space-y-1.5">
      {blockedBy.map((t) => {
        const done = isItemDone(t, columnsById);
        return (
          <div key={t.id} className="flex min-w-0 items-center gap-1.5 rounded-lg bg-slate-50 py-1 pl-2 pr-1 text-sm ring-1 ring-inset ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
            {done ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Done" /> : <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Not done yet" />}
            <Link to={itemHref(t.id)} className={clsx("min-w-0 flex-1 truncate font-medium hover:text-brand-700", done && "text-slate-500 line-through")} title={t.title}>{t.title}</Link>
            <button type="button" onClick={() => set(current.filter((id) => id !== t.id))} aria-label={`Remove dependency on ${t.title}`} className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        );
      })}
      {missing > 0 && (
        <button type="button" className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => set(current.filter((id) => tasksById.has(id)))}>
          Clear {missing} removed {missing === 1 ? "task" : "tasks"}
        </button>
      )}
      {full ? (
        <p className="text-xs text-slate-500">At most {MAX_DEPENDENCIES} dependencies.</p>
      ) : (
        <InlineSelect aria-label="Add a dependency" value="" onChange={(e) => e.target.value && set([...current, e.target.value])}>
          <option value="">{current.length ? "Add another…" : "Add a task this waits on…"}</option>
          {options.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </InlineSelect>
      )}
      {blocks.length > 0 && (
        <p className="text-xs text-slate-500">
          Blocks{" "}
          {blocks.map((t, i) => (
            <span key={t.id}>
              {i > 0 && ", "}
              <Link to={itemHref(t.id)} className="font-semibold text-slate-700 hover:text-brand-700">{t.title}</Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
