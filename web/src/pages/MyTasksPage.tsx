import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, AtSign, CircleCheckBig, Plus, UserCheck } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchColumns, watchMyBoards, watchTasksFor } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { DUE_GROUP_LABELS, dueGroup, type DueGroup } from "@/lib/dates";
import { useUsers } from "@/lib/users";
import { itemTypeOf } from "@/lib/items";
import { ITEM_TYPES, ITEM_TYPE_LABELS, type BoardDoc, type ColumnDoc, type ItemType, type TaskDoc, type UserDoc } from "@/lib/types";
import { OwnerChip } from "@/components/Avatar";
import { DueChip, PriorityIcon } from "@/components/chips";
import { taskUrl } from "@/components/board/TaskCard";
import { Badge, Button, Spinner, StateMessage } from "@/components/ui";
import { TypeBadge } from "@/components/ItemType";
import { NewItemModal } from "@/components/tasks/NewItemModal";
import { MyUpdates } from "@/components/MyUpdates";
import { TicketsTab } from "@/components/tickets/TicketsTab";
import { PageHeader } from "@/components/PageHeader";

type Scope = "all" | "assigned" | "mentioned";
const ORDER: DueGroup[] = ["overdue", "today", "tomorrow", "week", "later", "none"];
const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 } as const;

/** Live columns (lists) for the boards that appear on the Tasks page. */
function useColumns(boardIds: string[]) {
  const [cols, setCols] = useState<Map<string, ColumnDoc>>(new Map());
  const key = [...boardIds].sort().join(",");
  useEffect(() => {
    const unsubs = key
      ? key.split(",").map((id) =>
          watchColumns(id, (list: ColumnDoc[]) => setCols((m) => { const n = new Map(m); list.forEach((c) => n.set(c.id, c)); return n; }), () => undefined)
        )
      : [];
    return () => unsubs.forEach((u) => u());
  }, [key]);
  return cols;
}

