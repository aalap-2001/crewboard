import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, ArrowUpRight, Package, Sparkles, X } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { todayISO } from "@/lib/dates";
import { convertLabelsToProducts, watchAllBoards } from "@/lib/firestore";
import { isItemDone, itemTypeOf, productIdOf, productUrl } from "@/lib/items";
import { useColumns, useMemberTasks, useProducts } from "@/lib/products";
import type { BoardDoc } from "@/lib/types";
import { BOARD_COLOR_CLASSES } from "@/components/board/BoardCardMenu";
import { useToast } from "@/components/Toast";
import { Alert, Badge, Button, Spinner, StateMessage } from "@/components/ui";

/**
 * Every product as a card at the top of the Tickets page: my open tickets and everyone's, per product.
 * Click a card to show only that product in the list below.
 */
export function ProductsSection({ onNew, selected, onSelect }: { onNew: () => void; selected: string | null; onSelect: (id: string | null) => void }) {
  const { user, role } = useSignedIn();
  const { products, error: productsError } = useProducts();
  const { tasks, error: tasksError } = useMemberTasks();
  const [showArchived, setShowArchived] = useState(false);
  const isAdmin = role === "admin";
  const columns = useColumns((tasks ?? []).map((t) => t.boardId));

  const counts = useMemo(() => {
    const byId = new Map((tasks ?? []).map((t) => [t.id, t]));
    const today = todayISO();
    const out = new Map<string, { mine: number; total: number; overdue: number; epics: number }>();
    for (const t of tasks ?? []) {
      // Tickets only: tasks aren't counted here.
      if (itemTypeOf(t) === "task") continue;
      const pid = productIdOf(t, byId);
      if (!pid) continue;
      const c = out.get(pid) ?? { mine: 0, total: 0, overdue: 0, epics: 0 };
      if (itemTypeOf(t) === "epic") c.epics++;
      else if (!isItemDone(t, columns)) {
        c.total++;
        if (t.assigneeIds.includes(user.uid) || (t.ownerId ?? t.createdBy) === user.uid) c.mine++;
        if (t.dueDate && t.dueDate < today) c.overdue++;
      }
      out.set(pid, c);
    }
    return out;
  }, [tasks, columns, user.uid]);

  const error = productsError ?? tasksError;
  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="Products couldn't load" body={error} />;
  if (!products || !tasks) return <div className="grid place-items-center py-8"><Spinner /></div>;

  const archivedCount = products.filter((p) => p.archived).length;
  const shown = products.filter((p) => !p.archived || (isAdmin && showArchived));
  const picked = products.find((p) => p.id === selected);
  if (!products.length && !isAdmin) return null;

  return (
    <section aria-labelledby="products-h" className="mb-8 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="products-h" className="text-sm font-semibold text-slate-900">Products</h2>
        {picked && (
          <button onClick={() => onSelect(null)} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100">
            Showing {picked.name} <X className="h-3.5 w-3.5" aria-hidden /> <span className="sr-only">Show all products</span>
          </button>
        )}
      </div>
      {isAdmin && <LabelsToProducts />}
      {shown.length === 0 ? (
        isAdmin && (
          <button onClick={onNew} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-slate-400 px-5 py-4 text-left hover:bg-white/60">
            <Package className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
            <span className="text-sm text-slate-600"><strong className="block font-semibold text-slate-900">Create your first product</strong>Then put each epic in a product.</span>
          </button>
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const c = counts.get(p.id) ?? { mine: 0, total: 0, overdue: 0, epics: 0 };
            const on = selected === p.id;
            return (
              <li key={p.id} className="relative">
                <button
                  onClick={() => onSelect(on ? null : p.id)}
                  aria-pressed={on}
                  className={clsx("flex h-full w-full flex-col rounded-2xl border-t-[4px] p-4 text-left surface transition hover:shadow-md", BOARD_COLOR_CLASSES[p.color]?.top, on && "ring-2 ring-brand-500", p.archived && "opacity-60")}
                >
                  <span className="flex items-center gap-2 pr-7 text-base font-semibold text-slate-900">
                    <span className="truncate">{p.name}</span>
                    {p.archived && <Badge tone="muted">Archived</Badge>}
                  </span>
                  {p.description && <span className="mt-0.5 line-clamp-1 text-xs text-slate-600">{p.description}</span>}
                  <span className="mt-3 flex items-end gap-5">
                    <span>
                      <span className="block text-2xl font-bold tabular-nums text-slate-900">{c.mine}</span>
                      <span className="text-xs text-slate-600">Mine</span>
                    </span>
                    <span>
                      <span className="block text-2xl font-bold tabular-nums text-slate-900">{c.total}</span>
                      <span className="text-xs text-slate-600">Total open</span>
                    </span>
                    <span className="ml-auto text-right text-xs text-slate-600">
                      {c.overdue > 0 && <span className="block font-semibold text-red-700">{c.overdue} overdue</span>}
                      <span className="block">{c.epics} {c.epics === 1 ? "epic" : "epics"}</span>
                    </span>
                  </span>
                </button>
                <Link to={productUrl(p.id)} aria-label={`Open ${p.name}`} title="Open product" className="absolute right-3 top-3 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {isAdmin && archivedCount > 0 && (
        <button onClick={() => setShowArchived(!showArchived)} className="text-sm font-semibold text-brand-700 hover:underline">
          {showArchived ? "Hide archived products" : `Show archived products (${archivedCount})`}
        </button>
      )}
    </section>
  );
}

/** Admins: board labels that aren't products yet can be turned into products in one click. */
function LabelsToProducts() {
  const { user } = useSignedIn();
  const { products } = useProducts();
  const toast = useToast();
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => watchAllBoards(setBoards, () => undefined), []);

  const missing = useMemo(() => {
    const have = new Set((products ?? []).map((p) => p.name.trim().toLowerCase()));
    const names = new Map<string, string>();
    boards.forEach((b) => b.labels.forEach((l) => { const k = l.name.trim().toLowerCase(); if (k && !have.has(k)) names.set(k, l.name.trim()); }));
    return [...names.values()];
  }, [boards, products]);
  if (!products || missing.length === 0) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await convertLabelsToProducts(user.uid);
      toast(`${r.products} ${r.products === 1 ? "product" : "products"} created, ${r.items} ${r.items === 1 ? "epic" : "epics"} put in a product`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-200">
      <div className="flex flex-wrap items-center gap-3">
        <Sparkles className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-slate-700">
          <strong className="font-semibold text-slate-900">Labels are now products.</strong> Turn your board labels ({missing.slice(0, 6).join(", ")}{missing.length > 6 ? ", …" : ""}) into products, and put the epics that carried them into the right product.
        </p>
        <Button size="sm" loading={busy} onClick={() => void run()}>Turn into products</Button>
      </div>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </div>
  );
}
