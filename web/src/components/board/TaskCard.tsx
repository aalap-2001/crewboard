import { useState, type SyntheticEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { AlertCircle, CalendarDays, CheckSquare, ExternalLink, Link2, Lock, MessageSquare, MoreHorizontal, Paperclip, Ticket } from "lucide-react";
import { ticketKey } from "@/lib/types";
import { childrenOf, itemTypeOf, productIdOf } from "@/lib/items";
import { blockersOf } from "@/lib/dependencies";
import { TypeBadge } from "@/components/ItemType";
import { cleanTag } from "@/lib/tickets";
import { dueTone, formatDue } from "@/lib/dates";
import type { TaskDoc, UserDoc } from "@/lib/types";
import { DUE_TONE_CLASSES, LabelChip, PriorityIcon } from "@/components/chips";
import { useProducts } from "@/lib/products";
import { OwnerChip } from "@/components/Avatar";
import { Popover, menuItemCls } from "@/components/Popover";
import { useToast } from "@/components/Toast";
import { NewTicketModal } from "@/components/tickets/NewTicketModal";
import { useBoard } from "./BoardContext";

export function taskUrl(boardId: string, taskId: string) {
  return `/boards/${boardId}/tasks/${taskId}`;
}

/** Visual card, shared by the board and the drag overlay. */
export function TaskCardBody({ task, overlay }: { task: TaskDoc; overlay?: boolean }) {
  const { board, usersById, columnsById, tasks, tasksById } = useBoard();
  const type = itemTypeOf(task);
  const parent = task.parentId ? tasksById.get(task.parentId) : undefined;
  const kids = type === "task" && !task.parentId ? [] : childrenOf(task.id, tasks);
  const kidsDone = kids.filter((k) => k.done || columnsById.get(k.columnId)?.isDone).length;
  // Finished tasks (marked done, or sitting in a "done" list) are struck through and dimmed.
  const isDone = task.done || !!columnsById.get(task.columnId)?.isDone;
  // Labels and products are one thing: the card shows the product (its own, or its epic's).
  const { byId: productsById } = useProducts();
  const product = productsById.get(productIdOf(task, tasksById) ?? "");
  const labels = product ? [{ id: product.id, name: product.name, color: product.color }] : [];
  const assignees = task.assigneeIds.map((id) => usersById.get(id)).filter((u): u is UserDoc => !!u);
  const tone = dueTone(task.dueDate, isDone);
  const overdue = tone === "red";
  const doneItems = task.checklist.filter((c) => c.done).length;
  const blockedBy = isDone || task.deleted ? [] : blockersOf(task, tasksById, columnsById);
  const showMenu = !overlay && !task.deleted;

  return (
    <div
      className={clsx(
        "group/card relative rounded-lg bg-white/70 p-3 text-left ring-1 ring-white/80 backdrop-blur-md backdrop-saturate-150 focus-within:z-20 dark:bg-slate-900",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.8),0_1px_2px_rgb(15_23_42/0.06),0_6px_16px_-10px_rgb(15_23_42/0.25)] transition-shadow hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.8),0_1px_2px_rgb(15_23_42/0.08),0_10px_22px_-10px_rgb(15_23_42/0.32)]",
        overlay && "rotate-2 shadow-xl ring-brand-400",
        task.deleted ? "opacity-60" : isDone && !overlay && "opacity-70"
      )}
    >
      {showMenu && <CardMenu task={task} labelNames={labels.map((l) => cleanTag(l.name)).filter(Boolean)} />}
      {task.deleted && <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-red-700">Deleted</p>}
      {(type !== "task" || parent) && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {type !== "task" && <TypeBadge type={type} small />}
          {parent && <span className="min-w-0 max-w-full truncate text-[11px] font-medium text-slate-500" title={`Under ${parent.title}`}>↑ {parent.title}</span>}
        </div>
      )}
      {labels.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1">
          {labels.map((l) => <LabelChip key={l.id} label={l} small />)}
        </div>
      )}
      <Link
        to={taskUrl(board.id, task.id)}
        onClick={(e) => e.stopPropagation()}
        tabIndex={-1}
        className={clsx("block text-sm font-semibold text-slate-900 hover:text-brand-700", showMenu && "pr-6", " dark:text-slate-100 dark:hover:text-brand-300", (isDone || task.deleted) && "text-slate-500 line-through dark:text-slate-500")}
      >
        {task.title}
      </Link>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
        <PriorityIcon priority={task.priority} />
        {blockedBy.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900" title={`Waiting on ${blockedBy.map((b) => b.title).join(", ")}`}>
            <Lock className="h-3 w-3" aria-hidden />Blocked
          </span>
        )}
        {task.key && <span className="font-mono text-[11px] font-semibold text-slate-500">{task.key}</span>}
        {task.ticketId && task.ticketNumber != null && (
          <Link
            to={`/tickets/${task.ticketId}`}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            title="Open the ticket made from this task"
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:border-brand-400 hover:text-brand-700"
          >
            <Ticket className="h-3 w-3" aria-hidden />
            {ticketKey(task.ticketNumber)}
          </Link>
        )}
        {task.dueDate && tone && (
          <span className={clsx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", DUE_TONE_CLASSES[tone])}>
            {overdue ? <AlertCircle className="h-3.5 w-3.5" aria-hidden /> : <CalendarDays className="h-3.5 w-3.5" aria-hidden />}
            {overdue ? "Overdue · " : ""}
            {formatDue(task.dueDate)}
          </span>
        )}
        {kids.length > 0 && (
          <span className={clsx("inline-flex items-center gap-1", kidsDone === kids.length && "text-emerald-600")} title="Items inside this one that are done">
            {kidsDone}/{kids.length}
            <span className="sr-only">items inside are done</span>
          </span>
        )}
        {task.checklist.length > 0 && (
          <span className={clsx("inline-flex items-center gap-1", doneItems === task.checklist.length && "text-emerald-600 dark:text-emerald-400")}>
            <CheckSquare className="h-3.5 w-3.5" aria-hidden />
            {doneItems}/{task.checklist.length}
            <span className="sr-only">checklist items done</span>
          </span>
        )}
        {task.commentCount > 0 && (
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
            {task.commentCount}
            <span className="sr-only">comments</span>
          </span>
        )}
        {(task.fileCount ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1">
            <Paperclip className="h-3.5 w-3.5" aria-hidden />
            {task.fileCount}
            <span className="sr-only">files</span>
          </span>
        )}
        {task.attachments.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <Link2 className="h-3.5 w-3.5" aria-hidden />
            {task.attachments.length}
            <span className="sr-only">links</span>
          </span>
        )}
        {assignees.length > 0 && (
          <span className="ml-auto"><OwnerChip people={assignees} /></span>
        )}
      </div>
    </div>
  );
}

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** ⋯ menu at the card's top right: open the task, copy its link, convert it to a ticket (or open that ticket). */
function CardMenu({ task, labelNames }: { task: TaskDoc; labelNames: string[] }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [converting, setConverting] = useState(false);
  const path = taskUrl(task.boardId, task.id);
  return (
    // Clicks and drags inside the menu (and the convert form) must not open or move the card.
    <div onClick={stop} onPointerDown={stop} onKeyDown={stop} className="absolute right-1.5 top-1.5">
      <Popover
        label={`Options for ${task.title}`}
        align="right"
        width="w-56"
        buttonClassName="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 aria-expanded:bg-slate-100 aria-expanded:text-slate-800"
        buttonContent={<MoreHorizontal className="h-4 w-4" />}
      >
        {(close) => (
          <>
            <button className={menuItemCls} onClick={() => { close(); navigate(path); }}>
              <ExternalLink className="h-4 w-4" aria-hidden /> Open task
            </button>
            <button
              className={menuItemCls}
              onClick={() => {
                close();
                const url = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}${path}`;
                void navigator.clipboard.writeText(url).then(() => toast("Link copied"), () => toast("Couldn't copy the link", "error"));
              }}
            >
              <Link2 className="h-4 w-4" aria-hidden /> Copy link
            </button>
            {task.ticketId && task.ticketNumber != null ? (
              <button className={menuItemCls} onClick={() => { close(); navigate(`/tickets/${task.ticketId}`); }}>
                <Ticket className="h-4 w-4" aria-hidden /> Open ticket {ticketKey(task.ticketNumber)}
              </button>
            ) : (
              <button className={menuItemCls} onClick={() => { close(); setConverting(true); }}>
                <Ticket className="h-4 w-4" aria-hidden /> Convert to ticket
              </button>
            )}
          </>
        )}
      </Popover>
      {converting && <NewTicketModal open fromTask={task} labelNames={labelNames} onClose={() => setConverting(false)} />}
    </div>
  );
}

export function SortableTaskCard({ task }: { task: TaskDoc }) {
  const navigate = useNavigate();
  const { board } = useBoard();
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `task:${task.id}`,
    data: { type: "task" },
    disabled: !!task.deleted,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      aria-roledescription="draggable task"
      aria-label={`${task.title}. Press Enter to open, Space to move.`}
      onClick={() => navigate(taskUrl(board.id, task.id))}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !isDragging) {
          e.preventDefault();
          navigate(taskUrl(board.id, task.id));
        } else listeners?.onKeyDown?.(e);
      }}
      className={clsx("cursor-grab touch-manipulation rounded-xl active:cursor-grabbing", isDragging && "opacity-40")}
    >
      <TaskCardBody task={task} />
    </li>
  );
}
