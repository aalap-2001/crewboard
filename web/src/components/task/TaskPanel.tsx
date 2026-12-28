import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Link2, Maximize2, MoreHorizontal, Package, RotateCcw, SearchX, Ticket, Trash2, X } from "lucide-react";
import { appUrl, useSignedIn } from "@/auth/AuthProvider";
import { setTaskDeleted } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { dueTone } from "@/lib/dates";
import { formatDateTime, relativeTime } from "@/lib/format";
import { useUserName } from "@/lib/users";
import { endPosition } from "@/lib/position";
import { TaskUseCases } from "./UseCases";
import { TaskDependencies } from "./Dependencies";
import { blockersOf } from "@/lib/dependencies";
import { WORKSPACE_ID, ancestorsOf, canHaveParent, isTicketType, itemTypeOf, itemUrl, productUrl } from "@/lib/items";
import { useProducts } from "@/lib/products";
import { PRIORITIES, PRIORITY_LABELS, ticketKey, type Priority, type TaskDoc } from "@/lib/types";
import { TypeBadge } from "@/components/ItemType";
import { Modal } from "@/components/Modal";
import { Popover, menuItemCls } from "@/components/Popover";
import { DateButton } from "@/components/DateButton";
import { useToast } from "@/components/Toast";
import { Button, InlineSelect, StateMessage } from "@/components/ui";
import { useBoard } from "@/components/board/BoardContext";
import { useBoardsList } from "@/components/tickets/useBoardsList";
import { ActivityList } from "./ActivityList";
import { ChangeTypeModal } from "./ChangeTypeModal";
import { Attachments } from "./Attachments";
import { Checklist } from "./Checklist";
import { Comments } from "./Comments";
import { Description } from "./Description";
import { ItemChildren } from "./ItemChildren";
import { MappedToOptions, WhereOptions } from "./ParentSelect";
import { AssigneePicker } from "./Pickers";
import { useTaskUpdate } from "./useTaskUpdate";

// Every field in the details list has the same height, width and edge, so the arrows line up in one column.
const fieldCls = "h-9 w-full justify-start rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 transition hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500";

function Row({ label, children, htmlFor, required }: { label: string; children: React.ReactNode; htmlFor?: string; required?: boolean }) {
  // A red * marks what must be filled in; optional fields carry no extra wording.
  const text = <>{label}{required && <span aria-hidden className="ml-0.5 text-red-600">*</span>}</>;
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-center gap-2 py-1">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm text-slate-500">{text}</label>
      ) : (
        <span className="text-sm text-slate-500">{text}</span>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function TitleEditor({ task }: { task: TaskDoc }) {
  const save = useTaskUpdate(task.id);
  const [title, setTitle] = useState(task.title);
  useEffect(() => setTitle(task.title), [task.title]);
  const commit = () => {
    const t = title.trim();
    if (!t) return setTitle(task.title);
    if (t !== task.title) void save({ title: t });
  };
  return (
    <textarea
      id="task-title"
      aria-label="Task title"
      rows={1}
      value={title}
      maxLength={200}
      onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); }
        if (e.key === "Escape") { e.preventDefault(); setTitle(task.title); }
      }}
      className="block w-full resize-none rounded-lg border-0 bg-transparent px-2 py-1 font-display text-xl font-semibold text-slate-900 [field-sizing:content] hover:bg-slate-50 focus:ring-2 focus:ring-brand-500 dark:text-white dark:hover:bg-slate-800"
    />
  );
}