export function MyTasksPage() {
  const { user } = useSignedIn();
  const { byId } = useUsers();
  const [assigned, setAssigned] = useState<TaskDoc[] | null>(null);
  const [mentioned, setMentioned] = useState<TaskDoc[] | null>(null);
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [showDone, setShowDone] = useState(false);
  const [typeFilter, setTypeFilter] = useState<ItemType | "all">("all");
  const [creating, setCreating] = useState(false);
  // ?view=tickets (e.g. the "Back to tickets" link) opens that tab directly.
  const [params, setParams] = useSearchParams();
  const initial = params.get("view");
  const [view, setViewState] = useState<"tasks" | "updates" | "tickets">(initial === "updates" || initial === "tickets" ? initial : "tasks");
  const setView = (v: "tasks" | "updates" | "tickets") => {
    setViewState(v);
    setParams(v === "tasks" ? {} : { view: v }, { replace: true });
  };

  useEffect(() => {
    const onErr = (e: { message: string }) => setError(errorMessage(e));
    const unsubs = [
      watchTasksFor("assigneeIds", user.uid, setAssigned, onErr),
      watchTasksFor("mentionedUserIds", user.uid, setMentioned, onErr),
      watchMyBoards(user.uid, setBoards, onErr),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user.uid]);

  const boardName = useMemo(() => new Map(boards.map((b) => [b.id, b.name])), [boards]);

  const all = useMemo(() => {
    const m = new Map<string, { task: TaskDoc; isAssigned: boolean; isMentioned: boolean }>();
    for (const t of assigned ?? []) m.set(t.id, { task: t, isAssigned: true, isMentioned: false });
    for (const t of mentioned ?? []) {
      const cur = m.get(t.id);
      if (cur) cur.isMentioned = true;
      else m.set(t.id, { task: t, isAssigned: false, isMentioned: true });
    }
    // Only boards I can still open.
    return [...m.values()].filter((x) => boardName.has(x.task.boardId) && !x.task.deleted);
  }, [assigned, mentioned, boardName]);

  const columns = useColumns([...new Set(all.map((x) => x.task.boardId))]);
  const columnNames = useMemo(() => new Map([...columns].map(([id, c]) => [id, c.name])), [columns]);
  // A task counts as done if it was marked done or sits in a list marked "tasks here are done".
  const isDone = (t: TaskDoc) => t.done || !!columns.get(t.columnId)?.isDone;
  const inScope = (x: (typeof all)[number]) => scope === "all" || (scope === "assigned" ? x.isAssigned : x.isMentioned);

  // The switch shows only done tasks; off shows only open ones.
  const visible = all.filter((x) => inScope(x) && isDone(x.task) === showDone && (typeFilter === "all" || itemTypeOf(x.task) === typeFilter));
  const doneCount = all.filter((x) => isDone(x.task)).length;

  const groups = useMemo(() => {
    // Done tasks are listed together (most recently updated first) instead of by due date.
    if (showDone) {
      const list = [...visible].sort((a, b) => (b.task.updatedAt?.toMillis() ?? 0) - (a.task.updatedAt?.toMillis() ?? 0));
      return list.length ? [["none" as DueGroup, list] as const] : [];
    }
    const g = new Map<DueGroup, typeof visible>();
    for (const x of visible) {
      const key = dueGroup(x.task.dueDate);
      g.set(key, [...(g.get(key) ?? []), x]);
    }
    for (const list of g.values()) {
      list.sort((a, b) => (a.task.dueDate ?? "").localeCompare(b.task.dueDate ?? "") || PRIORITY_RANK[a.task.priority] - PRIORITY_RANK[b.task.priority]);
    }
    return ORDER.filter((k) => g.has(k)).map((k) => [k, g.get(k)!] as const);
  }, [visible, showDone]);

  const loading = !assigned || !mentioned;
  // One row of choices: open tasks (All / Assigned / Mentioned) or everything Done.
  const scopes: [Scope | "done", string, number][] = [
    ["all", "All", all.filter((x) => !isDone(x.task)).length],
    ["assigned", "Assigned to me", all.filter((x) => x.isAssigned && !isDone(x.task)).length],
    ["mentioned", "Mentioned me", all.filter((x) => x.isMentioned && !isDone(x.task)).length],
    ["done", "Done", doneCount],
  ];
  const current = showDone ? "done" : scope;

  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle="Epics, features, tasks, stories and bugs assigned to you or mentioning you, across your boards."
        className="mb-5"
        actions={<Button icon={Plus} onClick={() => setCreating(true)}>New task</Button>}
      />
      <NewItemModal open={creating} onClose={() => setCreating(false)} />

      <div role="tablist" aria-label="Tasks view" className="flex gap-5 border-b border-slate-200">
        {([["tasks", "Tasks"], ["updates", "Updates"], ["tickets", "Tickets"]] as const).map(([v, label]) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={clsx("-mb-px border-b-2 px-1 pb-2 text-sm font-semibold", view === v ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "tickets" ? (
        <div className="mt-5"><TicketsTab /></div>
      ) : view === "updates" ? (
        <div className="mt-5">
          {error ? (
            <StateMessage icon={AlertTriangle} tone="error" title="Tasks couldn't load" body={error} />
          ) : !assigned || !mentioned ? (
            <div className="grid place-items-center py-16"><Spinner /></div>
          ) : (
            <MyUpdates tasks={all.map((x) => x.task)} boardName={boardName} columnNames={columnNames} />
          )}
        </div>
      ) : (
      <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {scopes.map(([v, label, n]) => (
            <button
              key={v}
              aria-pressed={current === v}
              onClick={() => {
                if (v === "done") {
                  setShowDone(true);
                  setScope("all");
                } else {
                  setShowDone(false);
                  setScope(v);
                }
              }}
              className={clsx(
                "rounded-md px-3 py-1.5 text-sm font-semibold",
                current === v ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              )}
            >
              {label} <span className="ml-1 text-xs text-slate-400">{loading ? "" : n}</span>
            </button>
          ))}
        </div>
        <select aria-label="Show type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as ItemType | "all")} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700">
          <option value="all">All types</option>
          {ITEM_TYPES.map((t) => <option key={t} value={t}>{ITEM_TYPE_LABELS[t]}s</option>)}
        </select>
      </div>

      <div className="mt-4">
        {error ? (
          <StateMessage icon={AlertTriangle} tone="error" title="Tasks couldn't load" body={error} />
        ) : loading ? (
          <div className="grid place-items-center py-16"><Spinner /></div>
        ) : groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
            <StateMessage
              icon={CircleCheckBig}
              title={showDone ? "No done tasks" : all.length ? "Nothing open here" : "Nothing on your plate"}
              body={showDone ? "Tasks you finish will show up here." : all.length ? "You've finished everything in this view." : "Tasks you're assigned to or @mentioned in will show up here."}
              action={<Link to="/" className="text-sm font-semibold text-brand-600 dark:text-brand-400">Go to your boards</Link>}
            />
          </div>
        ) : (
          <div className="space-y-6">
            {groups.map(([key, list]) => (
              <section key={key} aria-labelledby={`g-${key}`}>
                <h2 id={`g-${key}`} className={clsx("mb-2 flex items-center gap-2 font-sans text-sm font-semibold", key === "overdue" && !showDone && "text-red-700 dark:text-red-400")}>
                  {showDone ? "Done" : DUE_GROUP_LABELS[key]} <span className="rounded-full bg-slate-200 px-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-400">{list.length}</span>
                </h2>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl surface dark:divide-slate-800 dark:bg-slate-900 dark:ring-slate-800">
                  {list.map(({ task: t, isAssigned, isMentioned }) => {
                    const people = t.assigneeIds.map((id) => byId.get(id)).filter((u): u is UserDoc => !!u);
                    return (
                      <li key={t.id} className={key === "overdue" && !isDone(t) ? "border-l-4 border-l-red-500" : "border-l-4 border-l-transparent"}>
                        <Link to={`${taskUrl(t.boardId, t.id)}?from=my-tasks`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <PriorityIcon priority={t.priority} />
                          {itemTypeOf(t) !== "task" && <TypeBadge type={itemTypeOf(t)} small />}
                          <span className="min-w-0 flex-1 basis-56">
                            <span className={clsx("block truncate text-sm font-semibold", isDone(t) ? "text-slate-500 line-through" : "text-slate-900 dark:text-slate-100")}>{t.title}</span>
                            <span className="block truncate text-xs text-slate-600">
                              {boardName.get(t.boardId)}{columnNames.get(t.columnId) ? ` · ${columnNames.get(t.columnId)}` : ""}
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            {isAssigned && <Badge tone="brand"><UserCheck className="mr-1 h-3 w-3" aria-hidden />Assigned</Badge>}
                            {isMentioned && <Badge><AtSign className="mr-1 h-3 w-3" aria-hidden />Mentioned</Badge>}
                          </span>
                          <DueChip dueDate={t.dueDate} done={isDone(t)} />
                          {people.length > 0 && <OwnerChip people={people} />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      </>
      )}
    </>
  );
}
