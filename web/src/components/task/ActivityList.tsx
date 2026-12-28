import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { errorMessage } from "@/lib/api";
import { formatDue } from "@/lib/dates";
import { watchActivity } from "@/lib/firestore";
import { formatDateTime, relativeTime } from "@/lib/format";
import { useUserName } from "@/lib/users";
import { ITEM_TYPE_LABELS, PRIORITY_LABELS, type ActivityChange, type ActivityDoc, type ItemType, type Priority, type TaskDoc } from "@/lib/types";
import { productUrl } from "@/lib/items";
import { useProducts } from "@/lib/products";
import { Avatar } from "@/components/Avatar";
import { Spinner } from "@/components/ui";
import { useBoard } from "@/components/board/BoardContext";

const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-slate-800 dark:text-slate-200">{children}</strong>;

function useDescribe() {
  const { columnsById, board, tasksById, itemHref } = useBoard();
  const { byId: productsById } = useProducts();
  const name = useUserName();
  const col = (id?: string | null) => (id && columnsById.get(id)?.name) || "a deleted column";
  const label = (id: string) => board.labels.find((l) => l.id === id)?.name ?? "a deleted label";
  const list = (xs: string[]) => xs.join(", ");
  const taskName = (id: string) => tasksById.get(id)?.title ?? "a deleted task";

  return (c: ActivityChange): ReactNode => {
    switch (c.field) {
      case "title":
        return <>renamed the task to <B>{c.to}</B></>;
      case "column":
        return <>moved it from <B>{col(c.from)}</B> to <B>{col(c.to)}</B></>;
      case "priority":
        return <>set priority to <B>{PRIORITY_LABELS[c.to as Priority] ?? c.to}</B></>;
      case "dueDate":
        return c.to ? <>set the due date to <B>{formatDue(c.to)}</B></> : <>removed the due date</>;
      case "startDate":
        return c.to ? <>set the start date to <B>{formatDue(c.to)}</B></> : <>removed the start date</>;
      case "dependsOn":
        return (
          <>
            {c.added?.length ? <>made it depend on <B>{list(c.added.map(taskName))}</B></> : null}
            {c.added?.length && c.removed?.length ? " and " : null}
            {c.removed?.length ? <>removed the dependency on <B>{list(c.removed.map(taskName))}</B></> : null}
          </>
        );
      case "description":
        return c.action === "added" ? <>added a description</> : c.action === "removed" ? <>removed the description</> : <>edited the description</>;
      case "owner":
        return <>changed the owner to <B>{name(c.to ?? "")}</B></>;
      case "assignees":
        return (
          <>
            {c.added?.length ? <>assigned <B>{list(c.added.map(name))}</B></> : null}
            {c.added?.length && c.removed?.length ? " and " : null}
            {c.removed?.length ? <>unassigned <B>{list(c.removed.map(name))}</B></> : null}
          </>
        );
      case "labels":
        return (
          <>
            {c.added?.length ? <>added label <B>{list(c.added.map(label))}</B></> : null}
            {c.added?.length && c.removed?.length ? " and " : null}
            {c.removed?.length ? <>removed label <B>{list(c.removed.map(label))}</B></> : null}
          </>
        );
      case "checklist":
        if (c.action === "renamed") return <>renamed checklist item <B>{c.from}</B> to <B>{c.text}</B></>;
        if (c.action === "assigned") return <>assigned checklist item <B>{c.text}</B> to <B>{name(c.to ?? "")}</B></>;
        if (c.action === "unassigned") return <>unassigned checklist item <B>{c.text}</B></>;
        return <>{c.action === "added" ? "added" : c.action === "removed" ? "removed" : c.action === "checked" ? "checked off" : "unchecked"} <B>{c.text}</B>{c.action === "added" ? " to the checklist" : ""}</>;
      case "useCases":
        return <>{c.action === "added" ? "added" : c.action === "removed" ? "removed" : "edited"} use case <B>{c.text}</B></>;
      case "comment":
        return c.text ? <>“{c.text}”</> : null;
      case "files":
        return (
          <>
            {c.added?.length ? <>uploaded <B>{list(c.added)}</B></> : null}
            {c.added?.length && c.removed?.length ? " and " : null}
            {c.removed?.length ? <>removed file <B>{list(c.removed)}</B></> : null}
          </>
        );
      case "attachments":
        return (
          <>
            {c.added?.length ? <>added link <B>{list(c.added)}</B></> : null}
            {c.added?.length && c.removed?.length ? " and " : null}
            {c.removed?.length ? <>removed link <B>{list(c.removed)}</B></> : null}
          </>
        );
      case "ticket":
        return c.text ? <>converted it to ticket <Link to={`/tickets/${c.text}`} className="font-semibold text-brand-700 hover:underline">{c.to}</Link></> : <>converted it to ticket <B>{c.to}</B></>;
      case "itemType":
        return <>changed the type from <B>{ITEM_TYPE_LABELS[c.from as ItemType] ?? c.from}</B> to <B>{ITEM_TYPE_LABELS[c.to as ItemType] ?? c.to}</B></>;
      case "parent": {
        if (!c.to) return <>took it out from under its parent</>;
        const title = tasksById.get(c.to)?.title ?? c.text ?? "another item";
        return <>put it under <Link to={itemHref(c.to)} className="font-semibold text-brand-700 hover:underline">{title}</Link></>;
      }
      case "product":
        return c.to ? <>put it in the product <Link to={productUrl(c.to)} className="font-semibold text-brand-700 hover:underline">{productsById.get(c.to)?.name ?? c.text ?? "a product"}</Link></> : <>took it out of its product</>;
      default:
        return <>updated the task</>;
    }
  };
}

