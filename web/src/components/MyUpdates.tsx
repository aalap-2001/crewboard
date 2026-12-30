import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, MessageSquare, MoveRight, Search, X } from "lucide-react";
import { collection, onSnapshot, orderBy, query, Timestamp, where } from "firebase/firestore";
import { useSignedIn } from "@/auth/AuthProvider";
import { db } from "@/lib/firebase";
import { idConverter } from "@/lib/firestore";
import { asUpdate, startOfDay } from "@/lib/dashboard";
import { addDaysISO, todayISO } from "@/lib/dates";
import { useUserName, useUsers } from "@/lib/users";
import type { ActivityDoc, TaskDoc, TicketDoc, TicketStatus } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { itemTypeOf, itemUrl, productIdOf } from "@/lib/items";
import { useProducts } from "@/lib/products";
import { ITEM_TYPE_PLURALS, TICKET_STATUS_LABELS, ticketKey, type ItemType } from "@/lib/types";
import { watchTickets } from "@/lib/tickets";
import { InlineSelect, Spinner } from "@/components/ui";
import { DateButton } from "@/components/DateButton";

/** What an entry is about: a task-based ticket (epic, feature, story, bug) or one of the older CB tickets. */
interface Ref {
  id: string;
  key: string;
  title: string;
  href: string;
  type: ItemType | "cb";
  assignees: string[];
  status: string;
  productId: string;
  board: string;
}

interface Entry extends ActivityDoc {
  ref: Ref;
}

function dayLabel(iso: string) {
  return startOfDay(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });
}

type EventKind = "comment" | "status" | "created" | "other";
const EVENT_LABELS: Record<EventKind, string> = { comment: "Comments", status: "Status changes", created: "Created", other: "Type or parent changes" };
const TICKET_TYPES: ItemType[] = ["epic", "feature", "story", "bug"];
const kindOf = (a: ActivityDoc): EventKind =>
  a.type === "commented" ? "comment" : a.type === "created" ? "created" : a.changes.some((c) => c.field === "column" || c.field === "status") ? "status" : "other";
/** The older tickets: comments, creation and status changes. */
const asCbUpdate = (a: ActivityDoc): ActivityDoc | null => {
  if (a.type === "commented" || a.type === "created") return a;
  const status = a.type === "updated" ? a.changes.filter((c) => c.field === "status") : [];
  return status.length ? { ...a, changes: status } : null;
};

/**
 * Comments and status moves on every ticket I can open (not only mine), by anyone, for one day, with filters.
 * Reads each ticket's own activity, which members of its board are allowed to read.
 */
