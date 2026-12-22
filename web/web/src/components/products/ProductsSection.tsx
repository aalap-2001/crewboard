import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, Package } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { childrenIndex, descendantsOf, isItemDone, itemTypeOf, productUrl } from "@/lib/items";
import { useColumns, useMemberTasks, useProducts } from "@/lib/products";
import { BOARD_COLOR_CLASSES } from "@/components/board/BoardCardMenu";
import { Progress } from "@/components/tasks/ItemTree";
import { Badge, Spinner, StateMessage } from "@/components/ui";

/** Every product as a card, at the top of the Tickets tab. */
export function ProductsSection({ onNew }: { onNew: () => void }) {
  const { role } = useSignedIn();
  const { products, error: productsError } = useProducts();
  const { tasks, error: tasksError } = useMemberTasks();
  const [showArchived, setShowArchived] = useState(false);
  const isAdmin = role === "admin";
  const index = useMemo(() => childrenIndex(tasks ?? []), [tasks]);
  const columns = useColumns((tasks ?? []).map((t) => t.boardId));

  const error = productsError ?? tasksError;
  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="Products couldn't load" body={error} />;
  if (!products || !tasks) return <div className="grid place-items-center py-8"><Spinner /></div>;

  const archivedCount = products.filter((p) => p.archived).length;
  const shown = products.filter((p) => !p.archived || (isAdmin && showArchived));
  if (!products.length && !isAdmin) return null;

  return (
    <section aria-labelledby="products-h" className="mb-8 space-y-3">
      <h2 id="products-h" className="text-sm font-semibold text-slate-900">Products</h2>
      {shown.length === 0 ? (
        isAdmin && (
          <button onClick={onNew} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-slate-400 px-5 py-4 text-left hover:bg-white/60">
            <Package className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
            <span className="text-sm text-slate-600"><strong className="block font-semibold text-slate-900">Create your first product</strong>Then add epics, features, tasks, stories or bugs to it.</span>
          </button>
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const top = tasks.filter((t) => t.productId === p.id);
            const all = [...top, ...descendantsOf(top.map((t) => t.id), index)];
            const open = (type: string) => all.filter((t) => itemTypeOf(t) === type && !isItemDone(t, columns)).length;
            const bugs = open("bug");
            return (
              <li key={p.id}>
                <Link to={productUrl(p.id)} className={clsx("flex h-full flex-col rounded-2xl border-t-[4px] p-5 surface transition hover:shadow-md hover:ring-brand-400", BOARD_COLOR_CLASSES[p.color]?.top, p.archived && "opacity-60")}>
                  <span className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                    <span className="truncate">{p.name}</span>
                    {p.archived && <Badge tone="muted">Archived</Badge>}
                  </span>
                  {p.description && <span className="mt-1 line-clamp-2 text-sm text-slate-600">{p.description}</span>}
                  <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-sm text-slate-600">
                    <span>
                      {all.length} {all.length === 1 ? "ticket" : "tickets"}
                      {bugs > 0 && <span className="text-red-700"> · {bugs} open {bugs === 1 ? "bug" : "bugs"}</span>}
                    </span>
                    {all.length > 0 && <Progress done={all.filter((t) => isItemDone(t, columns)).length} total={all.length} />}
                  </span>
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
