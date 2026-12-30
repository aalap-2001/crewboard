import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, AtSign, CircleCheckBig, Lightbulb, Search } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { DUE_GROUP_LABELS, dueGroup, type DueGroup } from "@/lib/dates";
import { WORKSPACE_ID, isTicketType, itemTypeOf, itemUrl, productIdOf } from "@/lib/items";
import { useColumns, useMemberTasks, useProducts } from "@/lib/products";
import { watchTickets } from "@/lib/tickets";
import { useUsers } from "@/lib/users";
import { ITEM_TYPES, ITEM_TYPE_PLURALS, OPEN_TICKET_STATUSES, TICKET_STATUS_LABELS, ticketKey, type BoardDoc, type ItemType, type Priority, type TicketDoc } from "@/lib/types";
import { DueChip, PriorityIcon } from "@/components/chips";
import { TypeBadge } from "@/components/ItemType";
import { useBoardsList } from "@/components/tickets/useBoardsList";
import { Badge, InlineSelect, Spinner, StateMessage } from "@/components/ui";
import { PeopleColumns, PeopleHeadings } from "./PeopleColumns";
import { NO_FILTERS, TicketFilters, filtersActive, matchesFilters, type TicketFilterState } from "./TicketFilters";

type Scope = "all" | "assigned" | "mentioned" | "done" | "everyone";
const ORDER: DueGroup[] = ["overdue", "today", "tomorrow", "week", "later", "none"];
const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 } as const;

/** One line in the list: an epic, feature, task, story or bug, or one of the older CB-numbered tickets. */
interface Row {
  id: string;
  href: string;
  /** "CB-12" for the older tickets. */
  number?: string;
  /** "EP-3": this item's own ID. */
  key?: string;
  type: ItemType | "improvement";
  title: string;
  /** The product it belongs to, straight or through what it sits under. */
  product?: string;
  productId?: string | null;
  boardId: string | null;
  status: string;
  priority: Priority;
  dueDate: string | null;
  assignees: string[];
  owner: string;
  done: boolean;
  assigned: boolean;
  mentioned: boolean;
  /** Shows under "All": assigned to me, mentions me, or an older ticket I reported. */
  mine: boolean;
  updated: number;
}

function RowType({ type }: { type: Row["type"] }) {
  if (type !== "improvement") return <TypeBadge type={type} small />;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
      <Lightbulb className="h-3 w-3" aria-hidden /> Improvement
    </span>
  );
}