function createdLine(a: ActivityDoc, task: TaskDoc, itemHref: (id: string) => string): ReactNode {
  const t = (a.changes.find((c) => c.field === "itemType")?.to ?? task.itemType ?? "task") as ItemType;
  const under = a.changes.find((c) => c.field === "parent");
  const label = (ITEM_TYPE_LABELS[t] ?? "Task").toLowerCase();
  return under?.to ? <>created this {label} under <Link to={itemHref(under.to)} className="font-semibold text-brand-700 hover:underline">{under.text ?? "another item"}</Link></> : <>created this {label}</>;
}

export function ActivityList({ task }: { task: TaskDoc }) {
  const taskId = task.id;
  const { usersById, itemHref } = useBoard();
  const name = useUserName();
  const describe = useDescribe();
  const [items, setItems] = useState<ActivityDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchActivity(taskId, setItems, (e) => setError(errorMessage(e))), [taskId]);

  if (error) return <p role="alert" className="text-sm text-red-600">Activity couldn't load: {error}</p>;
  if (!items) return <Spinner />;
  // Tasks created before the activity log existed have no "created" entry: show one from the task itself.
  const all: ActivityDoc[] = items.some((a) => a.type === "created")
    ? items
    : [...items, { id: "_created", type: "created", actorId: task.createdBy, changes: [], createdAt: task.createdAt }];

  return (
    <ol className="space-y-3">
      {all.map((a) => {
        const actor = usersById.get(a.actorId);
        const comment = a.changes.find((c) => c.field === "comment")?.text;
        const quote = comment ? <> <span className="text-slate-500">“{comment}”</span></> : null;
        const lines: ReactNode[] =
          a.type === "created"
            ? [createdLine(a, task, itemHref)]
            : a.type === "deleted"
              ? [<span className="font-semibold text-red-700">deleted this task</span>]
              : a.type === "restored"
                ? ["reopened this task"]
            : a.type === "commented"
              ? [<>commented{quote}</>]
              : a.type === "comment_edited"
                ? [<>edited a comment{quote}</>]
                : a.type === "comment_deleted"
                  ? [<>deleted a comment{quote}</>]
                  : a.changes.map(describe);
        return (
          <li key={a.id} className="flex gap-3 text-sm text-slate-600 dark:text-slate-400">
            <Avatar name={a.actorId === "system" ? "OneDesk" : actor?.displayName ?? "?"} url={actor?.avatarUrl} seed={a.actorId} size="sm" />
            <div className="min-w-0 flex-1">
              {lines.map((line, i) => (
                <p key={i}>
                  <B>{name(a.actorId)}</B> {line}
                </p>
              ))}
              <p className="text-xs text-slate-400" title={formatDateTime(a.createdAt)}>{relativeTime(a.createdAt)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
