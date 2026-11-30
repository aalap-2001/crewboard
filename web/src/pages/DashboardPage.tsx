import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, CalendarClock, CheckSquare, ChevronLeft, ChevronRight, ExternalLink, ListTodo, UserX } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { addDaysISO, todayISO } from "@/lib/dates";
import { asUpdate, describeActivity, latestUpdate, recentActivity, startOfDay, watchActivityBetween, watchAllTasks, type Names, type TaskActivity } from "@/lib/dashboard";
import { watchAllBoards, watchColumns } from "@/lib/firestore";
import { relativeTime, formatDateTime } from "@/lib/format";
import { useUserName, useUsers } from "@/lib/users";
import type { ActivityDoc, BoardDoc, ColumnDoc, TaskDoc, UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { DueChip, LabelChip, PriorityIcon } from "@/components/chips";
import { Markdown } from "@/components/Markdown";
import { Modal } from "@/components/Modal";
import { taskUrl } from "@/components/board/TaskCard";
import { Alert, Spinner } from "@/components/ui";

type ListKey = "open" | "overdue" | "soon" | "unassigned";

const LIST_TITLES: Record<ListKey, string> = {
  open: "Open tasks",
  overdue: "Overdue",
  soon: "Due in the next 2 days",
  unassigned: "Open tasks with no owner",
};

// ---------- data ----------
function useColumns(boards: BoardDoc[]) {
  const [byBoard, setByBoard] = useState<Map<string, ColumnDoc[]>>(new Map());
  const key = boards.map((b) => b.id).sort().join(",");
  useEffect(() => {
    const unsubs = key
      ? key.split(",").map((id) =>
          watchColumns(id, (cols) => setByBoard((m) => new Map(m).set(id, cols)), () => undefined)
        )
      : [];
    return () => unsubs.forEach((u) => u());
  }, [key]);
  return useMemo(() => {
    const m = new Map<string, ColumnDoc>();
    byBoard.forEach((cols) => cols.forEach((c) => m.set(c.id, c)));
    return m;
  }, [byBoard]);
}

/** Latest activity for each task, refetched only when that task changes. */
function useLatestActivity(tasks: TaskDoc[]) {
  const [latest, setLatest] = useState<Map<string, ActivityDoc | null>>(new Map());
  const seen = useRef(new Map<string, number>());
  useEffect(() => {
    let alive = true;
    const stale = tasks.filter((t) => seen.current.get(t.id) !== (t.updatedAt?.toMillis() ?? 0));
    stale.forEach((t) => seen.current.set(t.id, t.updatedAt?.toMillis() ?? 0));
    if (!stale.length) return;
    void Promise.all(
      stale.map(async (t) => [t.id, await latestUpdate(t.id).catch(() => null)] as const)
    ).then((pairs) => {
      if (alive) setLatest((m) => { const n = new Map(m); pairs.forEach(([id, a]) => n.set(id, a)); return n; });
    });
    return () => {
      alive = false;
      // let a later run refetch anything this one didn't finish
      stale.forEach((t) => seen.current.delete(t.id));
    };
  }, [tasks]);
  return latest;
}


// ---------- page ----------
/** Everything the dashboard's pieces need to describe and open a task. */
interface Ctx {
  boardsById: Map<string, BoardDoc>;
  columns: Map<string, ColumnDoc>;
  latest: Map<string, ActivityDoc | null>;
  names: Names;
  open: (t: TaskDoc) => void;
}

const card = "rounded-xl bg-white ring-1 ring-slate-200";

export function DashboardPage() {
  const { users } = useUsers();
  const userName = useUserName();
  const [tasks, setTasks] = useState<TaskDoc[] | null>(null);
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [boardFilter, setBoardFilter] = useState("all");
  const [list, setList] = useState<ListKey | null>(null);
  const [preview, setPreview] = useState<TaskDoc | null>(null);

  useEffect(() => {
    const onErr = (e: { message: string }) => setError(errorMessage(e));
    const unsubs = [watchAllTasks(setTasks, onErr), watchAllBoards(setBoards, onErr)];
    return () => unsubs.forEach((u) => u());
  }, []);

  const columns = useColumns(boards);
  const boardsById = useMemo(() => new Map(boards.map((b) => [b.id, b])), [boards]);
  const tasksById = useMemo(() => new Map((tasks ?? []).map((t) => [t.id, t])), [tasks]);
  const names: Names = useMemo(() => {
    const labels = new Map(boards.flatMap((b) => b.labels.map((l) => [l.id, l.name] as const)));
    return {
      column: (id) => (id && columns.get(id)?.name) || "a deleted list",
      label: (id) => labels.get(id) ?? "a deleted label",
      user: userName,
    };
  }, [boards, columns, userName]);

  const today = todayISO();
  const soonLimit = addDaysISO(today, 2);

  const open = useMemo(
    () =>
      (tasks ?? [])
        .filter((t) => !t.deleted && !t.done && !columns.get(t.columnId)?.isDone)
        .filter((t) => boardsById.has(t.boardId) && (boardFilter === "all" || t.boardId === boardFilter))
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.title.localeCompare(b.title)),
    [tasks, boardsById, boardFilter, columns]
  );
  const latest = useLatestActivity(open);

  const lists: Record<ListKey, TaskDoc[]> = useMemo(
    () => ({
      open,
      overdue: open.filter((t) => t.dueDate && t.dueDate < today),
      soon: open.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= soonLimit),
      unassigned: open.filter((t) => t.assigneeIds.length === 0),
    }),
    [open, today, soonLimit]
  );

  if (error) return <Alert>The dashboard couldn't load: {error}</Alert>;
  if (!tasks || !users) return <Spinner />;

  const ctx: Ctx = { boardsById, columns, latest, names, open: setPreview };
  // With one board selected, only that board's members are listed.
  const selectedBoard = boardFilter === "all" ? null : boardsById.get(boardFilter);
  const people = users
    .filter((u) => u.active && (!selectedBoard || selectedBoard.memberIds.includes(u.uid)))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const tiles: { key: ListKey; label: string; icon: typeof ListTodo; tone: string }[] = [
    { key: "open", label: "Open tasks", icon: ListTodo, tone: "text-slate-900" },
    { key: "overdue", label: "Overdue", icon: AlertTriangle, tone: "text-red-600" },
    { key: "soon", label: "Due in 2 days", icon: CalendarClock, tone: "text-orange-600" },
    { key: "unassigned", label: "No owner", icon: UserX, tone: "text-slate-900" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <select
          aria-label="Board"
          value={boardFilter}
          onChange={(e) => setBoardFilter(e.target.value)}
          className="h-9 rounded-lg border-0 bg-white pl-3 pr-8 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500"
        >
          <option value="all">All boards</option>
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>

      {/* 1. The numbers. Click one to see the tasks. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <button key={t.key} onClick={() => setList(t.key)} className={clsx(card, "p-4 text-left transition hover:ring-brand-300")}>
            <span className="flex items-center gap-2 text-sm text-slate-500">
              <t.icon className="h-4 w-4" aria-hidden /> {t.label}
            </span>
            <span className={clsx("mt-1 block text-3xl font-bold tabular-nums", lists[t.key].length ? t.tone : "text-slate-300")}>
              {lists[t.key].length}
            </span>
          </button>
        ))}
      </div>

      {/* 2. Who's working, and where the work sits. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <UpdatesChart people={people} tasksById={tasksById} openTasks={open} boardFilter={boardFilter} ctx={ctx} />
        <StatusChart open={open} ctx={ctx} />
      </div>

      {/* 3. What's late. */}
      <section className={card} aria-labelledby="late-h">
        <h2 id="late-h" className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-semibold">
          Overdue deliverables
          <span className={clsx("rounded-full px-2 text-xs font-semibold", lists.overdue.length ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-500")}>
            {lists.overdue.length}
          </span>
        </h2>
        <TaskList tasks={lists.overdue} ctx={ctx} empty="Nothing is overdue." />
      </section>

      <Modal open={!!list} onClose={() => setList(null)} title={list ? `${LIST_TITLES[list]} (${lists[list].length})` : ""} size="lg">
        {list && (
          <TaskList
            tasks={lists[list]}
            ctx={{ ...ctx, open: (t) => { setList(null); setPreview(t); } }}
            empty="No tasks here."
          />
        )}
      </Modal>

      <TaskPreview
        task={preview ? tasksById.get(preview.id) ?? preview : null}
        board={preview ? boardsById.get(preview.boardId) : undefined}
        status={preview ? columns.get(preview.columnId)?.name ?? "—" : ""}
        names={names}
        usersById={new Map(users.map((u) => [u.uid, u]))}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

// ---------- a simple task list: title, where it is, who owns it, due date, last change ----------
function TaskList({ tasks, ctx, empty, flag }: { tasks: TaskDoc[]; ctx: Ctx; empty: string; flag?: (t: TaskDoc) => ReactNode }) {
  if (!tasks.length) return <p className="px-4 py-4 text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {tasks.map((t) => {
        const last = ctx.latest.get(t.id);
        const line = last ? describeActivity(last, ctx.names)[0] : null;
        return (
          <li key={t.id}>
            <button onClick={() => ctx.open(t)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900">{t.title}</span>
                  {flag?.(t)}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {ctx.boardsById.get(t.boardId)?.name} · {ctx.columns.get(t.columnId)?.name ?? "—"} ·{" "}
                  {t.assigneeIds.length ? t.assigneeIds.map(ctx.names.user).join(", ") : "No owner"}
                </span>
                <span className="block truncate text-xs text-slate-400">
                  {last
                    ? `Last update: ${line} — ${ctx.names.user(last.actorId)}, ${relativeTime(last.createdAt)}`
                    : last === null
                      ? "No comment or status update yet"
                      : "…"}
                </span>
              </span>
              <DueChip dueDate={t.dueDate} done={t.done} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------- updates per person, per day ----------
function dayLabel(iso: string) {
  return startOfDay(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function Bar({ value, max, tone }: { value: number; max: number; tone: string }) {
  return (
    <span className="h-2.5 rounded-full bg-slate-100">
      {value > 0 && <span className={clsx("block h-2.5 rounded-full", tone)} style={{ width: `${Math.max(4, (value / max) * 100)}%` }} />}
    </span>
  );
}

function UpdatesChart({
  people,
  tasksById,
  openTasks,
  boardFilter,
  ctx,
}: {
  people: UserDoc[];
  tasksById: Map<string, TaskDoc>;
  openTasks: TaskDoc[];
  boardFilter: string;
  ctx: Ctx;
}) {
  const today = todayISO();
  const [day, setDay] = useState(today);
  const [activity, setActivity] = useState<TaskActivity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<UserDoc | null>(null);

  useEffect(() => {
    setActivity(null);
    setError(null);
    return watchActivityBetween(startOfDay(day), startOfDay(addDaysISO(day, 1)), setActivity, (e) => setError(errorMessage(e)));
  }, [day]);

  const byPerson = useMemo(() => {
    const m = new Map<string, TaskActivity[]>();
    (activity ?? []).forEach((a) => {
      const t = tasksById.get(a.taskId);
      if (!t || (boardFilter !== "all" && t.boardId !== boardFilter)) return;
      const u = asUpdate(a);
      if (u) m.set(a.actorId, [...(m.get(a.actorId) ?? []), u]);
    });
    return m;
  }, [activity, tasksById, boardFilter]);

  const rows = people.map((u) => ({ user: u, count: byPerson.get(u.uid)?.length ?? 0 })).sort((a, b) => a.count - b.count || a.user.displayName.localeCompare(b.user.displayName));
  const max = Math.max(1, ...rows.map((r) => r.count));
  const idle = rows.filter((r) => r.count === 0).length;

  return (
    <section className={card} aria-labelledby="upd-h">
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 id="upd-h" className="font-semibold">Updates by person</h2>
          <p className="text-xs text-slate-500">Comments and status changes</p>
        </div>
        <div className="flex items-center gap-1 text-sm">
          <button aria-label="Previous day" onClick={() => setDay(addDaysISO(day, -1))} className="rounded p-1 text-slate-500 hover:bg-slate-100">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <label className="relative cursor-pointer rounded px-1.5 py-0.5 font-medium text-slate-700 hover:bg-slate-100">
            {day === today ? "Today" : dayLabel(day)}
            <input
              type="date"
              aria-label="Pick a day"
              value={day}
              max={today}
              onChange={(e) => e.target.value && e.target.value <= today && setDay(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
          <button aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDaysISO(day, 1))} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>
      <div className="px-4 py-3">
        {error ? (
          <Alert>Updates couldn't load: {error}</Alert>
        ) : !activity ? (
          <Spinner />
        ) : (
          <>
            <p className={clsx("mb-2 text-sm", idle ? "text-red-700" : "text-emerald-700")}>
              {idle ? `${idle} of ${rows.length} haven't commented or changed a task's status` : "Everyone posted at least one update"}
            </p>
            <ul>
              {rows.map((r) => (
                <li key={r.user.uid}>
                  <button
                    onClick={() => setSelected(r.user)}
                    className="grid w-full grid-cols-[minmax(6rem,9rem)_1fr_2rem] items-center gap-3 rounded-md px-1.5 py-1.5 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="truncate text-slate-800">{r.user.displayName}</span>
                    {r.count ? <Bar value={r.count} max={max} tone="bg-brand-500" /> : <span className="text-xs font-semibold text-red-600">No updates</span>}
                    <span className={clsx("text-right font-semibold tabular-nums", r.count ? "text-slate-800" : "text-red-600")}>{r.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <PersonModal
        user={selected}
        day={day}
        activity={selected ? byPerson.get(selected.uid) ?? [] : []}
        openTasks={selected ? openTasks.filter((t) => t.assigneeIds.includes(selected.uid)) : []}
        tasksById={tasksById}
        ctx={{ ...ctx, open: (t) => { setSelected(null); ctx.open(t); } }}
        onClose={() => setSelected(null)}
      />
    </section>
  );
}

function PersonModal({
  user,
  day,
  activity,
  openTasks,
  tasksById,
  ctx,
  onClose,
}: {
  user: UserDoc | null;
  day: string;
  activity: TaskActivity[];
  openTasks: TaskDoc[];
  tasksById: Map<string, TaskDoc>;
  ctx: Ctx;
  onClose: () => void;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, TaskActivity[]>();
    [...activity].reverse().forEach((a) => m.set(a.taskId, [...(m.get(a.taskId) ?? []), a]));
    return [...m.entries()];
  }, [activity]);
  const touched = new Set(activity.map((a) => a.taskId));
  const time = (a: ActivityDoc) => a.createdAt?.toDate().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) ?? "";

  return (
    <Modal open={!!user} onClose={onClose} title={user ? `${user.displayName} · ${dayLabel(day)}` : ""} size="lg">
      {user && (
        <div className="space-y-6">
          <section>
            <h3 className="mb-2 text-sm font-semibold">Comments and status changes ({activity.length})</h3>
            {groups.length === 0 ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">No comments or status changes on this day.</p>
            ) : (
              <ul className="space-y-2">
                {groups.map(([taskId, entries]) => {
                  const t = tasksById.get(taskId);
                  return (
                    <li key={taskId} className="rounded-lg bg-slate-50 px-3 py-2">
                      {t ? (
                        <button onClick={() => ctx.open(t)} className={clsx("text-left text-sm font-semibold text-slate-900 hover:underline", t.deleted && "line-through")}>
                          {t.title}
                        </button>
                      ) : (
                        <span className="text-sm font-semibold text-slate-500">A task that no longer exists</span>
                      )}
                      <ol className="mt-1 space-y-0.5">
                        {entries.flatMap((a) =>
                          describeActivity(a, ctx.names).map((line, i) => (
                            <li key={`${a.id}-${i}`} className="flex gap-2 text-sm text-slate-600">
                              <span className="w-16 shrink-0 text-xs leading-5 tabular-nums text-slate-400">{i === 0 ? time(a) : ""}</span>
                              <span className="min-w-0 break-words">{line}</span>
                            </li>
                          ))
                        )}
                      </ol>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section>
            <h3 className="mb-1 text-sm font-semibold">Their open tasks ({openTasks.length})</h3>
            <div className="-mx-4">
              <TaskList
                tasks={openTasks}
                ctx={ctx}
                empty="No open tasks assigned to them."
                flag={(t) =>
                  touched.has(t.id) ? null : (
                    <span className="shrink-0 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">Not updated</span>
                  )
                }
              />
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

// ---------- open tasks by status (list) ----------
function StatusChart({ open, ctx }: { open: TaskDoc[]; ctx: Ctx }) {
  const [selected, setSelected] = useState<string | null>(null);
  // Lists with the same name on different boards are added up ("In Review" everywhere).
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; tasks: TaskDoc[]; positions: number[] }>();
    open.forEach((t) => {
      const c = ctx.columns.get(t.columnId);
      const name = c?.name ?? "Unknown list";
      const key = name.trim().toLowerCase();
      const g = m.get(key) ?? { name, tasks: [], positions: [] };
      g.tasks.push(t);
      if (c) g.positions.push(c.position);
      m.set(key, g);
    });
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Infinity);
    return [...m.entries()].map(([key, g]) => ({ key, ...g, order: avg(g.positions) })).sort((a, b) => a.order - b.order);
  }, [open, ctx.columns]);
  const max = Math.max(1, ...groups.map((g) => g.tasks.length));
  const isReview = (name: string) => /review|qa|test|approval/i.test(name);
  const current = groups.find((g) => g.key === selected);

  return (
    <section className={card} aria-labelledby="st-h">
      <header className="border-b border-slate-100 px-4 py-3">
        <h2 id="st-h" className="font-semibold">Pending by status</h2>
      </header>
      <div className="px-4 py-3">
        {groups.length === 0 ? (
          <p className="text-sm text-slate-500">No open tasks.</p>
        ) : (
          <ul>
            {groups.map((g) => (
              <li key={g.key}>
                <button
                  onClick={() => setSelected(g.key)}
                  className="grid w-full grid-cols-[minmax(6rem,9rem)_1fr_2rem] items-center gap-3 rounded-md px-1.5 py-1.5 text-left text-sm hover:bg-slate-50"
                >
                  <span className={clsx("truncate", isReview(g.name) ? "font-semibold text-amber-700" : "text-slate-800")}>{g.name}</span>
                  <Bar value={g.tasks.length} max={max} tone={isReview(g.name) ? "bg-amber-500" : "bg-brand-500"} />
                  <span className="text-right font-semibold tabular-nums text-slate-800">{g.tasks.length}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Modal open={!!current} onClose={() => setSelected(null)} title={current ? `${current.name} (${current.tasks.length})` : ""} size="lg">
        {current && (
          <div className="-mx-6">
            <TaskList tasks={current.tasks} ctx={{ ...ctx, open: (t) => { setSelected(null); ctx.open(t); } }} empty="No tasks." />
          </div>
        )}
      </Modal>
    </section>
  );
}

function TaskPreview({
  task,
  board,
  status,
  names,
  usersById,
  onClose,
}: {
  task: TaskDoc | null;
  board?: BoardDoc;
  status: string;
  names: Names;
  usersById: Map<string, UserDoc>;
  onClose: () => void;
}) {
  const [activity, setActivity] = useState<ActivityDoc[] | null>(null);
  const taskId = task?.id;
  const updated = task?.updatedAt?.toMillis();
  useEffect(() => {
    setActivity(null);
    if (!taskId) return;
    let alive = true;
    recentActivity(taskId, 6).then((a) => alive && setActivity(a), () => alive && setActivity([]));
    return () => {
      alive = false;
    };
  }, [taskId, updated]);

  const labels = task && board ? task.labelIds.map((id) => board.labels.find((l) => l.id === id)).filter((l) => !!l) : [];
  const doneItems = task?.checklist.filter((c) => c.done).length ?? 0;
  const field = (label: string, value: ReactNode) => (
    <div className="grid grid-cols-[7rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 text-slate-800">{value}</dd>
    </div>
  );

  return (
    <Modal open={!!task} onClose={onClose} title={task?.title ?? ""} description={board ? `${board.name} · ${status}` : undefined} size="lg">
      {task && (
        <div className="space-y-5">
          <dl>
            {field("Priority", <PriorityIcon priority={task.priority} withLabel />)}
            {field("Due date", <DueChip dueDate={task.dueDate} done={task.done} />)}
            {field(
              "Owners",
              task.assigneeIds.length ? (
                <span className="flex flex-wrap gap-2">
                  {task.assigneeIds.map((id) => {
                    const u = usersById.get(id);
                    return (
                      <span key={id} className="inline-flex items-center gap-1.5">
                        <Avatar name={u?.displayName ?? "?"} url={u?.avatarUrl} seed={id} size="sm" /> {names.user(id)}
                      </span>
                    );
                  })}
                </span>
              ) : (
                <span className="text-slate-400">No owner</span>
              )
            )}
            {labels.length > 0 && field("Labels", <span className="flex flex-wrap gap-1.5">{labels.map((l) => <LabelChip key={l.id} label={l} />)}</span>)}
            {task.checklist.length > 0 && field("Checklist", `${doneItems} of ${task.checklist.length} done`)}
            {field("Last updated", `${formatDateTime(task.updatedAt)} · by ${names.user(task.updatedBy)}`)}
          </dl>

          {task.description.trim() && (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold">Description</h3>
              <div className="max-h-48 overflow-y-auto rounded-lg bg-slate-50 p-3 text-sm">
                <Markdown>{task.description}</Markdown>
              </div>
            </div>
          )}

          {task.checklist.length > 0 && (
            <ul className="space-y-1 text-sm">
              {task.checklist.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  <CheckSquare className={clsx("mt-0.5 h-4 w-4 shrink-0", c.done ? "text-emerald-600" : "text-slate-300")} aria-hidden />
                  <span className={clsx(c.done && "text-slate-400 line-through")}>{c.text}</span>
                </li>
              ))}
            </ul>
          )}

          <div>
            <h3 className="mb-1.5 text-sm font-semibold">Recent activity</h3>
            {!activity ? (
              <Spinner />
            ) : activity.length === 0 ? (
              <p className="text-sm text-slate-500">No activity recorded.</p>
            ) : (
              <ol className="space-y-2">
                {activity.map((a) => (
                  <li key={a.id} className="text-sm text-slate-600">
                    <span className="font-semibold text-slate-800">{names.user(a.actorId)}</span>{" "}
                    {describeActivity(a, names).join("; ")}
                    <span className="block text-xs text-slate-400">{relativeTime(a.createdAt)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex justify-end">
            <Link
              to={taskUrl(task.boardId, task.id)}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <ExternalLink className="h-4 w-4" aria-hidden /> Open in board
            </Link>
          </div>
        </div>
      )}
    </Modal>
  );
}
