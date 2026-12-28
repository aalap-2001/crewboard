import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { errorMessage } from "@/lib/api";
import { boardOfTicket, changeItemType, convertTicketToTask } from "@/lib/firestore";
import { descendantsOf, isValidParent, itemTypeOf, itemUrl, parentCandidates, parentRequired, childrenIndex } from "@/lib/items";
import { ITEM_TYPES, ITEM_TYPE_LABELS, type ItemType, type TaskDoc } from "@/lib/types";
import { useSignedIn } from "@/auth/AuthProvider";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, SelectField } from "../ui";
import { WhereOptions } from "./ParentSelect";
import { useBoardsList } from "../tickets/useBoardsList";

/** Admin only: turn an epic, feature, story or bug into another of those. It gets a new ID of its new type. */
export function ChangeTypeModal({ open, onClose, task, tasks }: { open: boolean; onClose: () => void; task: TaskDoc; tasks: TaskDoc[] }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const from = itemTypeOf(task);
  const navigate = useNavigate();
  const boards = useBoardsList();
  const choices = ITEM_TYPES.filter((t) => t !== from);
  const [to, setTo] = useState<ItemType>(choices[0]);
  const [parentId, setParentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTo(choices[0]); setParentId(""); setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task.id]);

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const children = useMemo(() => (childrenIndex(tasks).get(task.id) ?? []).filter((c) => !c.deleted), [tasks, task.id]);
  // What sits inside it must still fit under its new type (a feature can't hold features, and so on).
  const toTask = to === "task";
  const misfits = toTask ? [] : children.filter((c) => !isValidParent(itemTypeOf(c), { itemType: to }));
  const taskBoardId = boardOfTicket(task);
  const taskBoard = boards.find((b) => b.id === taskBoardId);
  const current = task.parentId ? byId.get(task.parentId) : undefined;
  // Where it will sit: nothing for an epic; what it sits under now if that still fits; otherwise a new choice.
  const keepsParent = to !== "epic" && !!current && isValidParent(to, current);
  const needsPick = (to === "feature" || to === "story") && !keepsParent;
  const nextParent = to === "epic" ? null : keepsParent ? task.parentId ?? null : parentId || null;
  // Never offer something inside this item as its new home.
  const inside = useMemo(() => new Set(descendantsOf([task.id], childrenIndex(tasks)).map((t) => t.id)), [tasks, task.id]);
  const candidates = useMemo(() => parentCandidates(to, tasks, task.id).filter((t) => !inside.has(t.id)), [to, tasks, task.id, inside]);
  const canSave = misfits.length === 0 && (!toTask || (!!taskBoardId && children.length === 0)) && (!needsPick || (!!parentId && parentRequired(to))) && !busy;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (toTask) {
        const id = await convertTicketToTask(user.uid, task, task.parentId ? byId.get(task.parentId)?.title : undefined);
        toast("Made a task on the board. The ticket is archived.");
        onClose();
        navigate(itemUrl(id));
        return;
      }
      await changeItemType(user.uid, task, to, nextParent, nextParent ? byId.get(nextParent)?.title : undefined);
      toast(`Now ${ITEM_TYPE_LABELS[to].toLowerCase() === "epic" ? "an" : "a"} ${ITEM_TYPE_LABELS[to].toLowerCase()}`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Change type of ${task.key ?? task.title}`}
      description={`Now ${ITEM_TYPE_LABELS[from].toLowerCase()}. It gets a new ID of its new type, and the old one is retired.`}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void submit()} loading={busy} disabled={!canSave}>Change type</Button></>}
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <SelectField label="New type" value={to} onChange={(e) => { setTo(e.target.value as ItemType); setParentId(""); }}>
          {choices.map((t) => <option key={t} value={t}>{ITEM_TYPE_LABELS[t]}</option>)}
        </SelectField>
        {toTask && (
          children.length > 0 ? (
            <Alert>{children.length === 1 ? "1 item sits" : `${children.length} items sit`} inside it. Move or change {children.length === 1 ? "it" : "them"} first.</Alert>
          ) : !taskBoardId ? (
            <Alert>This ticket has no board, so there is nowhere to put the task.</Alert>
          ) : (
            <Alert tone="info">
              A new task is made on {taskBoard?.name ?? "its board"} in the first status, with this title, description, owner, assignees, priority, due date, checklist and links. This ticket is archived (an admin can reopen it). Comments and files stay with the ticket.
            </Alert>
          )
        )}
        {misfits.length > 0 && (
          <Alert>
            {misfits.length === 1 ? "1 item inside it wouldn't fit" : `${misfits.length} items inside it wouldn't fit`} under {ITEM_TYPE_LABELS[to].toLowerCase() === "epic" ? "an" : "a"} {ITEM_TYPE_LABELS[to].toLowerCase()}. Move or change {misfits.length === 1 ? "it" : "them"} first.
          </Alert>
        )}
        {needsPick && misfits.length === 0 && !toTask && (
          <SelectField label="Goes under" required value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <WhereOptions type={to} tasks={candidates} selfId={task.id} />
          </SelectField>
        )}
        {to === "epic" && current && <p className="text-sm text-slate-600">It will no longer sit under {current.title}.</p>}
      </div>
    </Modal>
  );
}