/** The Tickets tab: everything to work on, in one list grouped by due date. */
export function TicketList({ boards: myBoards, productId }: { boards: BoardDoc[]; productId?: string | null }) {
  const { user, role } = useSignedIn();
  const { byId, users } = useUsers();
  const { byId: productsById } = useProducts();
  const isAdmin = role === "admin";
  const { tasks, error: tasksError } = useMemberTasks();
  const [tickets, setTickets] = useState<TicketDoc[] | null>(null);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [params] = useSearchParams();
  const [scope, setScope] = useState<Scope>(isAdmin && params.get("show") === "everyone" ? "everyone" : "all");
  const [type, setType] = useState<Row["type"] | "any">("any");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<TicketFilterState>(NO_FILTERS);
  const allBoards = useBoardsList();
  const boardName = useMemo(() => new Map([...allBoards, ...myBoards].map((b) => [b.id, b.name])), [allBoards, myBoards]);
  useEffect(() => watchTickets(setTickets, (e) => setTicketsError(errorMessage(e))), []);
  const columns = useColumns((tasks ?? []).map((t) => t.boardId));

  const rows = useMemo<Row[]>(() => {
    const tasksById = new Map((tasks ?? []).map((t) => [t.id, t]));
    // Only tickets (epics, features, stories, bugs): tasks are worked on, and found, on their boards.
    const items: Row[] = (tasks ?? []).filter((t) => isTicketType(itemTypeOf(t))).map((t) => {
      const assigned = t.assigneeIds.includes(user.uid);
      const mentioned = t.mentionedUserIds.includes(user.uid);
      const owned = (t.ownerId ?? t.createdBy) === user.uid;
      return {
        id: t.id, href: `${itemUrl(t.id)}?from=my-tasks`, type: itemTypeOf(t), title: t.title, boardId: t.forBoardId ?? (t.boardId === WORKSPACE_ID ? null : t.boardId),
        product: productsById.get(productIdOf(t, tasksById) ?? "")?.name, productId: productIdOf(t, tasksById),
        key: t.key,
        number: t.ticketNumber != null ? ticketKey(t.ticketNumber) : undefined,
        status: columns.get(t.columnId)?.name ?? "", priority: t.priority, dueDate: t.dueDate, assignees: t.assigneeIds, owner: t.ownerId ?? t.createdBy,
        done: t.done || !!columns.get(t.columnId)?.isDone, assigned, mentioned, mine: assigned || mentioned || owned, updated: t.updatedAt?.toMillis() ?? 0,
      };
    });
    const itemById = new Map(items.map((r) => [r.id, r]));
    const older: Row[] = (tickets ?? []).map((t) => {
      const assigned = t.assigneeId === user.uid;
      return {
        id: t.id, href: `/tickets/${t.id}`, number: ticketKey(t.number), type: t.type, title: t.title, boardId: t.boardId,
        status: TICKET_STATUS_LABELS[t.status], priority: t.priority, dueDate: null, assignees: t.assigneeId ? [t.assigneeId] : [], owner: t.ownerId ?? t.reporterId,
        done: !OPEN_TICKET_STATUSES.includes(t.status), assigned, mentioned: false, mine: assigned || t.reporterId === user.uid || t.fixedById === user.uid, updated: t.updatedAt?.toMillis() ?? 0,
      };
    });
    // A ticket made from a task is the same work: list it once, unless only one of the two is finished or mine.
    const fromTask = new Map((tickets ?? []).filter((t) => t.taskId).map((t) => [t.id, t.taskId!]));
    return [...items, ...older.filter((r) => {
      const twin = itemById.get(fromTask.get(r.id) ?? "");
      return !twin || twin.done !== r.done || (r.mine && !twin.mine) || (r.assigned && !twin.assigned);
    })];
  }, [tasks, tickets, columns, productsById, user.uid]);

  // Picking a person (or any filter) looks across everyone's tickets, not only mine.
  const narrowed = filtersActive(filters);
  const inScope = (r: Row, s: Scope) =>
    s === "everyone" || (narrowed && s !== "done") ? true : s === "assigned" ? r.assigned : s === "mentioned" ? r.mentioned : r.mine;
  const needle = q.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      inScope(r, scope) &&
      // Searching looks through finished tickets too.
      (needle ? `${r.key ?? ""} ${r.number ?? ""} ${r.title}`.toLowerCase().includes(needle) : r.done === (scope === "done")) &&
      (type === "any" || r.type === type) &&
      matchesFilters(r, filters) &&
      (!productId || r.productId === productId)
  );

  const flat = scope === "done" || !!needle;
  const groups: [DueGroup, Row[]][] = [];
  if (flat) {
    if (visible.length) groups.push(["none", [...visible].sort((a, b) => Number(a.done) - Number(b.done) || b.updated - a.updated)]);
  } else {
    for (const g of ORDER) {
      const list = visible.filter((r) => dueGroup(r.dueDate) === g);
      if (list.length) groups.push([g, list.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])]);
    }
  }

  const error = tasksError ?? ticketsError;
  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="Tickets couldn't load" body={error} />;
  if (!tasks || !tickets) return <div className="grid place-items-center py-16"><Spinner /></div>;

  const count = (s: Scope) => rows.filter((r) => inScope(r, s) && r.done === (s === "done")).length;
  const scopes: [Scope, string][] = [["all", "All mine"], ["assigned", "Assigned to me"], ["mentioned", "Mentioned me"], ["done", "Done"], ...(isAdmin ? [["everyone", "Everyone's"] as [Scope, string]] : [])];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1">
          {scopes.map(([s, label]) => (
            <button key={s} aria-pressed={scope === s} onClick={() => setScope(s)} className={clsx("rounded-md px-3 py-1.5 text-sm font-semibold", scope === s ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
              {label} <span className="ml-1 text-xs text-slate-500">{count(s)}</span>
            </button>
          ))}
        </div>
        <div className="flex min-w-[17rem] flex-1 items-center gap-2 sm:max-w-sm">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input type="search" aria-label="Search tickets" placeholder="Search tickets" value={q} onChange={(e) => setQ(e.target.value)} className="block h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200" />
          </div>
          <InlineSelect aria-label="Show type" className="w-40 shrink-0" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="any">All types</option>
            {ITEM_TYPES.filter(isTicketType).map((t) => <option key={t} value={t}>{ITEM_TYPE_PLURALS[t]}</option>)}
            {rows.some((r) => r.type === "improvement") && <option value="improvement">Improvements</option>}
          </InlineSelect>
        </div>
      </div>

      <div className="mt-3">
        <TicketFilters value={filters} onChange={setFilters} people={users ?? []} statuses={[...new Set(rows.map((r) => r.status).filter(Boolean))].sort()} meId={user.uid} />
      </div>

      <div className="mt-4 space-y-6">
        {groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300">
            <StateMessage
              icon={CircleCheckBig}
              title={needle || type !== "any" || narrowed ? "No tickets match" : scope === "done" ? "Nothing done yet" : "Nothing open here"}
              body={needle || type !== "any" || narrowed ? "Try another search, type or filter." : scope === "done" ? "Tickets you finish show up here." : "Tickets you're assigned to or @mentioned in show up here."}
            />
          </div>
        ) : (
          groups.map(([g, list]) => (
            <section key={g} aria-labelledby={`g-${g}`}>
              <h2 id={`g-${g}`} className={clsx("mb-2 flex items-center gap-2 font-sans text-sm font-semibold", g === "overdue" && "text-red-700")}>
                {needle ? "Results" : scope === "done" ? "Done" : DUE_GROUP_LABELS[g]} <span className="rounded-full bg-slate-200 px-2 text-xs text-slate-600">{list.length}</span>
              </h2>
              <div className="overflow-hidden rounded-2xl surface">
                <PeopleHeadings className="hidden px-4 md:flex" />
                <ul className="divide-y divide-slate-100">
                  {list.map((r) => {
                    return (
                      <li key={r.id} className={clsx("border-l-4", g === "overdue" ? "border-l-red-500" : "border-l-transparent")}>
                        <Link to={r.href} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-slate-50">
                          <PriorityIcon priority={r.priority} />
                          <RowType type={r.type} />
                          <span className="min-w-0 flex-1 basis-56">
                            <span className="flex min-w-0 items-baseline gap-2">
                              {(r.key ?? r.number) && <span className="shrink-0 font-mono text-xs font-semibold text-slate-500">{r.key ?? r.number}</span>}
                              <span className={clsx("truncate text-sm font-semibold", r.done ? "text-slate-500 line-through" : "text-slate-900")}>{r.title}</span>
                            </span>
                            <span className="block truncate text-xs text-slate-600">{[r.product, r.boardId ? boardName.get(r.boardId) : null, r.status].filter(Boolean).join(" · ")}</span>
                          </span>
                          {r.mentioned && !r.assigned && <Badge><AtSign className="mr-1 h-3 w-3" aria-hidden />Mentioned</Badge>}
                          {r.dueDate && <DueChip dueDate={r.dueDate} done={r.done} />}
                          <PeopleColumns assigneeIds={r.assignees} ownerId={r.owner} usersById={byId} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ))
        )}
      </div>
    </>
  );
}