export function MyUpdates({ tasks, boardName, columnNames }: { tasks: TaskDoc[]; boardName: Map<string, string>; columnNames: Map<string, string> }) {
  const { user } = useSignedIn();
  const { byId, users } = useUsers();
  const name = useUserName();
  const today = todayISO();
  const [day, setDay] = useState(today);
  const [byTask, setByTask] = useState<Map<string, ActivityDoc[]>>(new Map());
  const [loaded, setLoaded] = useState<Set<string>>(new Set());
  const { byId: productsById } = useProducts();
  const [q, setQ] = useState("");
  const [event, setEvent] = useState<EventKind | "any">("any");
  const [type, setType] = useState<ItemType | "cb" | "any">("any");
  const [person, setPerson] = useState("any");
  const [assignee, setAssignee] = useState("any");
  const [status, setStatus] = useState("any");
  const [product, setProduct] = useState("any");

  const [cb, setCb] = useState<TicketDoc[] | null>(null);
  const [cbBy, setCbBy] = useState<Map<string, ActivityDoc[]>>(new Map());
  const [cbLoaded, setCbLoaded] = useState<Set<string>>(new Set());
  useEffect(() => watchTickets(setCb, () => setCb([])), []);
  const cbIds = useMemo(() => (cb ?? []).map((t) => t.id).sort().join(","), [cb]);
  const cbById = useMemo(() => new Map((cb ?? []).map((t) => [t.id, t])), [cb]);

  const ids = useMemo(() => tasks.map((t) => t.id).sort().join(","), [tasks]);
  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  useEffect(() => {
    setByTask(new Map());
    setLoaded(new Set());
    if (!ids) return;
    const from = Timestamp.fromDate(startOfDay(day));
    const to = Timestamp.fromDate(startOfDay(addDaysISO(day, 1)));
    const unsubs = ids.split(",").map((taskId) =>
      onSnapshot(
        query(
          collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>()),
          where("createdAt", ">=", from),
          where("createdAt", "<", to),
          orderBy("createdAt", "desc")
        ),
        (s) => {
          const list = s.docs.map((d) => asUpdate(d.data())).filter((a): a is ActivityDoc => !!a);
          setByTask((m) => new Map(m).set(taskId, list));
          setLoaded((l) => new Set(l).add(taskId));
        },
        () => setLoaded((l) => new Set(l).add(taskId))
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [ids, day]);

  // The older CB tickets: their own activity, for the same day.
  useEffect(() => {
    setCbBy(new Map());
    setCbLoaded(new Set());
    if (!cbIds) return;
    const from = Timestamp.fromDate(startOfDay(day));
    const to = Timestamp.fromDate(startOfDay(addDaysISO(day, 1)));
    const unsubs = cbIds.split(",").map((id) =>
      onSnapshot(
        query(collection(db, "tickets", id, "activity").withConverter(idConverter<ActivityDoc>()), where("createdAt", ">=", from), where("createdAt", "<", to), orderBy("createdAt", "desc")),
        (s) => {
          setCbBy((m) => new Map(m).set(id, s.docs.map((d) => asCbUpdate(d.data())).filter((a): a is ActivityDoc => !!a)));
          setCbLoaded((l) => new Set(l).add(id));
        },
        () => setCbLoaded((l) => new Set(l).add(id))
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [cbIds, day]);

  const refOfTask = (t: TaskDoc): Ref => ({
    id: t.id,
    key: t.key ?? "",
    title: t.title,
    href: `${itemUrl(t.id)}?from=activity`,
    type: itemTypeOf(t) as ItemType,
    assignees: t.assigneeIds,
    status: columnNames.get(t.columnId) ?? "",
    productId: productIdOf(t, tasksById) ?? "",
    board: boardName.get(t.boardId) ?? "",
  });
  const refOfTicket = (t: TicketDoc): Ref => ({
    id: t.id,
    key: ticketKey(t.number),
    title: t.title,
    href: `/tickets/${t.id}`,
    type: "cb",
    assignees: t.assigneeId ? [t.assigneeId] : [],
    status: TICKET_STATUS_LABELS[t.status],
    productId: "",
    board: "Older tickets",
  });
  const entries: Entry[] = useMemo(() => {
    const out: Entry[] = [];
    byTask.forEach((list, taskId) => {
      const task = tasksById.get(taskId);
      if (task) list.forEach((a) => out.push({ ...a, ref: refOfTask(task) }));
    });
    cbBy.forEach((list, id) => {
      const t = cbById.get(id);
      if (t) list.forEach((a) => out.push({ ...a, ref: refOfTicket(t) }));
    });
    return out.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byTask, tasksById, cbBy, cbById, columnNames, boardName]);

  const productName = (t: TaskDoc) => productsById.get(productIdOf(t, tasksById) ?? "")?.name ?? "";
  const people = useMemo(() => [...(users ?? [])].filter((u) => u.active).sort((a, b) => (a.uid === user.uid ? -1 : b.uid === user.uid ? 1 : a.displayName.localeCompare(b.displayName))), [users, user.uid]);
  const personLabel = (uid: string, displayName: string) => (uid === user.uid ? `${displayName} (me)` : displayName);
  const statuses = useMemo(
    () => [...new Set([...tasks.map((t) => columnNames.get(t.columnId) ?? ""), ...(cb ?? []).map((t) => TICKET_STATUS_LABELS[t.status])].filter(Boolean))].sort(),
    [tasks, columnNames, cb]
  );
  const products = useMemo(() => [...new Map(tasks.map((t) => [productIdOf(t, tasksById) ?? "", productName(t)] as const).filter(([id, n]) => id && n)).entries()].sort((a, b) => a[1].localeCompare(b[1])), [tasks, tasksById, productsById]);
  const needle = q.trim().toLowerCase();
  const shown = entries.filter((a) => {
    const t = a.ref;
    if (event !== "any" && kindOf(a) !== event) return false;
    if (type !== "any" && t.type !== type) return false;
    if (person !== "any" && a.actorId !== person) return false;
    if (assignee === "none" ? t.assignees.length > 0 : assignee !== "any" && !t.assignees.includes(assignee)) return false;
    if (status !== "any" && t.status !== status) return false;
    if (product !== "any" && t.productId !== product) return false;
    if (needle && !`${t.key} ${t.title} ${a.changes.find((c) => c.field === "comment")?.text ?? ""}`.toLowerCase().includes(needle)) return false;
    return true;
  });
  const narrowed = !!needle || [event, type, person, assignee, status, product].some((v) => v !== "any");
  const clear = () => { setQ(""); setEvent("any"); setType("any"); setPerson("any"); setAssignee("any"); setStatus("any"); setProduct("any"); };
  const lab = "text-xs font-medium text-slate-600";

  const ready = (!ids || loaded.size >= ids.split(",").length) && cb !== null && (!cbIds || cbLoaded.size >= cbIds.split(",").length);
  const col = (id?: string | null) => (id && columnNames.get(id)) || "a deleted list";
  const cbStatus = (id?: string | null) => TICKET_STATUS_LABELS[id as TicketStatus] ?? id ?? "";
  const time = (a: ActivityDoc) => a.createdAt?.toDate().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Comments and status changes on all tickets, by everyone, on <strong className="font-semibold text-slate-800">{dayLabel(day)}</strong>.
        </p>
        <div className="flex items-center gap-1.5">
          <button aria-label="Previous day" onClick={() => setDay(addDaysISO(day, -1))} className="rounded-md p-1.5 text-slate-500 ring-1 ring-slate-300 hover:bg-slate-50">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <DateButton
            label="Day"
            value={day}
            max={today}
            onChange={(v) => v && v <= today && setDay(v)}
            className="h-8 rounded-lg bg-white px-2.5 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400"
          />
          <button aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDaysISO(day, 1))} className="rounded-md p-1.5 text-slate-500 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40">
            <ChevronRight className="h-4 w-4" />
          </button>
          {day !== today && (
            <button onClick={() => setDay(today)} className="rounded-md px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50">
              Today
            </button>
          )}
        </div>
      </div>

      <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 sm:max-w-xs">
          <span className={lab}>Search</span>
          <span className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ID, title or comment" className="h-9 w-full rounded-lg border-0 bg-white pl-8 pr-3 text-sm shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" />
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className={lab}>Activity</span>
          <InlineSelect className="w-44" value={event} onChange={(e) => setEvent(e.target.value as EventKind | "any")}>
            <option value="any">All</option>
            {(Object.keys(EVENT_LABELS) as EventKind[]).map((k) => <option key={k} value={k}>{EVENT_LABELS[k]}</option>)}
          </InlineSelect>
        </label>
        <label className="flex flex-col gap-1">
          <span className={lab}>Type</span>
          <InlineSelect className="w-32" value={type} onChange={(e) => setType(e.target.value as ItemType | "cb" | "any")}>
            <option value="any">All</option>
            {TICKET_TYPES.map((t) => <option key={t} value={t}>{ITEM_TYPE_PLURALS[t]}</option>)}
            <option value="cb">Older tickets</option>
          </InlineSelect>
        </label>
        <label className="flex flex-col gap-1">
          <span className={lab}>Done by</span>
          <InlineSelect className="w-44" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="any">Everyone</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{personLabel(p.uid, p.displayName)}</option>)}
          </InlineSelect>
        </label>
        <label className="flex flex-col gap-1">
          <span className={lab}>Assigned to</span>
          <InlineSelect className="w-44" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="any">All</option>
            <option value="none">Unassigned</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{personLabel(p.uid, p.displayName)}</option>)}
          </InlineSelect>
        </label>
        <label className="flex flex-col gap-1">
          <span className={lab}>Status</span>
          <InlineSelect className="w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="any">All</option>
            {statuses.map((x) => <option key={x} value={x}>{x}</option>)}
          </InlineSelect>
        </label>
        {products.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className={lab}>Product</span>
            <InlineSelect className="w-44" value={product} onChange={(e) => setProduct(e.target.value)}>
              <option value="any">All</option>
              {products.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </InlineSelect>
          </label>
        )}
        {narrowed && (
          <button type="button" onClick={clear} className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            <X className="h-4 w-4" aria-hidden />Clear filters
          </button>
        )}
      </div>

      {!ready ? (
        <div className="grid place-items-center py-12"><Spinner /></div>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
          {narrowed ? "Nothing matches these filters on this day." : "No comments or status changes on tickets this day."}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl surface">
          {shown.map((a) => {
            const actor = byId.get(a.actorId);
            const who = a.actorId === user.uid ? "You" : name(a.actorId);
            const move = a.changes.find((c) => c.field === "column" || c.field === "status");
            const comment = a.changes.find((c) => c.field === "comment")?.text;
            const link = a.ref.href;
            return (
              <li key={`${a.ref.id}-${a.id}`}>
                <Link to={link} className="flex gap-3 px-4 py-3 hover:bg-slate-50">
                  <span className="relative shrink-0">
                    <Avatar name={actor?.displayName ?? "?"} url={actor?.avatarUrl} seed={a.actorId} />
                    <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full surface">
                      {a.type === "commented" ? <MessageSquare className="h-3 w-3 text-brand-600" aria-hidden /> : <MoveRight className="h-3 w-3 text-emerald-600" aria-hidden />}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-slate-700">
                    <span className="block">
                      <strong className="font-semibold text-slate-900">{who}</strong>{" "}
                      {a.type === "commented" ? "commented on " : a.type === "created" ? "created " : move ? "moved " : "updated "}
                      {a.ref.key && <span className="mr-1 rounded bg-slate-100 px-1 py-0.5 align-middle text-[11px] font-semibold text-slate-600">{a.ref.key}</span>}
                      <strong className="font-semibold text-slate-900">{a.ref.title}</strong>
                      {move && (
                        <>
                          {" "}from <span className="font-medium">{move.field === "status" ? cbStatus(move.from) : col(move.from)}</span> to <span className="font-medium">{move.field === "status" ? cbStatus(move.to) : col(move.to)}</span>
                        </>
                      )}
                    </span>
                    {comment && <span className="mt-0.5 line-clamp-2 block text-slate-500">“{comment}”</span>}
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {a.ref.board} · {time(a)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
