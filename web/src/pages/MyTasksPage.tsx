import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, Package, Plus } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchMyBoards } from "@/lib/firestore";
import { isTicketType, itemTypeOf } from "@/lib/items";
import { useColumns, useMemberTasks } from "@/lib/products";
import { WORKSPACE_STUB } from "@/lib/workspace";
import type { BoardDoc } from "@/lib/types";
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
  activity: "Comments and status changes on every ticket.",
};

export function MyTasksPage() {
  const { user, role } = useSignedIn();
  const [boards, setBoards] = useState<BoardDoc[]>([]);
  const [creating, setCreating] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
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
            <ProductsSection onNew={() => setCreatingProduct(true)} />
            <TicketList boards={boards} />
          </>
        )}
      </div>
    </>
  );
}

/** Comments and status changes on every ticket I can open, by anyone. */
function ActivityTab({ boards }: { boards: BoardDoc[] }) {
  const { tasks: member, error } = useMemberTasks();
  const boardName = useMemo(() => new Map([...boards.map((b) => [b.id, b.name] as const), [WORKSPACE_STUB.id, WORKSPACE_STUB.name] as const]), [boards]);
  // Tickets only: tasks are worked on, and followed, on their boards.
  const tasks = useMemo(() => (member ?? []).filter((t) => !t.deleted && isTicketType(itemTypeOf(t))), [member]);
  const columns = useColumns(tasks.map((t) => t.boardId));
  const columnNames = useMemo(() => new Map([...columns].map(([id, c]) => [id, c.name])), [columns]);

  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="Activity couldn't load" body={error} />;
  if (!member) return <div className="grid place-items-center py-16"><Spinner /></div>;
  return <MyUpdates tasks={tasks} boardName={boardName} columnNames={columnNames} />;
}
