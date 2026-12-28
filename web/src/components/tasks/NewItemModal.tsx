import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { createTask, newId, watchBoard, watchColumns, watchMemberTasks } from "@/lib/firestore";
import { ensureWorkspace } from "@/lib/workspace";
import { CHILD_TYPES, WORKSPACE_ID, canHaveParent, isTicketType, itemUrl, parentCandidates, parentRequired } from "@/lib/items";
import { useProducts } from "@/lib/products";
import { endPosition } from "@/lib/position";
import { useUsers } from "@/lib/users";
import { ITEM_TYPES, ITEM_TYPE_LABELS, ITEM_TYPE_PLURALS, PRIORITIES, PRIORITY_LABELS, normalizeRole, type BoardDoc, type ColumnDoc, type ItemType, type Priority, type TaskDoc, type UseCase } from "@/lib/types";
import { UseCaseEditor } from "@/components/task/UseCases";
import { Modal } from "@/components/Modal";
import { DateButton } from "@/components/DateButton";
import { ITEM_TYPE_STYLES } from "@/components/ItemType";
import { useToast } from "@/components/Toast";
import { Button, SelectField, TextField } from "@/components/ui";
import { useBoardsList } from "@/components/tickets/useBoardsList";

type TicketType = Exclude<ItemType, "task">;
const TICKET_TYPES = ITEM_TYPES.filter(isTicketType) as TicketType[];

const HINTS: Record<TicketType, string> = {
  epic: "A big goal inside a product. Features go under it.",
  feature: "Goes under an epic. Stories go under it.",
  story: "Goes under a feature. Tasks on the boards can be mapped to it.",
  bug: "Can go under an epic, feature or story, or stand alone.",
};

/** Where new tickets start: the "To Do" list if there is one, else the first list that isn't a done list. */
function startColumn(cols: ColumnDoc[]) {
  return cols.find((c) => /^to ?do$/i.test(c.name.trim())) ?? cols.find((c) => !c.isDone) ?? cols[0];
}

