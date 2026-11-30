import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, BarChart3, CalendarClock, CheckSquare, ChevronLeft, ChevronRight, ExternalLink, ListTodo, UserX, Zap } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { addDaysISO, todayISO } from "@/lib/dates";
import { describeActivity, latestActivity, recentActivity, startOfDay, watchActivityBetween, watchAllTasks, type Names, type TaskActivity } from "@/lib/dashboard";
import { watchAllBoards, watchColumns } from "@/lib/firestore";
import { relativeTime, formatDateTime } from "@/lib/format";
import { useUserName, useUsers } from "@/lib/users";
import type { ActivityDoc, BoardDoc, ColumnDoc, TaskDoc, UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { DueChip, LabelChip, PriorityIcon } from "@/components/chips";
import { Markdown } from "@/components/Markdown";
import { Modal } from "@/components/Modal";
import { taskUrl } from "@/components/board/TaskCard";
import { Alert, Badge, Spinner } from "@/components/ui";

type TileKey = "overdue" | "soon" | "open" | "unassigned";

const TILE_TITLES: Record<TileKey, string> = {
  overdue: "Overdue deliverables",
  soon: "Due in the next 2 days",
  open: "All open tasks",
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
      stale.map(async (t) => [t.id, await latestActivity(t.id).catch(() => null)] as const)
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

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// ---------- page ----------
export function DashboardPage() {
  const { users } = useUsers();
  const userName = useUserName();
  const [tasks, setTasks] = useState<TaskDoc[] | null>(null);
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  const [today, setToday] = useState<TaskActivity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [boardFilter, setBoardFilter] = useState("all");
  const [tile, setTile] = useState<TileKey>("overdue");
  const [preview, setPreview] = useState<TaskDoc | null>(null);

  useEffect(() => {
    const onErr = (e: { message: string }) => setError(errorMessage(e));
    const unsubs = [watchAllTasks(setTasks, onErr), watchAllBoards(setBoards, onErr), watchActivityBetween(startOfToday(), null, setToday, onErr)];
    return () => unsubs.forEach((u) => u());
  }, []);

  const columns = useColumns(boards);
  const boardsById = useMemo(() => new Map(boards.map((b) => [b.id, b])), [boards]);
  const names: Names = useMemo(() => {
    const labels = new Map(boards.flatMap((b) => b.labels.map((l) => [l.id, l.name] as const)));
    return {
      column: (id) => (id && columns.get(id)?.name) || "a deleted list",
      label: (id) => labels.get(id) ?? "a deleted label",
      user: userName,
    };
  }, [boards, columns, userName]);

  const todayISOValue = todayISO();
  const soonLimit = addDaysISO(todayISOValue, 2);
  const isOpen = (t: TaskDoc) => !t.done && !columns.get(t.columnId)?.isDone;

  const open = useMemo(
    () =>
      (tasks ?? [])
        .filter((t) => !t.deleted && boardsById.has(t.boardId) && (boardFilter === "all" || t.boardId === boardFilter))
        .filter(isOpen)
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.title.localeCompare(b.title)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, boardsById, boardFilter, columns]
  );
  const latest = useLatestActivity(open);

  const lists: Record<TileKey, TaskDoc[]> = useMemo(
    () => ({
      overdue: open.filter((t) => t.dueDate && t.dueDate < todayISOValue),
      soon: open.filter((t) => t.dueDate && t.dueDate >= todayISOValue && t.dueDate <= soonLimit),
      open,
      unassigned: open.filter((t) => t.assigneeIds.length === 0),
    }),
    [open, todayISOValue, soonLimit]
  );

  const updatesToday = useMemo(() => {
    const m = new Map<string, number>();
    today.forEach((a) => m.set(a.actorId, (m.get(a.actorId) ?? 0) + 1));
    return m;
  }, [today]);

  const people = useMemo(() => {
    const active = (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName));
    return active.map((u) => {
      const mine = open.filter((t) => t.assigneeIds.includes(u.uid));
      return { user: u, tasks: mine, overdue: mine.filter((t) => t.dueDate && t.dueDate < todayISOValue).length, updates: updatesToday.get(u.uid) ?? 0 };
    });
  }, [users, open, updatesToday, todayISOValue]);

  if (error) return <Alert>The dashboard couldn't load: {error}</Alert>;
  if (!tasks || !users) return <Spinner />;

  const tiles: { key: TileKey | null; label: string; value: number; icon: typeof ListTodo; tone: string }[] = [
    { key: "open", label: "Open tasks", value: lists.open.length, icon: ListTodo, tone: "text-brand-700 bg-brand-50" },
    { key: "overdue", label: "Overdue", value: lists.overdue.length, icon: AlertTriangle, tone: "text-red-700 bg-red-50" },
    { key: "soon", label: "Due in 2 days", value: lists.soon.length, icon: CalendarClock, tone: "text-orange-700 bg-orange-50" },
    { key: "unassigned", label: "No owner", value: lists.unassigned.length, icon: UserX, tone: "text-slate-700 bg-slate-100" },
    { key: null, label: "Updates today", value: today.length, icon: Zap, tone: "text-emerald-700 bg-emerald-50" },
  ];

  const row = (t: TaskDoc, showOwners: boolean) => (
    <TaskRow
      key={t.id}
      task={t}
      board={boardsById.get(t.boardId)}
      status={columns.get(t.columnId)?.name ?? "—"}
      latest={latest.get(t.id)}
      names={names}
      showOwners={showOwners}
      onOpen={() => setPreview(t)}
    />
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">Where every task stands, who's working on what, and what's late. Only admins can see this page.</p>
        </div>
        <label className="text-sm">
          <span className="sr-only">Board</span>
          <select
            value={boardFilter}
            onChange={(e) => setBoardFilter(e.target.value)}
            className="h-9 rounded-lg border-0 bg-white pl-3 pr-8 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500"
          >
            <option value="all">All boards</option>
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => {
          const selected = t.key === tile;
          const body = (
            <>
              <span className={clsx("grid h-9 w-9 place-items-center rounded-lg", t.tone)}><t.icon className="h-5 w-5" aria-hidden /></span>
              <span className="mt-3 block text-2xl font-bold tabular-nums text-slate-900">{t.value}</span>
              <span className="block text-sm text-slate-600">{t.label}</span>
            </>
          );
          return t.key ? (
            <button
              key={t.label}
              onClick={() => setTile(t.key!)}
              aria-pressed={selected}
              className={clsx(
                "rounded-xl bg-white p-4 text-left shadow-sm ring-1 transition hover:ring-brand-300",
                selected ? "ring-2 ring-brand-500" : "ring-slate-200"
              )}
            >
              {body}
            </button>
          ) : (
            <div key={t.label} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200" title="Changes made to tasks since midnight, by everyone">
              {body}
            </div>
          );
        })}
      </div>

      {/* Selected list (Overdue deliverables by default) */}
      <section aria-labelledby="list-h" className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 id="list-h" className="font-semibold">
            {TILE_TITLES[tile]} <span className="font-normal text-slate-500">({lists[tile].length})</span>
          </h2>
        </header>
        <TaskTable empty={tile === "overdue" ? "Nothing is overdue." : "No tasks here."} showOwners>
          {lists[tile].map((t) => row(t, true))}
        </TaskTable>
      </section>

      {/* Open tasks by status (list / column) */}
      <StatusChart open={open} columns={columns} boardsById={boardsById} names={names} onOpenTask={setPreview} />

      {/* Per person */}
      <section aria-labelledby="people-h" className="space-y-4">
        <div>
          <h2 id="people-h" className="text-lg font-semibold">By person</h2>
          <p className="text-sm text-slate-600">Each person's open tasks and the last change made to each one.</p>
        </div>
        <UpdatesChart
          people={people.map((p) => p.user)}
          tasksById={new Map(tasks.map((t) => [t.id, t]))}
          openTasks={open}
          boardFilter={boardFilter}
          boardsById={boardsById}
          names={names}
          onOpenTask={setPreview}
        />
        {people.map((p) => (
          <PersonSection key={p.user.uid} user={p.user} openCount={p.tasks.length} overdue={p.overdue} updates={p.updates}>
            <TaskTable empty="No open tasks." showOwners={false}>
              {p.tasks.map((t) => row(t, false))}
            </TaskTable>
          </PersonSection>
        ))}
        {lists.unassigned.length > 0 && (
          <PersonSection openCount={lists.unassigned.length} overdue={lists.unassigned.filter((t) => t.dueDate && t.dueDate < todayISOValue).length}>
            <TaskTable empty="" showOwners={false}>
              {lists.unassigned.map((t) => row(t, false))}
            </TaskTable>
          </PersonSection>
        )}
      </section>

      <TaskPreview
        task={preview ? tasks.find((t) => t.id === preview.id) ?? preview : null}
        board={preview ? boardsById.get(preview.boardId) : undefined}
        status={preview ? columns.get(preview.columnId)?.name ?? "—" : ""}
        names={names}
        usersById={new Map((users ?? []).map((u) => [u.uid, u]))}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

