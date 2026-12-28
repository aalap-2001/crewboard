import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { CalendarClock, Check, Link2, Lock } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { blockersOf } from "@/lib/dependencies";
import { todayISO } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { isItemDone } from "@/lib/items";
import type { TaskDoc, UserDoc } from "@/lib/types";
import { AvatarStack } from "@/components/Avatar";
import { LABEL_CLASSES } from "@/components/chips";
import { InlineSelect, StateMessage } from "@/components/ui";
import { useBoard } from "./BoardContext";
import { taskUrl } from "./TaskCard";

type Scale = "day" | "week" | "month";
type GroupBy = "status" | "owner" | "none";

const PX: Record<Scale, number> = { day: 34, week: 14, month: 5 };
const SCALE_LABEL: Record<Scale, string> = { day: "Day", week: "Week", month: "Month" };
const LEFT_W = 248;
const LEFT_W_NARROW = 140;
const HEADER_H = 52;
const TASK_H = 44;
const GROUP_H = 30;
const BAR_H = 24;

const DAY_MS = 86_400_000;
const dayNum = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const dateOf = (n: number) => new Date(n * DAY_MS);
const fmt = (n: number, o: Intl.DateTimeFormatOptions) => dateOf(n).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const short = (iso: string) => fmt(dayNum(iso), { month: "short", day: "numeric" });

interface Item { task: TaskDoc; s: number; e: number }
type Row =
  | { kind: "group"; key: string; label: string; count: number; y: number; h: number }
  | { kind: "task"; item: Item; y: number; h: number };

function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 640);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return narrow;
}

