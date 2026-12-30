import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, Archive, ArchiveRestore, Layers, Pencil, Plus, SearchX } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { updateProduct } from "@/lib/firestore";
import { ancestorsOf, byTypeThenTitle, childrenIndex, descendantsOf, isItemDone, isTicketType, itemTypeOf, itemUrl } from "@/lib/items";
import { useColumns, useMemberTasks, useProducts } from "@/lib/products";
import { useUsers } from "@/lib/users";
import { ITEM_TYPES, ITEM_TYPE_PLURALS, type ItemType } from "@/lib/types";
import { PageHeader } from "@/components/PageHeader";
import { ProductModal } from "@/components/products/ProductModal";
import { NO_FILTERS, TicketFilters, filtersActive, matchesFilters, type TicketFilterState } from "@/components/tasks/TicketFilters";
import { ProductOverview } from "@/components/products/ProductOverview";
import { CrumbBar } from "@/components/tasks/Crumbs";
import { PeopleHeadings } from "@/components/tasks/PeopleColumns";
import { ItemRowBody, ItemTree, Progress, type TreeData } from "@/components/tasks/ItemTree";
import { NewItemModal } from "@/components/tasks/NewItemModal";
import { useToast } from "@/components/Toast";
import { Alert, Button, FullPageSpinner, StateMessage } from "@/components/ui";

const TICKETS = "/my-tasks";