/** Everything about one item. In the side panel it's one column; as a page, the details sit beside the content. */
export function TaskBody({ task, page }: { task: TaskDoc; page?: boolean }) {
  const { columns, columnsById, tasks, tasksById, itemHref, members, board } = useBoard();
  const { products, byId: productsById } = useProducts();
  const boards = useBoardsList();
  const save = useTaskUpdate(task.id);
  const type = itemTypeOf(task);
  // Everything on a board is a task. Epics, features, stories and bugs are tickets: they have a product and a board.
  const isTicket = isTicketType(type);
  // Start date and dependencies are for plain tasks on a real board (the Gantt view shows these).
  const onBoard = type === "task" && board.id !== WORKSPACE_ID;
  const blocked = blockersOf(task, tasksById, columnsById);
  const trail = ancestorsOf(task, tasksById);
  const product = productsById.get((trail[0] ?? task).productId ?? "");
  // A ticket's parent (a feature's epic, a story's feature) or the ticket a task is mapped to.
  const moveUnder = (v: string) => {
    const parentId = v || null;
    if (parentId === (task.parentId ?? null)) return;
    void save({ parentId }, { parentTitle: parentId ? tasksById.get(parentId)?.title : undefined });
  };
  const tickets = [...tasksById.values()];
  const name = useUserName();
  const [tab, setTab] = useState<"comments" | "activity">("comments");
  const { role } = useSignedIn();
  const [changingType, setChangingType] = useState(false);
  const tone = dueTone(task.dueDate, task.done);

  const moveTo = (columnId: string) => {
    const col = columnsById.get(columnId);
    if (!col || columnId === task.columnId) return;
    const positions = tasks.filter((t) => t.columnId === columnId).map((t) => t.position);
    void save({ columnId, position: endPosition(positions), done: col.isDone });
  };

  const tabCls = (t: string) =>
    clsx("border-b-2 px-1 pb-2 text-sm font-semibold", tab === t ? "border-brand-600 text-brand-700 dark:text-brand-300" : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200");

  const deletedNote = task.deleted && (
        <div role="status" className="rounded-lg bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <strong>This task was deleted</strong> by {name(task.deletedBy ?? "")} {relativeTime(task.deletedAt)}. It stays on the board struck
          through; an admin can reopen it.
        </div>
      );
  // A finished item can be re-opened: it goes back to the first status that isn't "done".
  const doneNow = !task.deleted && (task.done || !!columnsById.get(task.columnId)?.isDone);
  const reopenTo = columns.find((c) => !c.isDone);
  const doneNote = doneNow && reopenTo && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          <span><strong>Completed.</strong> Work on it again by re-opening it.</span>
          <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => moveTo(reopenTo.id)}>Re-open</Button>
        </div>
      );
  const blockedNote = onBoard && !task.deleted && !task.done && !columnsById.get(task.columnId)?.isDone && blocked.length > 0 && (
        <div role="status" className="rounded-lg bg-amber-50 px-3.5 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          <strong>Blocked</strong> by {blocked.map((b) => b.title).join(", ")}. It can start once {blocked.length === 1 ? "that task is" : "those tasks are"} done.
        </div>
      );
  const heading = (
      <div>
        {!page && (trail.length > 0 || product) && (
          <nav aria-label="Where this sits" className="mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 px-2 text-xs text-slate-500">
            {product && (
              <Link to={productUrl(product.id)} className="inline-flex items-center gap-1 font-medium hover:text-brand-700">
                <Package className="h-3.5 w-3.5" aria-hidden /> <span className="max-w-[12rem] truncate">{product.name}</span>
              </Link>
            )}
            {trail.map((a, i) => (
              <span key={a.id} className="inline-flex items-center gap-1.5">
                {(i > 0 || product) && <span aria-hidden>›</span>}
                <Link to={isTicketType(itemTypeOf(a)) ? itemUrl(a.id) : itemHref(a.id)} className="inline-flex items-center gap-1 hover:text-brand-700">
                  <TypeBadge type={itemTypeOf(a)} small />
                  <span className="max-w-[12rem] truncate font-medium">{a.title}</span>
                </Link>
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-start gap-2">
          {task.key && <span className="mt-2 shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-sm font-semibold text-slate-700" title="ID">{task.key}</span>}
          <div className="min-w-0 flex-1"><TitleEditor task={task} /></div>
        </div>
        <p className="mt-1 px-2 text-xs text-slate-500">
          Created by {name(task.createdBy)} {relativeTime(task.createdAt)} · updated {relativeTime(task.updatedAt)}
        </p>
      </div>
  );
  const fields = (
      <div className="px-2">
        {isTicket ? (
          <>
            <Row label="Product" htmlFor="t-product" required>
              {task.parentId ? (
                <span className="px-1 text-sm text-slate-700">{product?.name ?? "None"}</span>
              ) : (
                <InlineSelect id="t-product" value={task.productId ?? ""} onChange={(e) => void save({ productId: e.target.value || null })}>
                  <option value="" disabled>Choose a product</option>
                  {(products ?? []).filter((p) => !p.archived || p.id === task.productId).map((p) => <option key={p.id} value={p.id}>{p.name}{p.archived ? " (archived)" : ""}</option>)}
                </InlineSelect>
              )}
            </Row>
            <Row label="Board" htmlFor="t-board" required>
              <InlineSelect id="t-board" value={task.forBoardId ?? ""} onChange={(e) => void save({ forBoardId: e.target.value || null })}>
                <option value="" disabled>Choose a board</option>
                {task.forBoardId && !boards.some((b) => b.id === task.forBoardId) && <option value={task.forBoardId}>Another board</option>}
                {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </InlineSelect>
            </Row>
          </>
        ) : (
          <Row label="Label" htmlFor="t-label">
            {task.parentId ? (
              <span className="px-1 text-sm text-slate-700">{product?.name ?? "None"}</span>
            ) : (
              <InlineSelect id="t-label" value={task.productId ?? ""} onChange={(e) => void save({ productId: e.target.value || null })}>
                <option value="">None</option>
                {(products ?? []).filter((p) => !p.archived || p.id === task.productId).map((p) => <option key={p.id} value={p.id}>{p.name}{p.archived ? " (archived)" : ""}</option>)}
              </InlineSelect>
            )}
          </Row>
        )}
        <Row label="Status" htmlFor="t-status" required>
          <InlineSelect id="t-status" value={task.columnId} onChange={(e) => moveTo(e.target.value)}>
            {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </InlineSelect>
        </Row>
        <Row label="Priority" htmlFor="t-priority" required>
          <InlineSelect id="t-priority" value={task.priority} onChange={(e) => void save({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
          </InlineSelect>
        </Row>
        {onBoard && (
          <Row label="Start date">
            <div className="min-w-0 space-y-1.5">
              <DateButton
                label="Start date"
                value={task.startDate ?? null}
                placeholder="No start date"
                max={task.dueDate ?? undefined}
                onChange={(v) => void save({ startDate: v })}
                wrapperClassName="w-full"
                className={clsx(fieldCls, "font-semibold")}
              />
              {task.startDate && (
                <button className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => void save({ startDate: null })}>Clear date</button>
              )}
            </div>
          </Row>
        )}
        <Row label="Due date">
          <div className="min-w-0 space-y-1.5">
            <DateButton
              label="Due date"
              value={task.dueDate}
              placeholder="No due date"
              min={task.startDate ?? undefined}
              onChange={(v) => void save({ dueDate: v })}
              wrapperClassName="w-full"
              className={clsx(
                fieldCls,
                "font-semibold",
                tone === "red" && "text-red-700 ring-red-300 dark:text-red-300",
                tone === "orange" && "text-orange-700 ring-orange-300 dark:text-orange-300",
                tone === "green" && "text-emerald-700 ring-emerald-300 dark:text-emerald-300"
              )}
            />
            {task.dueDate && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {tone === "red" && <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">Overdue</span>}
                {tone === "orange" && <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-200">Due soon</span>}
                <button className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => void save({ dueDate: null })}>Clear date</button>
              </div>
            )}
          </div>
        </Row>
        {onBoard && <Row label="Depends on"><TaskDependencies task={task} /></Row>}
        <Row label="Owner" htmlFor="t-owner" required>
          <InlineSelect id="t-owner" value={task.ownerId ?? task.createdBy} onChange={(e) => void save({ ownerId: e.target.value })}>
            {!members.some((m) => m.uid === (task.ownerId ?? task.createdBy)) && <option value={task.ownerId ?? task.createdBy}>{name(task.ownerId ?? task.createdBy)}</option>}
            {members.map((m) => <option key={m.uid} value={m.uid}>{m.displayName}</option>)}
          </InlineSelect>
        </Row>
        {!isTicket && (
          <Row label="Mapped to" htmlFor="t-mapped">
            <InlineSelect id="t-mapped" value={task.parentId ?? ""} onChange={(e) => moveUnder(e.target.value)}>
              <MappedToOptions tasks={tickets} boardId={board.id} currentId={task.parentId} />
            </InlineSelect>
          </Row>
        )}
        {isTicket && role === "admin" && !task.deleted && (
          <Row label="Type">
            <div className="flex items-center gap-2">
              <TypeBadge type={type} small />
              <Button variant="secondary" size="sm" onClick={() => setChangingType(true)}>Change type</Button>
            </div>
          </Row>
        )}
        {isTicket && canHaveParent(type) && (
          <Row label="Goes under" htmlFor="t-parent" required={type === "feature" || type === "story"}>
            <InlineSelect id="t-parent" value={task.parentId ?? ""} onChange={(e) => moveUnder(e.target.value)}>
              <WhereOptions type={type} tasks={tickets} selfId={task.id} />
            </InlineSelect>
          </Row>
        )}
        <Row label="Assignees"><AssigneePicker task={task} /></Row>
        <Row label="Last updated">
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {formatDateTime(task.updatedAt)}
            <span className="text-slate-500"> · by {name(task.updatedBy)} · {relativeTime(task.updatedAt)}</span>
          </p>
        </Row>
      </div>
  );
  const content = (
      <div className="space-y-7 px-2">
        {isTicket && <ItemChildren task={task} expand={page} />}
        <Description task={task} />
        {itemTypeOf(task) === "story" && <TaskUseCases task={task} />}
        <Checklist task={task} />
        <Attachments task={task} />
      </div>
  );
  const discussion = (
      <div className="px-2">
        <div role="tablist" aria-label="Task discussion" className="mb-4 flex gap-5 border-b border-slate-200 dark:border-slate-800">
          <button role="tab" aria-selected={tab === "comments"} className={tabCls("comments")} onClick={() => setTab("comments")}>
            Comments{task.commentCount > 0 && ` (${task.commentCount})`}
          </button>
          <button role="tab" aria-selected={tab === "activity"} className={tabCls("activity")} onClick={() => setTab("activity")}>Activity</button>
        </div>
        <div role="tabpanel">{tab === "comments" ? <Comments task={task} /> : <ActivityList task={task} />}</div>
      </div>
  );

  if (page) {
    return (
      <div className="space-y-5">
        {deletedNote}
        {doneNote}
        {blockedNote}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-7 rounded-2xl p-4 surface sm:p-6">{heading}{content}{discussion}</div>
          <aside aria-label="Details" className="min-w-0 rounded-2xl p-3 surface">{fields}</aside>
        </div>
        {isTicket && role === "admin" && <ChangeTypeModal open={changingType} onClose={() => setChangingType(false)} task={task} tasks={tickets} />}
      </div>
    );
  }
  return (
    <div className="space-y-7">
      {deletedNote}
      {doneNote}
      {blockedNote}
      {heading}
      {fields}
      {content}
      {discussion}
      {isTicket && role === "admin" && <ChangeTypeModal open={changingType} onClose={() => setChangingType(false)} task={task} tasks={tickets} />}
    </div>
  );
}

/** Ticket link, copy link, delete and reopen: shared by the side panel and the full page. */
export function TaskActions({ task }: { task: TaskDoc }) {
  const { canManage, itemHref } = useBoard();
  const { user } = useSignedIn();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl(itemHref(task.id)));
      toast("Link copied");
    } catch {
      toast("Couldn't copy. Copy the address from your browser instead.", "error");
    }
  };

  // Only admins delete, and deleting is a soft delete that can be reopened.
  const canDelete = canManage;
  const [busy, setBusy] = useState(false);
  const toggleDeleted = async (deleted: boolean) => {
    setBusy(true);
    try {
      await setTaskDeleted(user.uid, task.id, deleted);
      toast(deleted ? "Task deleted. Admins can reopen it." : "Task reopened");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
          {task.ticketId && task.ticketNumber != null && (
            <Link
              to={`/tickets/${task.ticketId}`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 font-mono text-xs font-semibold text-slate-700 hover:border-brand-400 hover:text-brand-700"
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden /> {ticketKey(task.ticketNumber)}
            </Link>
          )}
          <Button size="sm" variant="ghost" icon={Link2} onClick={() => void copyLink()}>Copy link</Button>
          {canDelete && task.deleted && (
            <Button size="sm" variant="secondary" icon={RotateCcw} loading={busy} onClick={() => void toggleDeleted(false)}>
              Reopen task
            </Button>
          )}
          {canDelete && !task.deleted && (
            // Kept in a menu so it can't be hit by accident next to Copy link / Close.
            <Popover
              label="More task options"
              align="right"
              width="w-48"
              buttonClassName="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              buttonContent={<MoreHorizontal className="h-5 w-5" />}
            >
              {(closeMenu) => (
                <button className={`${menuItemCls} text-red-700`} onClick={() => { closeMenu(); setConfirmDelete(true); }}>
                  <Trash2 className="h-4 w-4" aria-hidden /> Delete task
                </button>
              )}
            </Popover>
          )}
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this task?"
        description="The task stays on the board, struck through, and the deletion is recorded in its activity. An admin can reopen it at any time."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Keep task</Button>
            <Button
              variant="danger"
              onClick={async () => {
                setConfirmDelete(false);
                await toggleDeleted(true);
              }}
            >
              Delete task
            </Button>
          </>
        }
      />
    </>
  );
}

/** Side panel for one task. Lives at /boards/:boardId/tasks/:taskId so the URL can be shared. */
export function TaskPanel({ taskId, loaded }: { taskId: string; loaded: boolean }) {
  const { board, tasksById } = useBoard();
  const navigate = useNavigate();
  const panel = useRef<HTMLElement>(null);
  const task = tasksById.get(taskId);
  const { search } = useLocation();
  // Return to wherever the task was opened from: My Tasks, the list view, or the board.
  const close = () => {
    const params = new URLSearchParams(search);
    if (params.get("from") === "my-tasks") navigate("/my-tasks");
    else navigate(`/boards/${board.id}${params.get("view") === "list" ? "?view=list" : ""}`);
  };

  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const el = e.target as HTMLElement;
      if (el.closest("textarea, input")) return; // let fields handle their own Esc
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-[1px]" onClick={close} aria-hidden />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={task ? "task-title" : undefined}
        aria-label={task ? undefined : "Task"}
        className="absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col bg-white shadow-2xl outline-none dark:bg-slate-900"
      >
        <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <p className="min-w-0 flex-1 truncate text-sm text-slate-500">{task?.key && <span className="mr-2 font-mono font-semibold text-slate-700">{task.key}</span>}{board.name}</p>
          {task && (
            <Link to={itemUrl(task.id)} className="inline-flex h-8 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              <Maximize2 className="h-4 w-4" aria-hidden /> Full page
            </Link>
          )}
          {task && <TaskActions task={task} />}
          <button onClick={close} aria-label="Close task" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-3 py-5 sm:px-5">
          {task ? (
            <TaskBody key={task.id} task={task} />
          ) : loaded ? (
            <StateMessage icon={SearchX} title="This task isn't here" body="It may have been deleted, or the link is from another board." action={<Button variant="secondary" onClick={close}>Back to board</Button>} />
          ) : null}
        </div>
      </aside>
    </div>
  );
}
