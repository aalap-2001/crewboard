import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, Package, Plus } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchMyBoards, watchTasksFor } from "@/lib/firestore";
import { itemTypeOf } from "@/lib/items";
import { errorMessage } from "@/lib/api";
import { useColumns } from "@/lib/products";
import { WORKSPACE_STUB } from "@/lib/workspace";
import type { BoardDoc, TaskDoc } from "@/lib/types";
import { Button, Spinner, StateMessage } from "@/components/ui";
import { ProductModal } from "@/components/products/ProductModal";
import { ProductsSection } from "@/components/products/ProductsSection";
import { NewItemModal } from "@/components/tasks/NewItemModal";
import { KeyBackfill } from "@/components/tasks/KeyBackfill";
import { TicketList } from "@/components/tasks/TicketList";
import { MyUpdates } from "@/components/MyUpdates";
import { PageHeader } from "@/components/PageHeader";

const TABS = [["tickets", "Overview"], ["activity", "Activity"]] as const;
type View = (typeof TABS)[number][0];
const SUBTITLES: Record<View, string> = {
  tickets: "Products, and the epics, features, stories and bugs inside them.",
  activity: "What happened on your tickets.",
};

export function MyTasksPage() {
  const { user, role } = useSignedIn();
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  const [creating, setCreating] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [productId, setProductId] = useState<string | null>(null);
  // The tab is in the address (?view=activity), so links and the browser's back button return to it.
  const [params, setParams] = useSearchParams();
  const v = params.get("view");
  // "updates" is the Activity tab's old name; links saved before the rename still work.
  const view: View = v === "activity" || v === "updates" ? "activity" : "tickets";
  const isAdmin = role === "admin";

  useEffect(() => watchMyBoards(user.uid, setBoards, () => undefined), [user.uid]);

  return (
    <>
      <PageHeader
        title="Tickets"
        subtitle={SUBTITLES[view]}
        className="mb-5"
        actions={
          <>
            {isAdmin && <Button variant="secondary" icon={Package} onClick={() => setCreatingProduct(true)}>New product</Button>}
            <Button icon={Plus} onClick={() => setCreating(true)}>New ticket</Button>
          </>
        }
      />
      {isAdmin && <KeyBackfill />}
      <NewItemModal open={creating} onClose={() => setCreating(false)} />
      {isAdmin && <ProductModal open={creatingProduct} onClose={() => setCreatingProduct(false)} />}

      <div role="tablist" aria-label="Tickets view" className="flex gap-5 border-b border-slate-200">
        {TABS.map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={view === t}
            onClick={() => setParams(t === "tickets" ? {} : { view: t }, { replace: true })}
            className={clsx("-mb-px border-b-2 px-1 pb-2 text-sm font-semibold", view === t ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {view === "activity" ? (
          <ActivityTab boards={boards} />
        ) : (
          <>
            <ProductsSection onNew={() => setCreatingProduct(true)} selected={productId} onSelect={setProductId} />
            <TicketList boards={boards} productId={productId} />
          </>
        )}
      </div>
    </>
  );
}

/** Comments and status changes on what's assigned to me or mentions me. */
function ActivityTab({ boards }: { boards: BoardDoc[] }) {
  const { user } = useSignedIn();
  const [assigned, setAssigned] = useState<TaskDoc[] | null>(null);
  const [mentioned, setMentioned] = useState<TaskDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onErr = (e: { message: string }) => setError(errorMessage(e));
    const unsubs = [watchTasksFor("assigneeIds", user.uid, setAssigned, onErr), watchTasksFor("mentionedUserIds", user.uid, setMentioned, onErr)];
    return () => unsubs.forEach((u) => u());
  }, [user.uid]);

  const boardName = useMemo(() => new Map([...boards.map((b) => [b.id, b.name] as const), [WORKSPACE_STUB.id, WORKSPACE_STUB.name] as const]), [boards]);
  // Each once, and only from boards I can still open.
  const tasks = useMemo(
    // Tickets only: tasks are worked on, and followed, on their boards.
    () => [...new Map([...(assigned ?? []), ...(mentioned ?? [])].map((t) => [t.id, t])).values()].filter((t) => boardName.has(t.boardId) && !t.deleted && itemTypeOf(t) !== "task"),
    [assigned, mentioned, boardName]
  );
  const columns = useColumns(tasks.map((t) => t.boardId));
  const columnNames = useMemo(() => new Map([...columns].map(([id, c]) => [id, c.name])), [columns]);

  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="Activity couldn't load" body={error} />;
  if (!assigned || !mentioned) return <div className="grid place-items-center py-16"><Spinner /></div>;
  return <MyUpdates tasks={tasks} boardName={boardName} columnNames={columnNames} />;
}
