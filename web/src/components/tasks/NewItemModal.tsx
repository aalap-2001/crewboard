import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { createTask, newId, watchBoard, watchBoardTasks, watchColumns, watchMemberTasks } from "@/lib/firestore";
import { ensureWorkspace } from "@/lib/workspace";
import { CHILD_TYPES, WORKSPACE_ID, ancestorsOf, canHaveParent, canHaveProduct, itemUrl, parentCandidates, parentRequired } from "@/lib/items";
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

const HINTS: Record<ItemType, string> = {
  epic: "A big goal inside a product. Features go under it.",
  feature: "Goes under an epic. Tasks go under it.",
  task: "Goes under a feature. Stories go under it.",
  story: "Goes under a task.",
  bug: "Can go under a product or any item, or stand alone.",
};

/** Where new items start: the "To Do" list if the board has one, else the first list that isn't a done list. */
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

/** New epic, feature, task, story or bug on a board, assigned to anyone on that board. */
export function NewItemModal({ open, onClose, defaultType = "task", productId, defaultBoardId }: { open: boolean; onClose: () => void; defaultType?: ItemType; productId?: string; defaultBoardId?: string }) {
  const { user, profile } = useSignedIn();
  // Members add plain tasks and pick a label (a product); admins also create epics, features, stories and bugs.
  const isAdmin = normalizeRole(profile.role) === "admin";
  const { users } = useUsers();
  const toast = useToast();
  const navigate = useNavigate();
  const { products, byId: productsById } = useProducts();
  const allBoards = useBoardsList();
  // Only boards the person is on can take new items.
  const boards = useMemo(() => allBoards.filter((b) => b.memberIds.includes(user.uid)), [allBoards, user.uid]);

  // Admins create epics, features, stories and bugs here (plain tasks are added on the boards); members only add tasks.
  const types = ITEM_TYPES.filter((t) => t !== "task");
  const startType: ItemType = isAdmin ? (defaultType === "task" ? "epic" : defaultType) : "task";
  const [type, setType] = useState<ItemType>(startType);
  const [title, setTitle] = useState("");
  const [boardId, setBoardId] = useState("");
  const [columnId, setColumnId] = useState("");
  // Product first, then the epic, feature or task inside it that this goes under.
  const [product, setProduct] = useState("");
  const [parentId, setParentId] = useState("");
  const [assigneeId, setAssigneeId] = useState(user.uid);
  const [priority, setPriority] = useState<Priority>("medium");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [useCases, setUseCases] = useState<UseCase[]>([]);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkName, setLinkName] = useState("");
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [columns, setColumns] = useState<ColumnDoc[]>([]);
  // Admins' epics, features, stories and bugs have no board: they go to the shared workspace.
  const [wsBoard, setWsBoard] = useState<BoardDoc | null>(null);

  useEffect(() => {
    if (!open) return;
    setType(startType); setTitle(""); setProduct(productId ?? ""); setParentId(""); setAssigneeId(user.uid); setPriority("medium");
    setDueDate(null); setDescription(""); setLinkUrl(""); setLinkName("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open && !boards.some((b) => b.id === boardId)) setBoardId((boards.find((b) => b.id === defaultBoardId) ?? boards[0])?.id ?? "");
  }, [open, boards, boardId, defaultBoardId]);

  const board = isAdmin ? wsBoard ?? undefined : boards.find((b) => b.id === boardId);
  useEffect(() => {
    setTasks([]); setColumns([]); setParentId("");
    if (!open) return;
    if (isAdmin) {
      const u0 = watchBoard(WORKSPACE_ID, setWsBoard, () => undefined);
      // Parents can be any item I can open, on any board.
      const u1 = watchMemberTasks(user.uid, setTasks, () => undefined);
      const u2 = watchColumns(WORKSPACE_ID, (c) => { setColumns(c); setColumnId(startColumn(c)?.id ?? ""); }, () => undefined);
      // The very first time, this creates the shared workspace (it never shows on the Boards page).
      void ensureWorkspace(user.uid, (users ?? []).filter((u) => u.active).map((u) => u.uid)).catch(() => undefined);
      return () => { u0(); u1(); u2(); };
    }
    if (!boardId) return;
    const u1 = watchBoardTasks(boardId, user.uid, setTasks, () => undefined);
    const u2 = watchColumns(boardId, (c) => { setColumns(c); setColumnId(startColumn(c)?.id ?? ""); }, () => undefined);
    return () => { u1(); u2(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, boardId, user.uid, isAdmin]);

  const people = useMemo(
    () => (users ?? []).filter((u) => u.active && board?.memberIds.includes(u.uid)).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users, board]
  );
  const activeProducts = (products ?? []).filter((p) => !p.archived);
  const hasProducts = activeProducts.length > 0;
  // Only parents inside the chosen product (all of them while none is chosen).
  const candidates = useMemo(() => {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return parentCandidates(type, tasks).filter((t) => !product || (ancestorsOf(t, byId)[0] ?? t).productId === product);
  }, [type, tasks, product]);
  const needsParent = isAdmin && parentRequired(type);
  // Epics need a product as soon as there is one to choose.
  const needsProduct = type === "epic" && hasProducts;
  const parentType: ItemType = type === "feature" ? "epic" : type === "task" ? "feature" : "task";
  const link = linkUrl.trim() ? parseLink(linkUrl) : null;
  const linkBad = !!linkUrl.trim() && !link;
  const blocked = needsParent && candidates.length === 0;
  // Epics and loose bugs record the product; the rest belong to it through their parent.
  const ownProduct = (isAdmin ? canHaveProduct(type) && !parentId : true) && product ? product : null;
  const isStory = type === "story";
  const canSubmit = !!board && !!columnId && !!title.trim() && !(isStory && !description.trim()) && !(needsParent && !parentId) && !(needsProduct && !product) && !linkBad && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!board || !canSubmit) return;
    setBusy(true);
    try {
      const col = columns.find((c) => c.id === columnId) ?? startColumn(columns);
      if (!col) throw new Error("This board has no lists yet.");
      const parent = parentId ? tasks.find((t) => t.id === parentId) : undefined;
      const id = await createTask(user.uid, {
        board,
        columnId: col.id,
        columnIsDone: col.isDone,
        position: endPosition(tasks.filter((t) => t.columnId === col.id).map((t) => t.position)),
        title: title.trim(),
        priority,
        itemType: type,
        parentId: parent?.id ?? null,
        parentTitle: parent?.title,
        productId: ownProduct,
        productName: productsById.get(ownProduct ?? "")?.name,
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
    <Modal open={open} onClose={() => !busy && onClose()} size="lg" title={isAdmin ? "New ticket" : "New task"} description={isAdmin ? "Pick the type, the product it belongs to and who does it. It gets an ID like EP-1, and you can attach documents once it's created." : "Pick a label and who does it. You can attach documents once it's created."}>
      {!isAdmin && boards.length === 0 ? (
        <p className="text-sm text-slate-600">You aren't on any board yet. Ask an admin to add you to one, then you can create items here.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {isAdmin && (
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Type</p>
            <div role="radiogroup" aria-label="Type" className="grid grid-cols-4 gap-1.5">
              {types.map((t) => {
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
          )}

          <TextField label="Title" autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`e.g. ${type === "bug" ? "Login button does nothing on Safari" : type === "epic" ? "Customer onboarding" : "Short, clear name"}`} />

          <div className="grid gap-4 sm:grid-cols-2">
            {!isAdmin && (
              <SelectField label="Board" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
                {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </SelectField>
            )}
            {!isAdmin && (
              <SelectField label="Status" value={columnId} onChange={(e) => setColumnId(e.target.value)}>
                {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectField>
            )}
            {hasProducts && (
              <SelectField label={needsProduct ? "Product" : isAdmin ? "Product (optional)" : "Label (optional)"} value={product} required={needsProduct} onChange={(e) => { setProduct(e.target.value); setParentId(""); }}>
                <option value="">{needsProduct ? "Choose one" : needsParent ? "Any product" : "None"}</option>
                {activeProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </SelectField>
            )}
            {isAdmin && canHaveParent(type) && (
              <SelectField
                label={needsParent ? ITEM_TYPE_LABELS[parentType] : "Goes under (optional)"}
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                required={needsParent}
                hint={blocked ? `No ${ITEM_TYPE_PLURALS[parentType].toLowerCase()} ${product ? "in this product " : ""}yet. Create ${parentType === "epic" ? "an epic" : `a ${parentType}`} first.` : undefined}
              >
                <option value="">{needsParent ? `Choose ${parentType === "epic" ? "an epic" : `a ${parentType}`}` : product ? "Straight in the product" : "Nothing, on its own"}</option>
                {candidates.map((c) => <option key={c.id} value={c.id}>{needsParent ? "" : `${ITEM_TYPE_LABELS[c.itemType ?? "task"]}: `}{c.title}</option>)}
              </SelectField>
            )}
            <SelectField label="Assign to" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">No one yet</option>
              {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}{p.uid === user.uid ? " (you)" : ""}</option>)}
            </SelectField>
            <SelectField label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
            </SelectField>
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">Due date</p>
              <DateButton label="Due date" value={dueDate} placeholder="No due date" onChange={setDueDate} wrapperClassName="w-full" className="h-10 w-full justify-start rounded-lg border border-slate-300 bg-white px-3 text-sm" />
            </div>
          </div>

          <div>
            <label htmlFor="ni-desc" className="mb-1.5 block text-sm font-medium text-slate-700">Description{isStory ? " (required)" : " (optional)"}</label>
            <textarea id="ni-desc" rows={3} required={isStory} maxLength={20000} value={description} onChange={(e) => setDescription(e.target.value)} className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200" />
          </div>

          {isStory && <UseCaseEditor items={useCases} onChange={setUseCases} />}

          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <TextField
              label="Link to a document (optional)"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://drive.google.com/…, https://app.box.com/…"
              error={linkBad ? "Enter a full link starting with https://" : null}
            />
            <TextField label="Link name" value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder="Spec" />
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">{isAdmin && CHILD_TYPES[type].length ? `Inside a ${ITEM_TYPE_LABELS[type].toLowerCase()} you can add: ${CHILD_TYPES[type].map((t) => ITEM_TYPE_PLURALS[t].toLowerCase()).join(" and ")}.` : ""}</p>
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