/** Board tasks on a timeline: start to due date, who owns them, and what waits on what. */
export function GanttView() {
  const { board, columns, columnsById, boardTasks, tasksById, members, usersById } = useBoard();
  const { user } = useSignedIn();
  const [scale, setScale] = useState<Scale>("day");
  const [groupBy, setGroupBy] = useState<GroupBy>("status");
  const [who, setWho] = useState("any");
  const [hideDone, setHideDone] = useState(false);
  const [links, setLinks] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const leftW = narrow ? LEFT_W_NARROW : LEFT_W;
  const px = PX[scale];
  const today = todayISO();
  const todayN = dayNum(today);

  const { scheduled, unscheduled } = useMemo(() => {
    const sched: Item[] = [];
    const none: TaskDoc[] = [];
    for (const t of boardTasks) {
      if (t.deleted) continue;
      if (hideDone && isItemDone(t, columnsById)) continue;
      if (who === "me" ? !t.assigneeIds.includes(user.uid) : who !== "any" && !t.assigneeIds.includes(who)) continue;
      const a = t.startDate ?? t.dueDate;
      const b = t.dueDate ?? t.startDate;
      if (!a || !b) { none.push(t); continue; }
      const s = Math.min(dayNum(a), dayNum(b));
      const e = Math.max(dayNum(a), dayNum(b));
      sched.push({ task: t, s, e });
    }
    sched.sort((x, y) => x.s - y.s || x.e - y.e || x.task.title.localeCompare(y.task.title));
    none.sort((x, y) => x.title.localeCompare(y.title));
    return { scheduled: sched, unscheduled: none };
  }, [boardTasks, columnsById, hideDone, who, user.uid]);

  // The timeline: a little before the first task and after the last, always including today.
  const first = Math.min(todayN, ...scheduled.map((i) => i.s)) - 3;
  const last = Math.max(todayN, ...scheduled.map((i) => i.e)) + 10;
  const total = Math.max(last - first + 1, 35);
  const W = total * px;
  const x = (n: number) => (n - first) * px;

  const rows = useMemo(() => {
    const out: Row[] = [];
    let y = 0;
    const push = (item: Item) => { out.push({ kind: "task", item, y, h: TASK_H }); y += TASK_H; };
    const group = (key: string, label: string, items: Item[]) => {
      if (!items.length) return;
      out.push({ kind: "group", key, label, count: items.length, y, h: GROUP_H });
      y += GROUP_H;
      items.forEach(push);
    };
    if (groupBy === "none") scheduled.forEach(push);
    else if (groupBy === "status") {
      for (const c of columns) group(c.id, c.name, scheduled.filter((i) => i.task.columnId === c.id));
    } else {
      const ownerOf = (t: TaskDoc) => t.ownerId ?? t.createdBy;
      const ids = [...new Set(scheduled.map((i) => ownerOf(i.task)))];
      const nameOf = (id: string) => usersById.get(id)?.displayName ?? "Former teammate";
      ids.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      for (const id of ids) group(id, nameOf(id), scheduled.filter((i) => ownerOf(i.task) === id));
    }
    return { rows: out, height: y };
  }, [scheduled, groupBy, columns, usersById]);

  const rowOf = useMemo(() => {
    const m = new Map<string, { y: number; item: Item }>();
    for (const r of rows.rows) if (r.kind === "task") m.set(r.item.task.id, { y: r.y, item: r.item });
    return m;
  }, [rows]);

  // Header: month bands above, and a tick for each day, Monday or month depending on the scale.
  const header = useMemo(() => {
    const months: { x: number; w: number; label: string }[] = [];
    const ticks: { x: number; label: string; sub?: string; weekend?: boolean; major?: boolean }[] = [];
    let mStart = first;
    for (let n = first; n <= first + total; n++) {
      const d = dateOf(n);
      const newMonth = d.getUTCDate() === 1;
      if ((newMonth && n > first) || n === first + total) {
        months.push({ x: x(mStart), w: (n - mStart) * px, label: fmt(mStart, { month: "long", year: "numeric" }) });
        mStart = n;
      }
      if (n === first + total) break;
      const dow = d.getUTCDay();
      if (scale === "day") ticks.push({ x: x(n), label: String(d.getUTCDate()), sub: fmt(n, { weekday: "narrow" }), weekend: dow === 0 || dow === 6, major: dow === 1 });
      else if (scale === "week" && dow === 1) ticks.push({ x: x(n), label: fmt(n, { month: "short", day: "numeric" }), major: true });
      else if (scale === "month" && d.getUTCDate() === 1) ticks.push({ x: x(n), label: fmt(n, { month: "short" }), major: true });
    }
    return { months, ticks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, total, px, scale]);

  // Bring today into view when the chart opens or its scale changes.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, x(todayN) - el.clientWidth / 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, scheduled.length > 0]);
  const goToday = () => scroller.current?.scrollTo({ left: Math.max(0, x(todayN) - scroller.current.clientWidth / 3), behavior: "smooth" });

  const userOf = (id: string) => usersById.get(id);
  const peopleOf = (t: TaskDoc) => t.assigneeIds.map(userOf).filter((u): u is UserDoc => !!u);
  const link = (t: TaskDoc) => `${taskUrl(board.id, t.id)}?view=gantt`;
  const barColour = (t: TaskDoc) => LABEL_CLASSES[columnsById.get(t.columnId)?.color ?? "slate"]?.dot ?? LABEL_CLASSES.slate.dot;

  // Arrows from the end of the task being waited on to the start of the one waiting.
  const arrows: ReactNode[] = [];
  if (links) {
    for (const r of rows.rows) {
      if (r.kind !== "task") continue;
      for (const depId of r.item.task.dependsOn ?? []) {
        const from = rowOf.get(depId);
        if (!from) continue;
        const x1 = x(from.item.e + 1);
        const y1 = from.y + TASK_H / 2;
        const x2 = x(r.item.s);
        const y2 = r.y + TASK_H / 2;
        const late = from.item.e >= r.item.s; // starts before what it waits on has finished
        const mid = y2 > y1 ? y1 + TASK_H / 2 : y1 - TASK_H / 2;
        const d = x2 >= x1 + 14
          ? `M${x1},${y1} H${x1 + 7} V${y2} H${x2 - 1}`
          : `M${x1},${y1} H${x1 + 7} V${mid} H${x2 - 8} V${y2} H${x2 - 1}`;
        arrows.push(
          <path key={`${depId}>${r.item.task.id}`} d={d} fill="none" strokeWidth={1.5} strokeLinejoin="round" className={late ? "stroke-red-500" : "stroke-slate-400"} markerEnd={late ? "url(#gantt-arrow-late)" : "url(#gantt-arrow)"} />
        );
      }
    }
  }

    return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div role="group" aria-label="Timeline scale" className="inline-flex h-9 items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(Object.keys(PX) as Scale[]).map((s) => (
            <button key={s} aria-pressed={scale === s} onClick={() => setScale(s)} className={clsx("h-7 rounded-md px-3 text-sm font-semibold", scale === s ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")}>
              {SCALE_LABEL[s]}
            </button>
          ))}
        </div>
        <button onClick={goToday} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500">
          <CalendarClock className="h-4 w-4" aria-hidden />Today
        </button>
        <div className="flex items-center gap-2">
          <label htmlFor="gantt-group" className="text-sm text-slate-600 dark:text-slate-400">Group by</label>
          <InlineSelect id="gantt-group" className="w-36" value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            <option value="status">Status</option>
            <option value="owner">Owner</option>
            <option value="none">Nothing</option>
          </InlineSelect>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="gantt-who" className="text-sm text-slate-600 dark:text-slate-400">Assigned to</label>
          <InlineSelect id="gantt-who" className="w-44" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="any">Everyone</option>
            <option value="me">Me</option>
            {members.filter((m) => m.uid !== user.uid).map((m) => <option key={m.uid} value={m.uid}>{m.displayName}</option>)}
          </InlineSelect>
        </div>
        <label className="inline-flex h-9 cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />Hide done
        </label>
        <label className="inline-flex h-9 cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={links} onChange={(e) => setLinks(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />Show links
        </label>
      </div>

      {scheduled.length === 0 ? (
        <StateMessage icon={CalendarClock} title="Nothing on the timeline yet" body="Give tasks a start date and a due date and they appear here as bars. Open a task and use Start date, Due date and Depends on." />
      ) : (
        <div className="flex overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          {/* Left: who and what, in the same rows as the bars. */}
          <div className="shrink-0 border-r border-slate-200 dark:border-slate-800" style={{ width: leftW }}>
            <div className="flex items-end border-b border-slate-200 px-3 pb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800" style={{ height: HEADER_H }}>Task · owner</div>
            {rows.rows.map((r) =>
              r.kind === "group" ? (
                <div key={`g-${r.key}`} className="flex items-center gap-2 bg-slate-50 px-3 text-xs font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-800/60 dark:text-slate-300" style={{ height: r.h }}>
                  <span className="truncate">{r.label}</span><span className="font-medium text-slate-400">{r.count}</span>
                </div>
              ) : (
                <Link key={r.item.task.id} to={link(r.item.task)} className="flex flex-col justify-center border-t border-slate-100 px-3 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60" style={{ height: r.h }}>
                  <span className={clsx("flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100", isItemDone(r.item.task, columnsById) && "text-slate-500 line-through")}>
                    {r.item.task.key && <span className="font-mono text-[11px] font-semibold text-slate-500">{r.item.task.key}</span>}
                    <span className="truncate">{r.item.task.title}</span>
                  </span>
                  <span className="truncate text-[11px] text-slate-500">
                    Owner {firstName(userOf(r.item.task.ownerId ?? r.item.task.createdBy)?.displayName ?? "Former teammate")}
                    {" · "}{short(dateOf(r.item.s).toISOString().slice(0, 10))}{r.item.e !== r.item.s && ` – ${short(dateOf(r.item.e).toISOString().slice(0, 10))}`}
                  </span>
                </Link>
              )
            )}
          </div>

          {/* Right: the timeline. */}
          <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto">
            <div className="relative" style={{ width: W, minWidth: "100%", height: HEADER_H + rows.height }}>
              <div className="relative border-b border-slate-200 dark:border-slate-800" style={{ height: HEADER_H }}>
                {header.months.map((m) => (
                  <div key={m.x} className="absolute top-0 h-6 overflow-hidden border-l border-slate-200 px-2 pt-1 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300" style={{ left: m.x, width: m.w }}>
                    <span className="sticky left-2 whitespace-nowrap">{m.w >= 130 ? m.label : m.w >= 44 ? m.label.split(" ")[0].slice(0, 3) : ""}</span>
                  </div>
                ))}
                {header.ticks.map((t) => (
                  <div key={t.x} className={clsx("absolute bottom-0 h-[26px] border-l pl-1 text-[11px] leading-tight", t.major ? "border-slate-300 dark:border-slate-700" : "border-slate-100 dark:border-slate-800", t.weekend ? "text-slate-400" : "text-slate-600 dark:text-slate-400")} style={{ left: t.x }}>
                    {t.label}{t.sub && <span className="block text-[9px] text-slate-400">{t.sub}</span>}
                  </div>
                ))}
              </div>

              <div className="absolute left-0 right-0" style={{ top: HEADER_H, height: rows.height }}>
                {header.ticks.map((t) => (
                  <div key={`l-${t.x}`} className={clsx("absolute top-0 h-full border-l", t.major ? "border-slate-200 dark:border-slate-800" : "border-slate-100 dark:border-slate-800/60", t.weekend && "bg-slate-50 dark:bg-slate-800/30")} style={{ left: t.x, width: scale === "day" ? px : undefined }} />
                ))}
                {rows.rows.map((r) =>
                  r.kind === "group" ? (
                    <div key={`gb-${r.key}`} className="absolute left-0 right-0 bg-slate-50/80 dark:bg-slate-800/50" style={{ top: r.y, height: r.h }} />
                  ) : (
                    <div key={`rb-${r.item.task.id}`} className="absolute left-0 right-0 border-t border-slate-100 dark:border-slate-800" style={{ top: r.y, height: r.h }} />
                  )
                )}
                {/* Today */}
                <div className="pointer-events-none absolute top-0 z-10 h-full w-px bg-red-500/70" style={{ left: x(todayN) + px / 2 }}>
                  <span className="absolute -top-0 left-1 rounded bg-red-500 px-1 text-[10px] font-semibold text-white">Today</span>
                </div>

                <svg className="pointer-events-none absolute left-0 top-0 z-10" width={W} height={rows.height} aria-hidden>
                  <defs>
                    <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" className="fill-slate-400" /></marker>
                    <marker id="gantt-arrow-late" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" className="fill-red-500" /></marker>
                  </defs>
                  {arrows}
                </svg>

                {rows.rows.map((r) => {
                  if (r.kind !== "task") return null;
                  const t = r.item.task;
                  const done = isItemDone(t, columnsById);
                  const blocked = !done && blockersOf(t, tasksById, columnsById).length > 0;
                  const overdue = !done && r.item.e < todayN;
                  const left = x(r.item.s);
                  const width = Math.max((r.item.e - r.item.s + 1) * px - 2, 12);
                  const people = peopleOf(t);
                  const tip = `${t.title}\n${short(dateOf(r.item.s).toISOString().slice(0, 10))} – ${short(dateOf(r.item.e).toISOString().slice(0, 10))}${done ? " · done" : overdue ? " · overdue" : ""}${blocked ? " · blocked" : ""}\nOwner: ${userOf(t.ownerId ?? t.createdBy)?.displayName ?? "Former teammate"}${people.length ? `\nAssigned: ${people.map((p) => p.displayName).join(", ")}` : ""}`;
                  return (
                    <div key={`b-${t.id}`} className="absolute z-20 flex items-center gap-1.5" style={{ top: r.y + (r.h - BAR_H) / 2, left: left + 1, height: BAR_H }}>
                      <Link
                        to={link(t)}
                        title={tip}
                        aria-label={`${t.title}, ${short(dateOf(r.item.s).toISOString().slice(0, 10))} to ${short(dateOf(r.item.e).toISOString().slice(0, 10))}`}
                        className={clsx(
                          "flex h-full items-center gap-1 overflow-hidden rounded-md px-1.5 text-xs font-semibold text-white shadow-sm hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-brand-500",
                          barColour(t),
                          done && "opacity-60",
                          overdue && "ring-2 ring-red-500 ring-offset-1"
                        )}
                        style={{ width }}
                      >
                        {done && <Check className="h-3 w-3 shrink-0" aria-hidden />}
                        {blocked && <Lock className="h-3 w-3 shrink-0" aria-hidden />}
                        {width >= 90 && <span className="truncate">{t.title}</span>}
                      </Link>
                      {people.length > 0 && <AvatarStack people={people} max={3} size="sm" />}
                      {width < 90 && <span className="whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-300">{t.title}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><Link2 className="h-3.5 w-3.5" aria-hidden />Grey arrow: waits on the task it points from</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-red-500" aria-hidden />Red arrow: starts before what it waits on is due</span>
        <span className="inline-flex items-center gap-1.5"><Lock className="h-3 w-3" aria-hidden />Blocked</span>
        <span>A task with only one date shows as a one-day bar.</span>
      </div>

      {unscheduled.length > 0 && (
        <section aria-label="Tasks without dates" className="rounded-xl p-4 surface">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">No dates yet <span className="font-medium text-slate-400">({unscheduled.length})</span></h2>
          <p className="mb-2 text-xs text-slate-500">Open a task and set a start date or due date to place it on the timeline.</p>
          <ul className="flex flex-wrap gap-2">
            {unscheduled.map((t) => (
              <li key={t.id}>
                <Link to={link(t)} className="inline-flex max-w-[16rem] items-center gap-1.5 truncate rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
                  <span className="truncate">{t.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