// ---------- pieces ----------
function PersonSection({
  user,
  openCount,
  overdue,
  updates,
  children,
}: {
  user?: UserDoc;
  openCount: number;
  overdue: number;
  updates?: number;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        {user ? (
          <Avatar name={user.displayName} url={user.avatarUrl} seed={user.uid} />
        ) : (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><UserX className="h-4 w-4" aria-hidden /></span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">{user ? user.displayName : "No owner"}</p>
          {user && <p className="truncate text-xs text-slate-500">{user.email}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="neutral">{openCount} open</Badge>
          {overdue > 0 && <span className="inline-flex items-center rounded-md bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{overdue} overdue</span>}
          {updates !== undefined && <Badge tone={updates ? "success" : "muted"}>{updates} update{updates === 1 ? "" : "s"} today</Badge>}
        </div>
      </header>
      {children}
    </div>
  );
}

function TaskTable({ children, empty, showOwners }: { children: ReactNode[]; empty: string; showOwners: boolean }) {
  if (!children.length) return <p className="px-4 py-4 text-sm text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-100">
            <th className="px-4 py-2 font-semibold">Task</th>
            <th className="px-3 py-2 font-semibold">Status</th>
            {showOwners && <th className="px-3 py-2 font-semibold">Owners</th>}
            <th className="px-3 py-2 font-semibold">Due</th>
            <th className="px-4 py-2 font-semibold">Last update</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function TaskRow({
  task,
  board,
  status,
  latest,
  names,
  showOwners,
  onOpen,
}: {
  task: TaskDoc;
  board?: BoardDoc;
  status: string;
  latest: ActivityDoc | null | undefined;
  names: Names;
  showOwners: boolean;
  onOpen: () => void;
}) {
  const lines = latest ? describeActivity(latest, names) : [];
  return (
    <tr className="cursor-pointer align-top hover:bg-slate-50" onClick={onOpen}>
      <td className="px-4 py-2.5">
        <button onClick={(e) => { e.stopPropagation(); onOpen(); }} className="text-left font-semibold text-slate-900 hover:underline">
          {task.title}
        </button>
        <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
          {board?.name ?? "—"} <PriorityIcon priority={task.priority} />
        </p>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">{status}</td>
      {showOwners && (
        <td className="px-3 py-2.5 text-slate-700">{task.assigneeIds.length ? task.assigneeIds.map(names.user).join(", ") : <span className="text-slate-400">No owner</span>}</td>
      )}
      <td className="whitespace-nowrap px-3 py-2.5"><DueChip dueDate={task.dueDate} done={task.done} /></td>
      <td className="px-4 py-2.5 text-slate-600">
        {latest === undefined ? (
          <span className="text-slate-400">…</span>
        ) : latest ? (
          <>
            <p className="line-clamp-2">{lines[0]}{lines.length > 1 ? ` (+${lines.length - 1} more)` : ""}</p>
            <p className="text-xs text-slate-400" title={formatDateTime(latest.createdAt)}>
              {names.user(latest.actorId)} · {relativeTime(latest.createdAt)}
            </p>
          </>
        ) : (
          <p className="text-xs text-slate-400" title={formatDateTime(task.updatedAt)}>
            {names.user(task.updatedBy)} · {relativeTime(task.updatedAt)}
          </p>
        )}
      </td>
    </tr>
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

// ---------- updates per person, per day ----------
function dayLabel(iso: string) {
  return startOfDay(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

function UpdatesChart({
  people,
  tasksById,
  openTasks,
  boardFilter,
  boardsById,
  names,
  onOpenTask,
}: {
  people: UserDoc[];
  tasksById: Map<string, TaskDoc>;
  openTasks: TaskDoc[];
  boardFilter: string;
  boardsById: Map<string, BoardDoc>;
  names: Names;
  onOpenTask: (t: TaskDoc) => void;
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

  // Only count work on tasks of the selected board(s).
  const inScope = useMemo(
    () => (activity ?? []).filter((a) => {
      const t = tasksById.get(a.taskId);
      return !!t && (boardFilter === "all" || t.boardId === boardFilter);
    }),
    [activity, tasksById, boardFilter]
  );
  const byPerson = useMemo(() => {
    const m = new Map<string, TaskActivity[]>();
    inScope.forEach((a) => m.set(a.actorId, [...(m.get(a.actorId) ?? []), a]));
    return m;
  }, [inScope]);

  const rows = people.map((u) => ({ user: u, count: byPerson.get(u.uid)?.length ?? 0 }));
  const max = Math.max(1, ...rows.map((r) => r.count));
  const idle = rows.filter((r) => r.count === 0);

  return (
    <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        <BarChart3 className="h-5 w-5 text-brand-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Task updates per person</h3>
          <p className="text-xs text-slate-500">Click a bar to see what they updated that day and which of their tasks weren't touched.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Previous day" onClick={() => setDay(addDaysISO(day, -1))} className="rounded-md p-1.5 text-slate-500 ring-1 ring-slate-300 hover:bg-slate-50">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            aria-label="Day"
            value={day}
            max={today}
            onChange={(e) => e.target.value && e.target.value <= today && setDay(e.target.value)}
            className="h-8 rounded-lg border-0 px-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500"
          />
          <button type="button" aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDaysISO(day, 1))} className="rounded-md p-1.5 text-slate-500 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="px-4 py-4">
        {error ? (
          <Alert>Updates couldn't load: {error}</Alert>
        ) : !activity ? (
          <Spinner />
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-600">
              <strong className="font-semibold text-slate-800">{dayLabel(day)}</strong>:{" "}
              {idle.length === 0 ? (
                "everyone updated at least one task."
              ) : (
                <span className="text-red-700">
                  {idle.length} of {rows.length} {idle.length === 1 ? "person" : "people"} made no task updates
                </span>
              )}
            </p>
            <ul className="space-y-1.5">
              {rows.map((r) => (
                <li key={r.user.uid}>
                  <button
                    type="button"
                    onClick={() => setSelected(r.user)}
                    className="grid w-full grid-cols-[minmax(7rem,11rem)_1fr_3.5rem] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50"
                    aria-label={`${r.user.displayName}: ${r.count} update${r.count === 1 ? "" : "s"}. Show details`}
                  >
                    <span className="truncate text-sm font-medium text-slate-800">{r.user.displayName}</span>
                    <span className="h-5 rounded bg-slate-100">
                      {r.count > 0 ? (
                        <span className="block h-5 rounded bg-brand-500" style={{ width: `${Math.max(4, (r.count / max) * 100)}%` }} />
                      ) : (
                        <span className="flex h-5 items-center rounded bg-red-50 px-2 text-[11px] font-semibold text-red-700 ring-1 ring-inset ring-red-200">No updates</span>
                      )}
                    </span>
                    <span className={clsx("text-right text-sm font-semibold tabular-nums", r.count ? "text-slate-800" : "text-red-700")}>{r.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <PersonDayModal
        user={selected}
        day={day}
        activity={selected ? byPerson.get(selected.uid) ?? [] : []}
        openTasks={selected ? openTasks.filter((t) => t.assigneeIds.includes(selected.uid)) : []}
        tasksById={tasksById}
        boardsById={boardsById}
        names={names}
        onClose={() => setSelected(null)}
        onOpenTask={(t) => {
          setSelected(null);
          onOpenTask(t);
        }}
      />
    </div>
  );
}

function PersonDayModal({
  user,
  day,
  activity,
  openTasks,
  tasksById,
  boardsById,
  names,
  onClose,
  onOpenTask,
}: {
  user: UserDoc | null;
  day: string;
  activity: TaskActivity[];
  openTasks: TaskDoc[];
  tasksById: Map<string, TaskDoc>;
  boardsById: Map<string, BoardDoc>;
  names: Names;
  onClose: () => void;
  onOpenTask: (t: TaskDoc) => void;
}) {
  // Oldest first, grouped by task.
  const groups = useMemo(() => {
    const m = new Map<string, TaskActivity[]>();
    [...activity].reverse().forEach((a) => m.set(a.taskId, [...(m.get(a.taskId) ?? []), a]));
    return [...m.entries()];
  }, [activity]);
  const touched = new Set(activity.map((a) => a.taskId));
  const untouched = openTasks.filter((t) => !touched.has(t.id));
  const time = (a: ActivityDoc) => a.createdAt?.toDate().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) ?? "";

  return (
    <Modal open={!!user} onClose={onClose} title={user ? `${user.displayName} · ${dayLabel(day)}` : ""} description={user?.email} size="lg">
      {user && (
        <div className="space-y-6">
          <section>
            <h3 className="mb-2 text-sm font-semibold">
              Updates that day <span className="font-normal text-slate-500">({activity.length})</span>
            </h3>
            {groups.length === 0 ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">No task updates on this day.</p>
            ) : (
              <ul className="space-y-3">
                {groups.map(([taskId, entries]) => {
                  const t = tasksById.get(taskId);
                  return (
                    <li key={taskId} className="rounded-lg bg-slate-50 p-3">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        {t ? (
                          <button onClick={() => onOpenTask(t)} className={clsx("text-left font-semibold text-slate-900 hover:underline", t.deleted && "line-through")}>
                            {t.title}
                          </button>
                        ) : (
                          <span className="font-semibold text-slate-500">A task that no longer exists</span>
                        )}
                        {t && <span className="text-xs text-slate-500">{boardsById.get(t.boardId)?.name}</span>}
                      </div>
                      <ol className="mt-1.5 space-y-1">
                        {entries.flatMap((a) =>
                          describeActivity(a, names).map((line, i) => (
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
            <h3 className="mb-2 text-sm font-semibold">
              Their open tasks not updated that day <span className="font-normal text-slate-500">({untouched.length})</span>
            </h3>
            {untouched.length === 0 ? (
              <p className="text-sm text-slate-500">{openTasks.length ? "They touched every open task assigned to them." : "No open tasks assigned to them."}</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                {untouched.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => onOpenTask(t)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">{t.title}</span>
                        <span className="block text-xs text-slate-500">{boardsById.get(t.boardId)?.name}</span>
                      </span>
                      <DueChip dueDate={t.dueDate} done={t.done} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

// ---------- open tasks by status ----------
function StatusChart({
  open,
  columns,
  boardsById,
  names,
  onOpenTask,
}: {
  open: TaskDoc[];
  columns: Map<string, ColumnDoc>;
  boardsById: Map<string, BoardDoc>;
  names: Names;
  onOpenTask: (t: TaskDoc) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  // Lists with the same name on different boards are counted together ("In Review" everywhere).
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; tasks: TaskDoc[]; positions: number[] }>();
    open.forEach((t) => {
      const c = columns.get(t.columnId);
      const name = c?.name ?? "Unknown list";
      const key = name.trim().toLowerCase();
      const g = m.get(key) ?? { name, tasks: [], positions: [] };
      g.tasks.push(t);
      if (c) g.positions.push(c.position);
      m.set(key, g);
    });
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Infinity);
    return [...m.entries()]
      .map(([key, g]) => ({ key, ...g, order: avg(g.positions) }))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }, [open, columns]);
  const max = Math.max(1, ...groups.map((g) => g.tasks.length));
  const isReview = (name: string) => /review|qa|test|approval/i.test(name);
  const current = groups.find((g) => g.key === selected);
  const today = todayISO();

  return (
    <section aria-labelledby="status-h" className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
        <BarChart3 className="h-5 w-5 text-brand-600" aria-hidden />
        <div>
          <h2 id="status-h" className="font-semibold">Pending tasks by status</h2>
          <p className="text-xs text-slate-500">Open tasks in each list, with lists of the same name added up across boards. Lists waiting for review are highlighted. Click a bar to see the tasks.</p>
        </div>
      </header>
      <div className="px-4 py-4">
        {groups.length === 0 ? (
          <p className="text-sm text-slate-500">No open tasks.</p>
        ) : (
          <ul className="space-y-1.5">
            {groups.map((g) => {
              const overdue = g.tasks.filter((t) => t.dueDate && t.dueDate < today).length;
              return (
                <li key={g.key}>
                  <button
                    type="button"
                    onClick={() => setSelected(g.key)}
                    className="grid w-full grid-cols-[minmax(7rem,11rem)_1fr_5.5rem] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50"
                    aria-label={`${g.name}: ${g.tasks.length} open tasks. Show them`}
                  >
                    <span className="truncate text-sm font-medium text-slate-800">
                      {g.name}
                      {isReview(g.name) && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">Review</span>}
                    </span>
                    <span className="h-5 rounded bg-slate-100">
                      <span
                        className={clsx("block h-5 rounded", isReview(g.name) ? "bg-amber-500" : "bg-brand-500")}
                        style={{ width: `${Math.max(4, (g.tasks.length / max) * 100)}%` }}
                      />
                    </span>
                    <span className="text-right text-sm tabular-nums">
                      <strong className="font-semibold text-slate-800">{g.tasks.length}</strong>
                      {overdue > 0 && <span className="ml-1 text-xs font-semibold text-red-700">({overdue} late)</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal open={!!current} onClose={() => setSelected(null)} title={current ? `${current.name}: ${current.tasks.length} open task${current.tasks.length === 1 ? "" : "s"}` : ""} size="lg">
        {current && (
          <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
            {[...current.tasks]
              .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
              .map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => {
                      setSelected(null);
                      onOpenTask(t);
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{t.title}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {boardsById.get(t.boardId)?.name} · {t.assigneeIds.length ? t.assigneeIds.map(names.user).join(", ") : "No owner"}
                      </span>
                    </span>
                    <DueChip dueDate={t.dueDate} done={t.done} />
                  </button>
                </li>
              ))}
          </ul>
        )}
      </Modal>
    </section>
  );
}