function parseLink(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

/**
 * New ticket: an epic, feature, story or bug. Everyone can raise one. It needs a product and a board, has an owner
 * (the person creating it, unless changed) and starts unassigned. Tasks are added on the boards and mapped to a ticket there.
 */
export function NewItemModal({ open, onClose, defaultType = "epic", productId, defaultBoardId }: { open: boolean; onClose: () => void; defaultType?: ItemType; productId?: string; defaultBoardId?: string }) {
  const { user, profile } = useSignedIn();
  const isAdmin = normalizeRole(profile.role) === "admin";
  const { users } = useUsers();
  const toast = useToast();
  const navigate = useNavigate();
  const { products, byId: productsById } = useProducts();
  const allBoards = useBoardsList();
  const boards = useMemo(() => allBoards.filter((b) => b.id !== WORKSPACE_ID), [allBoards]);

  const startType: TicketType = isTicketType(defaultType) ? defaultType : "epic";
  const [type, setType] = useState<TicketType>(startType);
  const [title, setTitle] = useState("");
  const [product, setProduct] = useState("");
  const [boardId, setBoardId] = useState("");
  const [parentId, setParentId] = useState("");
  const [ownerId, setOwnerId] = useState(user.uid);
  // Starts unassigned.
  const [assigneeId, setAssigneeId] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [useCases, setUseCases] = useState<UseCase[]>([]);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkName, setLinkName] = useState("");
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [columns, setColumns] = useState<ColumnDoc[]>([]);
  // Tickets have no board of their own: they go to the shared workspace.
  const [wsBoard, setWsBoard] = useState<BoardDoc | null | undefined>(undefined);
  const [columnId, setColumnId] = useState("");

  useEffect(() => {
    if (!open) return;
    setType(startType); setTitle(""); setProduct(productId ?? ""); setParentId(""); setOwnerId(user.uid); setAssigneeId(""); setPriority("medium");
    setDueDate(null); setDescription(""); setUseCases([]); setLinkUrl(""); setLinkName("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // One board? Pick it. Otherwise the person chooses (it is required).
  useEffect(() => {
    if (!open) return;
    setBoardId((cur) => (boards.some((b) => b.id === cur) ? cur : (boards.find((b) => b.id === defaultBoardId) ?? (boards.length === 1 ? boards[0] : undefined))?.id ?? ""));
  }, [open, boards, defaultBoardId]);

  useEffect(() => {
    setTasks([]); setColumns([]); setWsBoard(undefined);
    if (!open) return;
    const u0 = watchBoard(WORKSPACE_ID, setWsBoard, () => setWsBoard(null));
    // Parents can be any ticket I can open.
    const u1 = watchMemberTasks(user.uid, setTasks, () => undefined);
    const u2 = watchColumns(WORKSPACE_ID, (c) => { setColumns(c); setColumnId(startColumn(c)?.id ?? ""); }, () => undefined);
    // The very first time, an admin's first ticket creates the shared workspace (it never shows on the Boards page).
    if (isAdmin) void ensureWorkspace(user.uid, (users ?? []).filter((u) => u.active).map((u) => u.uid)).catch(() => undefined);
    return () => { u0(); u1(); u2(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user.uid, isAdmin]);

  const people = useMemo(
    () => (users ?? []).filter((u) => u.active && wsBoard?.memberIds.includes(u.uid)).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users, wsBoard]
  );
  const activeProducts = (products ?? []).filter((p) => !p.archived);
  const hasProducts = activeProducts.length > 0;
  // Only parents inside the chosen product, and only tickets.
  const candidates = useMemo(
    () => parentCandidates(type, tasks).filter((t) => isTicketType(t.itemType ?? "task") && (!product || t.productId === product)),
    [type, tasks, product]
  );
  const needsParent = parentRequired(type);
  const parentType: TicketType = type === "story" ? "feature" : "epic";
  const link = linkUrl.trim() ? parseLink(linkUrl) : null;
  const linkBad = !!linkUrl.trim() && !link;
  const blocked = needsParent && candidates.length === 0;
  const isStory = type === "story";
  const canSubmit = !!wsBoard && !!columnId && !!title.trim() && !!product && !!boardId && !(isStory && !description.trim()) && !(needsParent && !parentId) && !linkBad && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!wsBoard || !canSubmit) return;
    setBusy(true);
    try {
      const col = columns.find((c) => c.id === columnId) ?? startColumn(columns);
      if (!col) throw new Error("The ticket list has no statuses yet.");
      const parent = parentId ? tasks.find((t) => t.id === parentId) : undefined;
      const id = await createTask(user.uid, {
        board: wsBoard,
        columnId: col.id,
        columnIsDone: col.isDone,
        position: endPosition(tasks.filter((t) => t.columnId === col.id).map((t) => t.position)),
        title: title.trim(),
        priority,
        itemType: type,
        parentId: parent?.id ?? null,
        parentTitle: parent?.title,
        productId: product,
        productName: productsById.get(product)?.name,
        forBoardId: boardId,
        ownerId: ownerId || user.uid,
        assigneeIds: assigneeId ? [assigneeId] : [],
        dueDate,
        description: description.trim(),
        ...(isStory && useCases.length ? { useCases } : {}),
        attachments: link ? [{ id: newId(), url: link.toString(), title: (linkName.trim() || link.hostname).slice(0, 200) }] : [],
      });
      toast(`${ITEM_TYPE_LABELS[type]} created`);
      onClose();
      navigate(itemUrl(id));
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} size="lg" title="New ticket" description="Pick the type, the product and the board it is for, and who owns it. It gets an ID like EP-1, and you can attach documents once it's created. Fields marked * are required.">
      {products && !hasProducts ? (
        <p className="text-sm text-slate-600">There are no products yet. {isAdmin ? "Use “New product” on this page to create one, then add the ticket." : "Ask an admin to create a product, then you can add tickets."}</p>
      ) : wsBoard === null && !isAdmin ? (
        <p className="text-sm text-slate-600">The shared ticket workspace isn't set up yet. Ask an admin to create a ticket first.</p>
      ) : boards.length === 0 ? (
        <p className="text-sm text-slate-600">You aren't on any board yet. Ask an admin to add you to one, then you can create tickets here.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Type</p>
            <div role="radiogroup" aria-label="Type" className="grid grid-cols-4 gap-1.5">
              {TICKET_TYPES.map((t) => {
                const { icon: Icon, cls } = ITEM_TYPE_STYLES[t];
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={type === t}
                    onClick={() => { setType(t); setParentId(""); }}
                    className={clsx("flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-xs font-semibold", type === t ? "border-brand-500 ring-2 ring-brand-200" : "border-slate-200 hover:border-slate-300")}
                  >
                    <span className={clsx("grid h-7 w-7 place-items-center rounded-md", cls)}><Icon className="h-4 w-4" aria-hidden /></span>
                    {ITEM_TYPE_LABELS[t]}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{HINTS[type]}</p>
          </div>

          <TextField label="Title" autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`e.g. ${type === "bug" ? "Login button does nothing on Safari" : type === "epic" ? "Customer onboarding" : "Short, clear name"}`} />

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Product" value={product} required onChange={(e) => { setProduct(e.target.value); setParentId(""); }}>
              <option value="" disabled>Choose a product</option>
              {activeProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </SelectField>
            <SelectField label="Board" value={boardId} required onChange={(e) => setBoardId(e.target.value)}>
              <option value="" disabled>Choose a board</option>
              {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </SelectField>
            {canHaveParent(type) && (
              <SelectField
                className="sm:col-span-2"
                label={needsParent ? ITEM_TYPE_LABELS[parentType] : "Goes under"}
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                required={needsParent}
                hint={blocked ? `No ${ITEM_TYPE_PLURALS[parentType].toLowerCase()} ${product ? "in this product " : ""}yet. Create ${parentType === "epic" ? "an epic" : `a ${parentType}`} first.` : undefined}
              >
                <option value="">{needsParent ? `Choose ${parentType === "epic" ? "an epic" : `a ${parentType}`}` : "Nothing, on its own"}</option>
                {candidates.map((c) => <option key={c.id} value={c.id}>{needsParent ? "" : `${ITEM_TYPE_LABELS[c.itemType ?? "task"]}: `}{c.title}</option>)}
              </SelectField>
            )}
            <SelectField label="Owner" required value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {!people.some((p) => p.uid === ownerId) && <option value={ownerId}>You</option>}
              {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}{p.uid === user.uid ? " (you)" : ""}</option>)}
            </SelectField>
            <SelectField label="Assign to" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Unassigned</option>
              {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}{p.uid === user.uid ? " (you)" : ""}</option>)}
            </SelectField>
            <SelectField label="Priority" required value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
            </SelectField>
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">Due date</p>
              <DateButton label="Due date" value={dueDate} placeholder="No due date" onChange={setDueDate} wrapperClassName="w-full" className="h-10 w-full justify-start rounded-lg border border-slate-300 bg-white px-3 text-sm" />
            </div>
          </div>

          <div>
            <label htmlFor="ni-desc" className="mb-1.5 block text-sm font-medium text-slate-700">Description{isStory && <span aria-hidden className="ml-0.5 text-red-600">*</span>}</label>
            <textarea id="ni-desc" rows={3} required={isStory} maxLength={20000} value={description} onChange={(e) => setDescription(e.target.value)} className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200" />
          </div>

          {isStory && <UseCaseEditor items={useCases} onChange={setUseCases} />}

          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <TextField
              label="Link to a document"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://drive.google.com/…, https://app.box.com/…"
              error={linkBad ? "Enter a full link starting with https://" : null}
            />
            <TextField label="Link name" value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder="Spec" />
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">{CHILD_TYPES[type].length ? `Inside a ${ITEM_TYPE_LABELS[type].toLowerCase()} you can add: ${CHILD_TYPES[type].map((t) => ITEM_TYPE_PLURALS[t].toLowerCase()).join(" and ")}.` : ""}</p>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={!canSubmit}>Create {ITEM_TYPE_LABELS[type].toLowerCase()}</Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
