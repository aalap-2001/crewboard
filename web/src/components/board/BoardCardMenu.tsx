import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Copy, ExternalLink, Link2, LogOut, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { appUrl, useSignedIn } from "@/auth/AuthProvider";
import { copyBoard, deleteBoard, setBoardMembers, updateBoard } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import type { BoardDoc } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { Popover, menuItemCls } from "@/components/Popover";
import { useToast } from "@/components/Toast";
import { Button, TextField } from "@/components/ui";

type Dialog = "rename" | "copy" | "delete" | "leave" | null;

/** ⋯ menu on a board card: open, copy link, rename, copy board, leave, delete. */
export function BoardCardMenu({ board }: { board: BoardDoc }) {
  const { user, role } = useSignedIn();
  const toast = useToast();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const isMember = board.memberIds.includes(user.uid);
  const canManage = role === "admin" || role === "manager";
  const canRename = canManage && (isMember || role === "admin");
  const canCopy = canManage && isMember;
  const canDelete = canManage && isMember;
  const canLeave = isMember && board.memberIds.length > 1;

  useEffect(() => {
    if (dialog === "rename") setName(board.name);
    if (dialog === "copy") setName(`${board.name} (copy)`.slice(0, 80));
  }, [dialog, board.name]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
      setDialog(null);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    if (dialog === "rename") {
      if (n === board.name) return setDialog(null);
      void run(() => updateBoard(board.id, { name: n }), "Board renamed");
    } else if (dialog === "copy") {
      void run(async () => {
        const id = await copyBoard(user.uid, board, n);
        navigate(`/boards/${id}`);
      }, `“${n}” created`);
    }
  };

  return (
    <>
      <Popover
        label={`Options for board ${board.name}`}
        align="right"
        width="w-56"
        buttonClassName="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        buttonContent={<MoreHorizontal className="h-4 w-4" />}
      >
        {(close) => (
          <>
            <button className={menuItemCls} onClick={() => { close(); navigate(`/boards/${board.id}`); }}>
              <ExternalLink className="h-4 w-4" aria-hidden /> Open board
            </button>
            <button
              className={menuItemCls}
              onClick={() => {
                close();
                void navigator.clipboard.writeText(appUrl(`/boards/${board.id}`)).then(
                  () => toast("Board link copied"),
                  () => toast("Couldn't copy the link", "error")
                );
              }}
            >
              <Link2 className="h-4 w-4" aria-hidden /> Copy link
            </button>
            {canRename && (
              <button className={menuItemCls} onClick={() => { close(); setDialog("rename"); }}>
                <Pencil className="h-4 w-4" aria-hidden /> Rename
              </button>
            )}
            {canCopy && (
              <button className={menuItemCls} onClick={() => { close(); setDialog("copy"); }}>
                <Copy className="h-4 w-4" aria-hidden /> Copy board
              </button>
            )}
            {canLeave && (
              <button className={menuItemCls} onClick={() => { close(); setDialog("leave"); }}>
                <LogOut className="h-4 w-4" aria-hidden /> Leave board
              </button>
            )}
            {canDelete && (
              <button className={clsx(menuItemCls, "text-red-700 dark:text-red-400")} onClick={() => { close(); setDialog("delete"); }}>
                <Trash2 className="h-4 w-4" aria-hidden /> Delete board
              </button>
            )}
          </>
        )}
      </Popover>

      <Modal
        open={dialog === "rename" || dialog === "copy"}
        onClose={() => !busy && setDialog(null)}
        title={dialog === "copy" ? `Copy “${board.name}”` : "Rename board"}
        description={
          dialog === "copy"
            ? "Copies the lists, list colours, labels, members and every task (with checklists, owners, due dates and links). Comments and activity history aren't copied."
            : undefined
        }
      >
        <form onSubmit={submitName} className="space-y-4">
          <TextField label="Board name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>Cancel</Button>
            <Button type="submit" loading={busy} disabled={!name.trim()}>{dialog === "copy" ? "Copy board" : "Save"}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={dialog === "delete"}
        onClose={() => !busy && setDialog(null)}
        title={`Delete “${board.name}”?`}
        description="Deletes the board and every task, comment and activity entry on it. This can't be undone."
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>Keep board</Button>
            <Button variant="danger" loading={busy} onClick={() => void run(() => deleteBoard(user.uid, board.id), `Board “${board.name}” deleted`)}>
              Delete board
            </Button>
          </>
        }
      />

      <Modal
        open={dialog === "leave"}
        onClose={() => !busy && setDialog(null)}
        title={`Leave “${board.name}”?`}
        description="You'll stop seeing this board and be unassigned from its tasks. A board member can add you back."
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>Stay</Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => void run(() => setBoardMembers(user.uid, board.id, board.memberIds.filter((m) => m !== user.uid)), `You left “${board.name}”`)}
            >
              Leave board
            </Button>
          </>
        }
      />
    </>
  );
}
