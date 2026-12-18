import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Plus, Search, Ticket, X } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { watchTickets } from "@/lib/tickets";
import { useUsers } from "@/lib/users";
import {
  OPEN_TICKET_STATUSES,
  PRIORITIES,
  PRIORITY_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  TICKET_TYPES,
  TICKET_TYPE_LABELS,
  ticketKey,
  type TicketDoc,
} from "@/lib/types";
import { OwnerChip } from "@/components/Avatar";
import { PriorityIcon } from "@/components/chips";
import { Alert, Button, SelectField, Spinner, StateMessage } from "@/components/ui";
import { NewTicketModal } from "./NewTicketModal";
import { StatusBadge, TagPill, TypeIcon } from "./TicketBits";
import { useBoardsList } from "./useBoardsList";

type View = "assigned" | "reported" | "fixed" | "all";

/** The "Tickets" tab in My Tasks: my tickets, plus every ticket for admins. */
export function TicketsTab() {
  const { user, role } = useSignedIn();
  const { byId, users } = useUsers();
  const boards = useBoardsList();
  const [tickets, setTickets] = useState<TicketDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("assigned");
  const [status, setStatus] = useState<"open" | "done" | "any" | string>("open");
  const [type, setType] = useState("any");
  const [priority, setPriority] = useState("any");
  const [assignee, setAssignee] = useState("any");
  const [boardId, setBoardId] = useState("any");
  const [tag, setTag] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const isAdmin = role === "admin";

  useEffect(() => watchTickets(setTickets, (e) => setError(errorMessage(e))), []);

  const inView = (t: TicketDoc) =>
    view === "all" ? true : view === "assigned" ? t.assigneeId === user.uid : view === "reported" ? t.reporterId === user.uid : t.fixedById === user.uid;

  const counts = useMemo(() => {
    const all = tickets ?? [];
    const open = (t: TicketDoc) => OPEN_TICKET_STATUSES.includes(t.status);
    return {
      assigned: all.filter((t) => t.assigneeId === user.uid && open(t)).length,
      reported: all.filter((t) => t.reporterId === user.uid && open(t)).length,
      fixed: all.filter((t) => t.fixedById === user.uid).length,
      all: all.filter(open).length,
    };
  }, [tickets, user.uid]);

  const tagSuggestions = useMemo(() => [...new Set((tickets ?? []).flatMap((t) => t.tags))].sort(), [tickets]);
  const boardName = useMemo(() => new Map(boards.map((b) => [b.id, b.name])), [boards]);
  const nextNumber = (tickets?.[0]?.number ?? 0) + 1;

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (tickets ?? []).filter((t) => {
      if (!inView(t)) return false;
      // "Fixed by me" shows everything I fixed, whatever happened after.
      if (view !== "fixed") {
        if (status === "open" && !OPEN_TICKET_STATUSES.includes(t.status)) return false;
        if (status === "done" && OPEN_TICKET_STATUSES.includes(t.status)) return false;
        if (status !== "open" && status !== "done" && status !== "any" && t.status !== status) return false;
      }
      if (type !== "any" && t.type !== type) return false;
      if (priority !== "any" && t.priority !== priority) return false;
      if (assignee !== "any" && (assignee === "none" ? !!t.assigneeId : t.assigneeId !== assignee)) return false;
      if (boardId !== "any" && t.boardId !== boardId) return false;
      if (tag && !t.tags.includes(tag)) return false;
      if (needle && !`${ticketKey(t.number)} ${t.title}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickets, view, status, type, priority, assignee, boardId, tag, q, user.uid]);

  const views: [View, string, number][] = [
    ["assigned", "Assigned to me", counts.assigned],
    ["reported", "Reported by me", counts.reported],
    ["fixed", "Fixed by me", counts.fixed],
    ...(isAdmin ? [["all", "All tickets", counts.all] as [View, string, number]] : []),
  ];
  const people = (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName));
  const filtersOn = status !== "open" || type !== "any" || priority !== "any" || assignee !== "any" || boardId !== "any" || !!tag || !!q;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1">
          {views.map(([v, label, n]) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={clsx("rounded-md px-3 py-1.5 text-sm font-semibold", view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
            >
              {label} <span className="ml-1 text-xs text-slate-400">{tickets ? n : ""}</span>
            </button>
          ))}
        </div>
        <Button icon={Plus} onClick={() => setCreating(true)}>New ticket</Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200">
        <div className="relative min-w-0 flex-[2_1_14rem]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            aria-label="Search tickets"
            placeholder="Search by CB-number or title"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="block h-10 w-full rounded-lg border-0 bg-white pl-9 pr-3 text-sm shadow-sm ring-1 ring-inset ring-slate-300 transition hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus-visible:ring-offset-0"
          />
        </div>
        {view !== "fixed" && (
          <SelectField label="Status" hideLabel className="min-w-0 flex-[1_1_9.5rem] sm:max-w-[13rem]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Still open</option>
            <option value="done">Fixed or closed</option>
            <option value="any">Any status</option>
            {TICKET_STATUSES.map((s) => <option key={s} value={s}>{TICKET_STATUS_LABELS[s]}</option>)}
          </SelectField>
        )}
        <SelectField label="Type" hideLabel className="min-w-0 flex-[1_1_8rem] sm:max-w-[11rem]" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="any">Any type</option>
          {TICKET_TYPES.map((t) => <option key={t} value={t}>{TICKET_TYPE_LABELS[t]}</option>)}
        </SelectField>
        <SelectField label="Priority" hideLabel className="min-w-0 flex-[1_1_8rem] sm:max-w-[11rem]" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="any">Any priority</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
        </SelectField>
        {view !== "assigned" && (
          <SelectField label="Assignee" hideLabel className="min-w-0 flex-[1_1_9.5rem] sm:max-w-[13rem]" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="any">Any assignee</option>
            <option value="none">Unassigned</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}</option>)}
          </SelectField>
        )}
        {boards.length > 0 && (
          <SelectField label="Board" hideLabel className="min-w-0 flex-[1_1_9.5rem] sm:max-w-[13rem]" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
            <option value="any">Any board</option>
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </SelectField>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span>{rows.length} {rows.length === 1 ? "ticket" : "tickets"}</span>
        {tag && (
          <span className="inline-flex items-center gap-1">
            · tagged <TagPill tag={tag} onRemove={() => setTag(null)} />
          </span>
        )}
        {filtersOn && (
          <button
            onClick={() => { setStatus("open"); setType("any"); setPriority("any"); setAssignee("any"); setBoardId("any"); setTag(null); setQ(""); }}
            className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
          >
            <X className="h-3.5 w-3.5" aria-hidden /> Clear filters
          </button>
        )}
      </div>

      {error ? (
        <Alert>Tickets couldn't load: {error}</Alert>
      ) : !tickets ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300">
          <StateMessage
            icon={Ticket}
            title={view === "assigned" ? "No tickets assigned to you" : view === "reported" ? "You haven't reported anything here" : view === "fixed" ? "Nothing fixed by you yet" : "No tickets match"}
            body="Use “New ticket” to report a bug, suggest an improvement or log a small job."
          />
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {rows.map((t) => {
            const owner = t.assigneeId ? byId.get(t.assigneeId) : undefined;
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-slate-50">
                <TypeIcon type={t.type} />
                <Link to={`/tickets/${t.id}`} className="min-w-0 flex-1 basis-60">
                  <span className="flex items-baseline gap-2">
                    <span className="shrink-0 font-mono text-xs font-semibold text-slate-500">{ticketKey(t.number)}</span>
                    <span className={clsx("truncate text-sm font-semibold", ["closed", "wont_fix"].includes(t.status) ? "text-slate-500 line-through" : "text-slate-900")}>{t.title}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-slate-600">
                    {t.boardId ? boardName.get(t.boardId) ?? "Board" : "No board"} · updated {relativeTime(t.updatedAt)}
                  </span>
                </Link>
                {t.tags.length > 0 && (
                  <span className="flex flex-wrap gap-1">
                    {t.tags.slice(0, 3).map((x) => <TagPill key={x} tag={x} onClick={() => setTag(x)} />)}
                    {t.tags.length > 3 && <span className="text-xs text-slate-500">+{t.tags.length - 3}</span>}
                  </span>
                )}
                <PriorityIcon priority={t.priority} />
                <StatusBadge status={t.status} />
                {owner ? <OwnerChip people={[owner]} /> : <span className="text-xs text-slate-500">Unassigned</span>}
              </li>
            );
          })}
        </ul>
      )}

      <NewTicketModal open={creating} onClose={() => setCreating(false)} tagSuggestions={tagSuggestions} nextNumber={tickets ? nextNumber : undefined} />
    </div>
  );
}
