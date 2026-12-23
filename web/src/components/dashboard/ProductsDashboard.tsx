import { useMemo, useState } from "react";
import clsx from "clsx";
import { Package } from "lucide-react";
import { addDaysISO, formatDate, todayISO } from "@/lib/dates";
import { childrenIndex, descendantsOf, itemTypeOf, productIdOf } from "@/lib/items";
import { useProducts } from "@/lib/products";
import type { BoardDoc, ColumnDoc, ProductDoc, TaskDoc, UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { DueChip, LABEL_CLASSES } from "@/components/chips";
import { Modal } from "@/components/Modal";
import { SelectField } from "@/components/ui";

type Period = "month" | "week" | "quarter" | "next30" | "all";
const PERIODS: [Period, string][] = [["month", "This month"], ["week", "This week"], ["quarter", "This quarter"], ["next30", "Next 30 days"], ["all", "All dates"]];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The dates a "target" covers. Null means every date. */
function rangeOf(p: Period, today: string): [string, string] | null {
  const d = new Date(`${today}T00:00:00`);
  if (p === "all") return null;
  if (p === "next30") return [today, addDaysISO(today, 30)];
  if (p === "week") {
    const start = addDaysISO(today, -((d.getDay() + 6) % 7));
    return [start, addDaysISO(start, 6)];
  }
  if (p === "month") return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  const q = Math.floor(d.getMonth() / 3) * 3;
  return [iso(new Date(d.getFullYear(), q, 1)), iso(new Date(d.getFullYear(), q + 3, 0))];
}

interface Stat { total: number; open: number; overdue: number; due: TaskDoc[]; dueDone: number; items: TaskDoc[] }
const pct = (s: Stat) => (s.due.length ? Math.round((s.dueDone / s.due.length) * 100) : null);

const card = "rounded-xl surface";

/** Admin view: tickets, target completion and epics, by product and by person, with filters. */
export function ProductsDashboard({
  tasks, boardFilter, people, columns, boardsById, onOpen,
}: {
  tasks: TaskDoc[];
  boardFilter: string;
  people: UserDoc[];
  columns: Map<string, ColumnDoc>;
  boardsById: Map<string, BoardDoc>;
  onOpen: (t: TaskDoc) => void;
}) {
  const { products } = useProducts();
  const [productF, setProductF] = useState("all");
  const [personF, setPersonF] = useState("all");
  const [period, setPeriod] = useState<Period>("month");
  const [focus, setFocus] = useState<{ title: string; items: TaskDoc[] } | null>(null);

  const today = todayISO();
  const range = rangeOf(period, today);
  const isDone = (t: TaskDoc) => t.done || !!columns.get(t.columnId)?.isDone;
  const productsById = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);

  const base = useMemo(
    () => tasks.filter((t) => !t.deleted && boardsById.has(t.boardId) && (boardFilter === "all" || t.boardId === boardFilter)),
    [tasks, boardsById, boardFilter]
  );
  const byId = useMemo(() => new Map(base.map((t) => [t.id, t])), [base]);
  const tickets = useMemo(() => base.filter((t) => itemTypeOf(t) !== "epic").map((t) => ({ t, pid: productIdOf(t, byId) })), [base, byId]);

  const stat = (items: TaskDoc[]): Stat => {
    const due = items.filter((t) => t.dueDate && (!range || (t.dueDate >= range[0] && t.dueDate <= range[1])));
    const open = items.filter((t) => !isDone(t));
    return {
      total: items.length, open: open.length, overdue: open.filter((t) => t.dueDate && t.dueDate < today).length,
      due, dueDone: due.filter(isDone).length, items,
    };
  };
  const inProduct = (pid: string | null) => productF === "all" || (productF === "none" ? !pid : pid === productF);
  const ofPerson = (t: TaskDoc) => personF === "all" || (personF === "none" ? t.assigneeIds.length === 0 : t.assigneeIds.includes(personF));

  const scope = useMemo(() => stat(tickets.filter(({ t, pid }) => inProduct(pid) && ofPerson(t)).map((x) => x.t)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tickets, productF, personF, period, columns]);

  const productRows = useMemo(() => {
    const rows = (products ?? []).filter((p) => !p.archived || tickets.some((x) => x.pid === p.id)).map((p) => ({
      key: p.id, product: p as ProductDoc | null,
      s: stat(tickets.filter((x) => x.pid === p.id && ofPerson(x.t)).map((x) => x.t)),
    }));
    const none = stat(tickets.filter((x) => !x.pid && ofPerson(x.t)).map((x) => x.t));
    return none.total ? [...rows, { key: "none", product: null, s: none }] : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, tickets, personF, period, columns]);

  const personRows = useMemo(() => {
    const items = tickets.filter((x) => inProduct(x.pid)).map((x) => x.t);
    const rows = people.map((u) => ({ key: u.uid, user: u as UserDoc | null, s: stat(items.filter((t) => t.assigneeIds.includes(u.uid))) })).filter((r) => r.s.total > 0);
    const none = stat(items.filter((t) => t.assigneeIds.length === 0));
    rows.sort((a, b) => b.s.open - a.s.open || (a.user?.displayName ?? "").localeCompare(b.user?.displayName ?? ""));
    return none.total ? [...rows, { key: "none", user: null, s: none }] : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickets, people, productF, period, columns]);

  const epics = useMemo(() => {
    const index = childrenIndex(base);
    return base
      .filter((t) => itemTypeOf(t) === "epic" && (productF === "all" || (productF === "none" ? !t.productId : t.productId === productF)))
      .map((e) => {
        const kids = descendantsOf([e.id], index).filter((k) => itemTypeOf(k) !== "epic");
        return { e, kids, done: kids.filter(isDone).length };
      })
      .sort((a, b) => (a.e.productId ?? "~").localeCompare(b.e.productId ?? "~") || (a.e.dueDate ?? "9999").localeCompare(b.e.dueDate ?? "9999"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, productF, columns]);

  const tiles: { label: string; value: string; tone?: string; items: TaskDoc[] | null }[] = [
    { label: "Tickets", value: String(scope.total), items: scope.items },
    { label: "Open", value: String(scope.open), items: scope.items.filter((t) => !isDone(t)) },
    { label: "Overdue", value: String(scope.overdue), tone: scope.overdue ? "text-red-600" : undefined, items: scope.items.filter((t) => !isDone(t) && t.dueDate && t.dueDate < today) },
    { label: range ? "Due in period" : "With a due date", value: String(scope.due.length), items: scope.due },
    { label: "Target completion", value: pct(scope) === null ? "—" : `${pct(scope)}%`, tone: "text-emerald-700", items: scope.due.filter(isDone) },
  ];

  const open = (title: string, items: TaskDoc[]) => setFocus({ title, items });
  const periodLabel = PERIODS.find(([p]) => p === period)?.[1].toLowerCase() ?? "";
  const productOptions = (products ?? []).filter((p) => !p.archived || tickets.some((x) => x.pid === p.id));

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className={clsx(card, "flex flex-wrap items-end gap-3 p-4")}>
        <SelectField label="Product" className="w-52" value={productF} onChange={(e) => setProductF(e.target.value)}>
          <option value="all">All products</option>
          {productOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="none">No product</option>
        </SelectField>
        <SelectField label="Person" className="w-52" value={personF} onChange={(e) => setPersonF(e.target.value)}>
          <option value="all">Everyone</option>
          {people.map((u) => <option key={u.uid} value={u.uid}>{u.displayName}</option>)}
          <option value="none">Unassigned</option>
        </SelectField>
        <SelectField label="Target period (by due date)" className="w-52" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
          {PERIODS.map(([p, label]) => <option key={p} value={p}>{label}</option>)}
        </SelectField>
        <p className="min-w-0 flex-1 text-xs text-slate-600 sm:text-right">
          {range ? `Target = tickets due ${formatDate(range[0])} to ${formatDate(range[1])}.` : "Target = every ticket with a due date."} Completion is how many of them are done.
        </p>
      </div>

      {/* Numbers for the current filter */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <button key={t.label} onClick={() => t.items && open(`${t.label} (${t.items.length})`, t.items)} className={clsx(card, "p-4 text-left transition hover:ring-brand-300")}>
            <span className="text-sm text-slate-600">{t.label}</span>
            <span className={clsx("mt-1 block text-3xl font-bold tabular-nums", t.tone ?? "text-slate-900")}>{t.value}</span>
          </button>
        ))}
      </div>

      {/* By product */}
      <section className={card} aria-labelledby="pd-products">
        <h2 id="pd-products" className="border-b border-slate-100 px-4 py-3 font-semibold">By product</h2>
        {productRows.length === 0 ? (
          <p className="px-4 py-4 text-sm text-slate-600">No products yet. Admins create them with New product on the Tickets page.</p>
        ) : (
          <StatTable
            head="Product"
            rows={productRows.map((r) => ({
              key: r.key, s: r.s, active: productF === r.key,
              name: (
                <span className="flex min-w-0 items-center gap-2">
                  <span className={clsx("h-2.5 w-2.5 shrink-0 rounded-full", r.product ? LABEL_CLASSES[r.product.color]?.dot : "bg-slate-300")} aria-hidden />
                  <span className="truncate font-medium text-slate-900">{r.product?.name ?? "No product"}</span>
                </span>
              ),
              onName: () => setProductF(productF === r.key ? "all" : r.key),
              nameHint: "Show only this product",
            }))}
            onCell={(title, items) => open(title, items)}
            periodLabel={periodLabel}
            isDone={isDone}
          />
        )}
      </section>

      {/* By person */}
      <section className={card} aria-labelledby="pd-people">
        <h2 id="pd-people" className="border-b border-slate-100 px-4 py-3 font-semibold">
          By person{productF !== "all" && <span className="ml-2 text-sm font-normal text-slate-600">in {productF === "none" ? "no product" : productsById.get(productF)?.name}</span>}
        </h2>
        {personRows.length === 0 ? (
          <p className="px-4 py-4 text-sm text-slate-600">No tickets here yet.</p>
        ) : (
          <StatTable
            head="Person"
            rows={personRows.map((r) => ({
              key: r.key, s: r.s, active: personF === r.key,
              name: (
                <span className="flex min-w-0 items-center gap-2">
                  {r.user ? <Avatar name={r.user.displayName} url={r.user.avatarUrl} seed={r.user.uid} size="sm" /> : <span className="h-6 w-6 shrink-0 rounded-full bg-slate-200" aria-hidden />}
                  <span className="truncate font-medium text-slate-900">{r.user?.displayName ?? "Unassigned"}</span>
                </span>
              ),
              onName: () => setPersonF(personF === r.key ? "all" : r.key),
              nameHint: "Show only this person",
            }))}
            onCell={(title, items) => open(title, items)}
            periodLabel={periodLabel}
            isDone={isDone}
          />
        )}
      </section>

      {/* Epics on a timeline */}
      <EpicRoadmap epics={epics} productsById={productsById} today={today} onOpen={onOpen} />

      <Modal open={!!focus} onClose={() => setFocus(null)} title={focus?.title ?? ""} size="lg">
        {focus && (
          focus.items.length === 0 ? <p className="text-sm text-slate-600">Nothing here.</p> : (
            <ul className="-mx-2 divide-y divide-slate-100">
              {[...focus.items].sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")).map((t) => {
                const prod = productsById.get(productIdOf(t, byId) ?? "");
                return (
                  <li key={t.id}>
                    <button onClick={() => { setFocus(null); onOpen(t); }} className="flex w-full items-center gap-3 px-2 py-2.5 text-left hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className={clsx("block truncate text-sm font-semibold", isDone(t) ? "text-slate-500 line-through" : "text-slate-900")}>{t.title}</span>
                        <span className="block truncate text-xs text-slate-600">{[prod?.name, boardsById.get(t.boardId)?.name, columns.get(t.columnId)?.name].filter(Boolean).join(" · ")}</span>
                      </span>
                      <DueChip dueDate={t.dueDate} done={isDone(t)} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </Modal>
    </div>
  );
}

function StatTable({
  head, rows, onCell, periodLabel, isDone,
}: {
  head: string;
  isDone: (t: TaskDoc) => boolean;
  rows: { key: string; s: Stat; name: React.ReactNode; active: boolean; onName: () => void; nameHint: string }[];
  onCell: (title: string, items: TaskDoc[]) => void;
  periodLabel: string;
}) {
  const today = todayISO();
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-600">
            <th className="px-4 py-2">{head}</th>
            <th className="px-2 py-2 text-right">Tickets</th>
            <th className="px-2 py-2 text-right">Open</th>
            <th className="px-2 py-2 text-right">Overdue</th>
            <th className="px-2 py-2 text-right">Due {periodLabel}</th>
            <th className="px-2 py-2 text-right">Done</th>
            <th className="w-44 px-4 py-2">Target completion</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => {
            const p = pct(r.s);
            return (
              <tr key={r.key} className={clsx(r.active && "bg-brand-50/60")}>
                <td className="max-w-[16rem] px-4 py-2.5">
                  <button onClick={r.onName} title={r.nameHint} aria-pressed={r.active} className="flex w-full min-w-0 text-left hover:underline">{r.name}</button>
                </td>
                <Num value={r.s.total} items={r.s.items} title="Tickets" onCell={onCell} />
                <Num value={r.s.open} items={r.s.items.filter((t) => !isDone(t))} title="Open" onCell={onCell} />
                <Num value={r.s.overdue} items={r.s.items.filter((t) => !isDone(t) && t.dueDate && t.dueDate < today)} title="Overdue" onCell={onCell} tone={r.s.overdue ? "font-semibold text-red-700" : undefined} />
                <Num value={r.s.due.length} items={r.s.due} title={`Due ${periodLabel}`} onCell={onCell} />
                <Num value={r.s.dueDone} items={r.s.due.filter(isDone)} title="Done" onCell={onCell} />
                <td className="px-4 py-2.5">
                  {p === null ? <span className="text-xs text-slate-500">Nothing due</span> : (
                    <span className="flex items-center gap-2">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"><span className={clsx("block h-full rounded-full", p >= 100 ? "bg-emerald-600" : p >= 50 ? "bg-brand-600" : "bg-amber-500")} style={{ width: `${p}%` }} /></span>
                      <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-700">{p}%</span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Num({ value, items, title, onCell, tone }: { value: number; items: TaskDoc[]; title: string; onCell: (title: string, items: TaskDoc[]) => void; tone?: string }) {
  return (
    <td className="px-2 py-2.5 text-right tabular-nums">
      {value > 0 ? (
        <button onClick={() => onCell(`${title} (${items.length})`, items)} className={clsx("rounded px-1.5 py-0.5 hover:bg-slate-100", tone)}>{value}</button>
      ) : <span className="px-1.5 text-slate-400">0</span>}
    </td>
  );
}

function EpicRoadmap({
  epics, productsById, today, onOpen,
}: {
  epics: { e: TaskDoc; kids: TaskDoc[]; done: number }[];
  productsById: Map<string, ProductDoc>;
  today: string;
  onOpen: (t: TaskDoc) => void;
}) {
  const day = (s: string) => Math.round(new Date(`${s}T00:00:00`).getTime() / 86400000);
  const startOf = (e: TaskDoc) => (e.createdAt ? iso(e.createdAt.toDate()) : today);
  const { min, span, months } = useMemo(() => {
    const dates = [today, ...epics.flatMap(({ e }) => [startOf(e), ...(e.dueDate ? [e.dueDate] : [])])];
    const lo = day(dates.reduce((a, b) => (a < b ? a : b))) - 3;
    const hi = day(dates.reduce((a, b) => (a > b ? a : b))) + 7;
    const first = new Date(lo * 86400000 + new Date().getTimezoneOffset() * 60000);
    const ticks: { label: string; at: number }[] = [];
    for (let d = new Date(first.getFullYear(), first.getMonth() + 1, 1), n = 0; day(iso(d)) < hi && n < 24; d = new Date(d.getFullYear(), d.getMonth() + 1, 1), n++) {
      ticks.push({ label: d.toLocaleDateString("en-US", { month: "short", year: d.getMonth() === 0 ? "numeric" : undefined }), at: day(iso(d)) });
    }
    return { min: lo, span: Math.max(1, hi - lo), months: ticks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epics, today]);
  const x = (d: number) => `${Math.min(100, Math.max(0, ((d - min) / span) * 100))}%`;

  return (
    <section className={card} aria-labelledby="pd-epics">
      <h2 id="pd-epics" className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-semibold">
        Roadmap: epics by product
        <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold text-slate-600">{epics.length}</span>
      </h2>
      {epics.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-600">No epics here yet. Each epic is placed in a product when it is created.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[720px] px-4 pb-4 pt-2">
            <div className="flex items-end gap-4 pb-1 text-[11px] text-slate-500">
              <span className="w-64 shrink-0" />
              <span className="relative h-4 flex-1">
                {months.map((m) => <span key={m.at} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: x(m.at) }}>{m.label}</span>)}
              </span>
            </div>
            <ul className="space-y-1">
              {epics.map(({ e, kids, done }) => {
                const product = productsById.get(e.productId ?? "");
                const progress = kids.length ? Math.round((done / kids.length) * 100) : 0;
                const s = day(startOf(e));
                const end = e.dueDate ? day(e.dueDate) : day(today);
                const late = !!e.dueDate && e.dueDate < today && progress < 100;
                const dot = product ? LABEL_CLASSES[product.color]?.dot ?? "bg-slate-400" : "bg-slate-300";
                return (
                  <li key={e.id} className="flex items-center gap-4">
                    <button onClick={() => onOpen(e)} className="flex w-64 shrink-0 items-center gap-2 rounded-md py-1 text-left hover:bg-slate-50">
                      <Package className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-slate-900">{e.title}</span>
                        <span className="block truncate text-xs text-slate-600">{product?.name ?? "No product"} · {done}/{kids.length} done{e.dueDate ? ` · due ${formatDate(e.dueDate)}` : " · no target date"}</span>
                      </span>
                    </button>
                    <span className="relative h-6 flex-1 rounded bg-slate-100/80" title={`${progress}% done`}>
                      {months.map((m) => <span key={m.at} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: x(m.at) }} aria-hidden />)}
                      <span
                        className={clsx("absolute inset-y-1 overflow-hidden rounded", late ? "bg-red-200" : "bg-slate-300", !e.dueDate && "opacity-60")}
                        style={{ left: x(s), width: `max(0.75rem, calc(${x(Math.max(end, s))} - ${x(s)}))` }}
                      >
                        <span className={clsx("block h-full", late ? "bg-red-500" : dot)} style={{ width: `${progress}%` }} />
                      </span>
                      <span className="absolute inset-y-0 w-0.5 bg-brand-600" style={{ left: x(day(today)) }} title="Today" aria-hidden />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
