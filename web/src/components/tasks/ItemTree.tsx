import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import { descendantsOf, isItemDone, itemTypeOf, ownersOf } from "@/lib/items";
import type { ColumnDoc, TaskDoc, UserDoc } from "@/lib/types";
import { TypeBadge } from "@/components/ItemType";
import { DueChip } from "@/components/chips";
import { PeopleColumns, PeopleHeadings } from "./PeopleColumns";

export interface TreeData {
  /** Children by parent id (childrenIndex). */
  index: Map<string, TaskDoc[]>;
  columns: Map<string, ColumnDoc>;
  usersById: Map<string, UserDoc>;
  /** Where a row links to. */
  href: (t: TaskDoc) => string;
  /** On a full-width page: "Assigned to" and "Owner" as their own columns, with headings. */
  peopleColumns?: boolean;
}

/** "3/8" with a thin bar. */
export function Progress({ done, total, className }: { done: number; total: number; className?: string }) {
  return (
    <span className={clsx("inline-flex shrink-0 items-center gap-2 text-xs tabular-nums text-slate-600", className)}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200" aria-hidden>
        <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </span>
      <span>{done}/{total}<span className="sr-only"> done</span></span>
    </span>
  );
}

/** One item as a row: type, title, progress of what's inside, owner, due date and status. */
export function ItemRowBody({ task, data, path }: { task: TaskDoc; data: TreeData; path?: string }) {
  const done = isItemDone(task, data.columns);
  const below = descendantsOf([task.id], data.index);
  const who = ownersOf(task).map((id) => data.usersById.get(id)?.displayName.split(" ")[0]).filter(Boolean).join(", ");
  const status = data.columns.get(task.columnId)?.name;
  return (
    <>
      <TypeBadge type={itemTypeOf(task)} small />
      {task.key && <span className="shrink-0 font-mono text-xs font-semibold text-slate-500">{task.key}</span>}
      <span className="min-w-0 flex-1 basis-40">
        <span className={clsx("block truncate text-sm font-medium", done ? "text-slate-500 line-through" : "text-slate-900")} title={task.title}>{task.title}</span>
        {path && <span className="block truncate text-xs text-slate-500">{path}</span>}
      </span>
      {below.length > 0 && <Progress done={below.filter((t) => isItemDone(t, data.columns)).length} total={below.length} className="hidden sm:inline-flex" />}
      {who && <span className={clsx("hidden max-w-[8rem] shrink-0 truncate text-xs text-slate-500 md:inline", data.peopleColumns && "lg:hidden")}>{who}</span>}
      {task.dueDate && !done && <span className="hidden shrink-0 md:inline"><DueChip dueDate={task.dueDate} done={done} /></span>}
      {status && <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{status}</span>}
      {data.peopleColumns && <span className="hidden shrink-0 pl-3 lg:block"><PeopleColumns assigneeIds={task.assigneeIds} ownerId={task.ownerId ?? task.createdBy} usersById={data.usersById} /></span>}
    </>
  );
}

function Node({ task, depth, openTo, data, seen }: { task: TaskDoc; depth: number; openTo: number; data: TreeData; seen: string[] }) {
  // `seen` guards against a loop in the data (an item that ends up above itself).
  const kids = (data.index.get(task.id) ?? []).filter((k) => !seen.includes(k.id));
  const [open, setOpen] = useState(depth < openTo);
  return (
    <li>
      <div className="flex items-center border-b border-slate-100 hover:bg-white/60" style={{ paddingLeft: `${depth * 1.25}rem` }}>
        {kids.length > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} what's inside ${task.title}`}
            onClick={() => setOpen(!open)}
            className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <ChevronRight className={clsx("h-4 w-4 transition-transform", open && "rotate-90")} aria-hidden />
          </button>
        ) : (
          <span className="ml-1 w-8 shrink-0" aria-hidden />
        )}
        <Link to={data.href(task)} className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pr-3">
          <ItemRowBody task={task} data={data} />
        </Link>
      </div>
      {open && kids.length > 0 && (
        <ul>{kids.map((k) => <Node key={k.id} task={k} depth={depth + 1} openTo={openTo} data={data} seen={[...seen, k.id]} />)}</ul>
      )}
    </li>
  );
}

/** Items with everything nested under them: epics, their features, tasks, stories and bugs. */
export function ItemTree({ roots, data, openTo = 1, label }: { roots: TaskDoc[]; data: TreeData; openTo?: number; label: string }) {
  return (
    <div className="overflow-hidden rounded-xl surface">
      {data.peopleColumns && <PeopleHeadings className="hidden pr-3 lg:flex" />}
      <ul aria-label={label}>
        {roots.map((t) => <Node key={t.id} task={t} depth={0} openTo={openTo} data={data} seen={[t.id]} />)}
      </ul>
    </div>
  );
}