/** One product: its epics with everything nested inside, or a flat list of one type. */
export function ProductPage() {
  const { productId = "" } = useParams();
  const { user, role } = useSignedIn();
  const toast = useToast();
  const { products, byId, error: productsError } = useProducts();
  const { byId: usersById, users } = useUsers();
  const { tasks, error: tasksError } = useMemberTasks();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [filters, setFilters] = useState<TicketFilterState>(NO_FILTERS);
  const product = byId.get(productId);
  const isAdmin = role === "admin";
  const TICKET_TYPES = ITEM_TYPES.filter(isTicketType);
  // No filter picked yet = the Overview landing page. "all" = Everything (the full tree). A type = a flat list of that type.
  const showParam = params.get("show");
  const view: "overview" | "all" | ItemType = showParam === "all" ? "all" : (TICKET_TYPES.find((t) => t === showParam) ?? "overview");
  const show = view === "overview" || view === "all" ? null : view;

  // Tickets only (epics, features, stories, bugs): tasks are worked on, and found, on their boards.
  const tickets = useMemo(() => (tasks ?? []).filter((t) => isTicketType(itemTypeOf(t))), [tasks]);
  const index = useMemo(() => childrenIndex(tickets), [tickets]);
  const tasksById = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets]);
  // The top of the tree: tickets in this product that aren't under another ticket (every ticket carries its product).
  const top = useMemo(() => tickets.filter((t) => t.productId === productId && !(t.parentId && tasksById.has(t.parentId))).sort(byTypeThenTitle), [tickets, productId, tasksById]);
  const all = useMemo(() => [...top, ...descendantsOf(top.map((t) => t.id), index)], [top, index]);
  const columns = useColumns(all.map((t) => t.boardId));

  useEffect(() => {
    if (product) document.title = `${product.name} · OneDesk`;
  }, [product]);

  const back = { to: TICKETS, label: "Tickets" };
  const error = productsError ?? tasksError;
  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="This product couldn't load" body={error} />;
  if (!products || !tasks) return <FullPageSpinner />;
  if (!product) {
    return <StateMessage icon={SearchX} title="This product doesn't exist" body="The link may be wrong." action={<Link to={TICKETS} className="text-sm font-semibold text-brand-600">Back to Tickets</Link>} />;
  }

  const data: TreeData = { index, columns, usersById, href: (t) => itemUrl(t.id), peopleColumns: true };
  // Any filter turns Everything and the type tabs into a flat list of what matches, whatever its type.
  const narrowed = filtersActive(filters);
  const passes = (t: (typeof all)[number]) =>
    matchesFilters({ assignees: t.assigneeIds, owner: t.ownerId ?? t.createdBy, status: columns.get(t.columnId)?.name ?? "", priority: t.priority, dueDate: t.dueDate, done: isItemDone(t, columns) }, filters);
  const flat = view !== "overview" && (show || narrowed) ? all.filter((t) => (!show || itemTypeOf(t) === show) && passes(t)).sort(byTypeThenTitle) : [];
  const statuses = [...new Set(all.map((t) => columns.get(t.columnId)?.name ?? "").filter(Boolean))].sort();
  const setArchived = async (archived: boolean) => {
    try {
      await updateProduct(product.id, { archived });
      toast(archived ? "Product archived. You can restore it any time." : "Product restored");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <>
      <CrumbBar back={back} crumbs={[{ to: TICKETS, label: "Tickets" }, { label: product.name, type: "product" }]} />
      <PageHeader
        title={product.name}
        subtitle={product.description ? <span className="whitespace-pre-line">{product.description}</span> : undefined}
        className="mb-5"
        actions={
          <>
            {isAdmin && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>}
            {isAdmin && <Button variant="secondary" icon={product.archived ? ArchiveRestore : Archive} onClick={() => void setArchived(!product.archived)}>{product.archived ? "Restore" : "Archive"}</Button>}
            {!product.archived && <Button icon={Plus} onClick={() => setCreating(true)}>New ticket</Button>}
          </>
        }
      />
      {product.archived && <div className="mb-4"><Alert tone="info">This product is archived. {isAdmin ? "Restore it to add tickets." : "Ask an admin to restore it if it's needed again."}</Alert></div>}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1">
          {(["overview", "all", ...TICKET_TYPES] as const).map((t) => (
            <button
              key={t}
              aria-pressed={view === t}
              onClick={() => setParams(t === "overview" ? {} : { show: t }, { replace: true })}
              className={clsx("rounded-md px-3 py-1.5 text-sm font-semibold", view === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
            >
              {t === "overview" ? "Overview" : t === "all" ? "Everything" : ITEM_TYPE_PLURALS[t]}
              {t !== "overview" && <span className="ml-1 text-xs text-slate-500">{t === "all" ? all.length : all.filter((x) => itemTypeOf(x) === t).length}</span>}
            </button>
          ))}
        </div>
        {all.length > 0 && view !== "overview" && <Progress done={all.filter((t) => isItemDone(t, columns)).length} total={all.length} />}
      </div>

      {all.length > 0 && view !== "overview" && (
        <div className="mb-4">
          <TicketFilters value={filters} onChange={setFilters} people={users ?? []} statuses={statuses} meId={user.uid} />
        </div>
      )}

      {all.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300">
          <StateMessage icon={Layers} title="Nothing here yet" body="Add an epic, feature, story or bug." action={product.archived ? undefined : <Button icon={Plus} onClick={() => setCreating(true)}>New ticket</Button>} />
        </div>
      ) : view === "overview" ? (
        <ProductOverview epics={top.filter((t) => itemTypeOf(t) === "epic")} all={all} data={data} columns={columns} usersById={usersById} />
      ) : show || narrowed ? (
        flat.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">{narrowed ? "Nothing matches these filters." : `No ${ITEM_TYPE_PLURALS[show!].toLowerCase()} in this product yet.`}</p>
        ) : (
          <div className="overflow-hidden rounded-xl surface">
            <PeopleHeadings className="hidden px-4 lg:flex" />
            <ul className="divide-y divide-slate-100">
              {flat.map((t) => (
                <li key={t.id}>
                  <Link to={itemUrl(t.id)} className="flex items-center gap-2.5 px-4 py-2.5 hover:bg-white/60">
                    <ItemRowBody task={t} data={data} path={ancestorsOf(t, tasksById).map((a) => a.title).join(" › ")} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <ItemTree key={product.id} label={`Everything in ${product.name}`} roots={top} data={data} openTo={0} />
      )}

      <NewItemModal open={creating} onClose={() => setCreating(false)} defaultType="epic" productId={product.id} defaultBoardId={top[0]?.boardId} />
      {isAdmin && <ProductModal open={editing} onClose={() => setEditing(false)} product={product} />}
    </>
  );
}
