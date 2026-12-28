import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, Columns3, Lock, LogIn, SearchX } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { watchTask } from "@/lib/firestore";
import { ancestorsOf, itemTypeOf, itemUrl, productUrl } from "@/lib/items";
import { useProducts } from "@/lib/products";
import { ITEM_TYPE_LABELS, type TaskDoc } from "@/lib/types";
import { BoardContext, type BoardData } from "@/components/board/BoardContext";
import { taskUrl } from "@/components/board/TaskCard";
import { useBoardData } from "@/components/board/useBoardData";
import { TaskActions, TaskBody } from "@/components/task/TaskPanel";
import { CrumbBar, type Crumb } from "@/components/tasks/Crumbs";
import { FullPageSpinner, StateMessage } from "@/components/ui";

const linkCls = "text-sm font-semibold text-brand-600";

/** The full page for one epic, feature, task, story or bug: /items/:taskId. */
export function ItemPage() {
  const { taskId = "" } = useParams();
  const { user } = useSignedIn();
  const [boardId, setBoardId] = useState("");
  const [lookup, setLookup] = useState<"loading" | "found" | "missing">("loading");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const { board, data, error } = useBoardData(boardId, itemUrl);
  const latest = useRef<BoardData | null>(null);
  latest.current = data;

  useEffect(() => {
    window.scrollTo(0, 0);
    setLookupError(null);
    // Moving around inside one board: the item is already here, so there's nothing to look up.
    if (latest.current?.tasksById.has(taskId)) return setLookup("found");
    setLookup("loading");
    return watchTask(
      taskId,
      (t) => { if (t) setBoardId(t.boardId); setLookup(t ? "found" : "missing"); },
      (e) => (e.code === "permission-denied" ? setLookup("missing") : setLookupError(errorMessage(e)))
    );
  }, [taskId]);

  const failed = lookupError ?? error;
  if (failed) return <StateMessage icon={AlertTriangle} tone="error" title="This item couldn't load" body={failed} />;
  if (lookup === "missing" || (lookup === "found" && board === null)) {
    return <StateMessage icon={Lock} title="You can't open this item" body="It doesn't exist, or it's on a board you aren't a member of. Ask an admin to add you." action={<Link to="/my-tasks" className={linkCls}>Back to Tickets</Link>} />;
  }
  if (lookup === "found" && board && !board.memberIds.includes(user.uid)) {
    // Only admins get here: they can see every board but have to join one to work on it.
    return <StateMessage icon={LogIn} title={`This is on “${board.name}”`} body="Join the board to open its items." action={<Link to={`/boards/${board.id}`} className={linkCls}>Go to the board</Link>} />;
  }
  if (lookup === "loading" || !data) return <FullPageSpinner />;
  const task = data.tasksById.get(taskId);
  if (!task) return <StateMessage icon={SearchX} title="This item isn't here" body="It may have been deleted." action={<Link to="/my-tasks" className={linkCls}>Back to Tickets</Link>} />;

  return (
    <BoardContext.Provider value={data}>
      <Item task={task} data={data} />
    </BoardContext.Provider>
  );
}

function Item({ task, data }: { task: TaskDoc; data: BoardData }) {
  const { byId: productsById } = useProducts();
  const [params] = useSearchParams();
  const type = itemTypeOf(task);
  const trail = ancestorsOf(task, data.tasksById);
  const product = productsById.get((trail[0] ?? task).productId ?? "");
  const parent = trail[trail.length - 1];

  useEffect(() => {
    document.title = `${task.title} · OneDesk`;
  }, [task.title]);

  const crumbs: Crumb[] = [
    { to: "/my-tasks", label: "Tickets" },
    ...(product ? [{ to: productUrl(product.id), label: product.name, type: "product" as const }] : []),
    ...trail.map((a) => ({ to: itemUrl(a.id), label: a.title, type: itemTypeOf(a) })),
    { label: task.title, type },
  ];
  // Back goes to where the item was opened from (Tickets or Activity), else one level up.
  const from = params.get("from");
  const back =
    from === "my-tasks" ? { to: "/my-tasks", label: "Tickets" }
    : from === "activity" ? { to: "/my-tasks?view=activity", label: "Activity" }
    : parent ? { to: itemUrl(parent.id), label: `${ITEM_TYPE_LABELS[itemTypeOf(parent)].toLowerCase()}: ${parent.title}` }
    : product ? { to: productUrl(product.id), label: product.name }
    : { to: "/my-tasks", label: "Tickets" };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <div className="min-w-0 flex-1 basis-80"><CrumbBar back={back} crumbs={crumbs} /></div>
        <div className="mb-4 flex items-center gap-1">
          <Link to={taskUrl(data.board.id, task.id)} className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-white/70">
            <Columns3 className="h-4 w-4" aria-hidden /> Open on board
          </Link>
          <TaskActions task={task} />
        </div>
      </div>
      <TaskBody key={task.id} task={task} page />
    </>
  );
}
