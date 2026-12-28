import { Link } from "react-router-dom";
import clsx from "clsx";
import { AlertCircle, Bug, CalendarClock, UserX } from "lucide-react";
import { todayISO } from "@/lib/dates";
import { descendantsOf, isItemDone, itemTypeOf, itemUrl, ownersOf } from "@/lib/items";
import type { ColumnDoc, TaskDoc, UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { DueChip } from "@/components/chips";
import { TypeBadge } from "@/components/ItemType";
import { Progress, type TreeData } from "@/components/tasks/ItemTree";

/** What a product looks like at a glance, before anyone picks a filter: totals, every epic as a card, and what needs attention. */
export function ProductOverview({ epics, all, data, columns, usersById }: { epics: TaskDoc[]; all: TaskDoc[]; data: TreeData; columns: Map<string, ColumnDoc>; usersById: Map<string, UserDoc> }) {
  const today = todayISO();
  const done = (t: TaskDoc) => isItemDone(t, columns);
  const open = all.filter((t) => !done(t));
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
  const openBugs = open.filter((t) => itemTypeOf(t) === "bug");
  const unowned = open.filter((t) => itemTypeOf(t) !== "epic" && t.assigneeIds.length === 0);
  const count = (type: string) => all.filter((t) => itemTypeOf(t) === type).length;
  const pct = all.length ? Math.round(((all.length - open.length) / all.length) * 100) : 0;

  const stats: { label: string; value: number | string; tone?: string }[] = [
    { label: "Complete", value: `${pct}%` },
    { label: "Open", value: open.length },
    { label: "Overdue", value: overdue.length, tone: overdue.length ? "text-red-700" : undefined },
    { label: "Open bugs", value: openBugs.length, tone: openBugs.length ? "text-red-700" : undefined },
    { label: "No one assigned", value: unowned.length, tone: unowned.length ? "text-amber-700" : undefined },
  ];

  const attention: { id: string; title: string; icon: typeof AlertCircle; list: TaskDoc[] }[] = [
    { id: "overdue", title: "Overdue", icon: CalendarClock, list: overdue },
    { id: "bugs", title: "Open bugs", icon: Bug, list: openBugs },
    { id: "unowned", title: "No one assigned", icon: UserX, list: unowned },
  ];

  return (
    <div className="space-y-6">
      <section aria-label="Totals" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl p-4 surface">
            <p className={clsx("text-2xl font-bold tabular-nums text-slate-900", s.tone)}>{s.value}</p>
            <p className="text-xs text-slate-600">{s.label}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="epics-h">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="epics-h" className="text-sm font-semibold text-slate-900">Epics <span className="font-normal text-slate-500">· {epics.length}</span></h2>
          <p className="text-xs text-slate-500">{count("feature")} features · {count("story")} stories · {count("bug")} bugs</p>
        </div>
        {epics.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">No epics yet. Tickets that aren't under an epic appear under Everything.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {epics.map((e) => {
              const inside = descendantsOf([e.id], data.index);
              const doneN = inside.filter(done).length;
              const owner = usersById.get(ownersOf(e)[0] ?? "");
              const n = (type: string) => inside.filter((t) => itemTypeOf(t) === type).length;
              const late = inside.filter((t) => !done(t) && t.dueDate && t.dueDate < today).length;
              const status = columns.get(e.columnId)?.name;
              return (
                <li key={e.id}>
                  <Link to={itemUrl(e.id)} className="flex h-full flex-col gap-2.5 rounded-2xl p-4 surface transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-brand-500">
                    <span className="flex items-center gap-2">
                      <TypeBadge type={itemTypeOf(e)} small />
                      {e.key && <span className="font-mono text-xs font-semibold text-slate-500">{e.key}</span>}
                      {status && <span className="ml-auto rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{status}</span>}
                    </span>
                    <span className={clsx("line-clamp-2 text-sm font-semibold", done(e) ? "text-slate-500 line-through" : "text-slate-900")}>{e.title}</span>
                    <Progress done={doneN} total={inside.length} className="w-full [&>span:first-child]:flex-1" />
                    <span className="text-xs text-slate-600">
                      {inside.length === 0 ? "Nothing inside yet" : [`${n("feature")} features`, `${n("story")} stories`, `${n("bug")} bugs`].join(" · ")}
                      {late > 0 && <span className="ml-1.5 font-semibold text-red-700">· {late} overdue</span>}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-2 pt-1">
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600">
                        {owner ? <><Avatar name={owner.displayName} url={owner.avatarUrl} seed={owner.uid} size="xs" /><span className="truncate">{owner.displayName}</span></> : <span>No owner</span>}
                      </span>
                      {e.dueDate && !done(e) && <DueChip dueDate={e.dueDate} done={false} />}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="attn-h">
        <h2 id="attn-h" className="mb-2 text-sm font-semibold text-slate-900">Needs attention</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          {attention.map(({ id, title, icon: Icon, list }) => (
            <div key={id} className="rounded-2xl p-4 surface">
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon className="h-4 w-4 text-slate-500" aria-hidden />{title}<span className="ml-auto text-xs font-normal text-slate-500">{list.length}</span></p>
              {list.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">Nothing here.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {list.slice(0, 5).map((t) => (
                    <li key={t.id}>
                      <Link to={itemUrl(t.id)} className="flex items-center gap-2 py-1.5 text-sm hover:text-brand-700">
                        {t.key && <span className="shrink-0 font-mono text-xs font-semibold text-slate-500">{t.key}</span>}
                        <span className="min-w-0 flex-1 truncate">{t.title}</span>
                        {id === "overdue" && t.dueDate && <DueChip dueDate={t.dueDate} done={false} />}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {list.length > 5 && <p className="mt-1 text-xs text-slate-500">+ {list.length - 5} more under Everything.</p>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
