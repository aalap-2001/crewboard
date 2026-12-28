import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Copy, ExternalLink, Link2, LogOut, MoreHorizontal, Palette, Pencil, Trash2 } from "lucide-react";
import { appUrl, useSignedIn } from "@/auth/AuthProvider";
import { copyBoard, deleteBoard, setBoardMembers, updateBoard } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { LABEL_COLORS, type BoardDoc, type LabelColor } from "@/lib/types";
import { LABEL_CLASSES } from "@/components/chips";
import { Modal } from "@/components/Modal";
import { Popover, menuItemCls } from "@/components/Popover";
import { useToast } from "@/components/Toast";
import { Button, TextField } from "@/components/ui";

/** Board card colours: top strip, tinted background and the little bar icon. */
export const BOARD_COLOR_CLASSES: Record<LabelColor, { top: string; bg: string; bar: string }> = {
  slate: { top: "border-t-slate-500", bg: "bg-slate-50", bar: "bg-slate-500" },
  red: { top: "border-t-red-500", bg: "bg-red-50", bar: "bg-red-500" },
  orange: { top: "border-t-orange-500", bg: "bg-orange-50", bar: "bg-orange-500" },
  amber: { top: "border-t-amber-500", bg: "bg-amber-50", bar: "bg-amber-500" },
  yellow: { top: "border-t-yellow-400", bg: "bg-yellow-50", bar: "bg-yellow-400" },
  lime: { top: "border-t-lime-500", bg: "bg-lime-50", bar: "bg-lime-500" },
  green: { top: "border-t-green-500", bg: "bg-green-50", bar: "bg-green-500" },
  emerald: { top: "border-t-emerald-500", bg: "bg-emerald-50", bar: "bg-emerald-500" },
  teal: { top: "border-t-teal-500", bg: "bg-teal-50", bar: "bg-teal-500" },
  cyan: { top: "border-t-cyan-500", bg: "bg-cyan-50", bar: "bg-cyan-500" },
  sky: { top: "border-t-sky-500", bg: "bg-sky-50", bar: "bg-sky-500" },
  blue: { top: "border-t-blue-500", bg: "bg-blue-50", bar: "bg-blue-500" },
  indigo: { top: "border-t-indigo-500", bg: "bg-indigo-50", bar: "bg-indigo-500" },
  violet: { top: "border-t-violet-500", bg: "bg-violet-50", bar: "bg-violet-500" },
  purple: { top: "border-t-purple-500", bg: "bg-purple-50", bar: "bg-purple-500" },
  pink: { top: "border-t-pink-500", bg: "bg-pink-50", bar: "bg-pink-500" },
};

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
  const canManage = role === "admin";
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
        width="w-64"
        buttonClassName="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        buttonContent={<MoreHorizontal className="h-4 w-4" />}
      >
        {(close) => (
          <>
            {canRename && (
              <div className="px-3 pb-2 pt-1.5">
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-500"><Palette className="h-3.5 w-3.5" aria-hidden /> Board colour</p>
                <div role="radiogroup" aria-label={`Colour for ${board.name}`} className="grid w-max grid-cols-8 gap-1.5">
                  {LABEL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={board.color === c}
                      aria-label={c}
                      onClick={() => {
                        close();
                        if (c !== board.color) void updateBoard(board.id, { color: c }).then(() => toast(`“${board.name}” colour updated`), (e) => toast(errorMessage(e), "error"));
                      }}
                      className={clsx("h-5 w-5 rounded-full ring-offset-2", LABEL_CLASSES[c].dot, board.color === c && "ring-2 ring-slate-900")}
                    />
                  ))}
                </div>
              </div>
            )}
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
          <TextField label="Board name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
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
