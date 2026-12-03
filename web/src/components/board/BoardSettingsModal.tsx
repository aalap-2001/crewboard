import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { ChevronDown, Download, FileSpreadsheet, Trash2, Upload, X } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { deleteBoard, newId, setBoardMembers, updateBoard } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { useUsers } from "@/lib/users";
import { LABEL_COLORS, type BoardLabel, type LabelColor } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { LABEL_CLASSES, LabelChip } from "@/components/chips";
import { Modal } from "@/components/Modal";
import { Popover } from "@/components/Popover";
import { useToast } from "@/components/Toast";
import { Badge, Button, TextField } from "@/components/ui";
import { MemberChecklist } from "./MemberChecklist";
import { useBoard } from "./BoardContext";
import { downloadBoardXlsx, importTasks, planXlsxImport, type ImportPlan } from "@/lib/excel";
import { Alert } from "@/components/ui";

export function ColorPicker({ value, onChange }: { value: LabelColor; onChange: (c: LabelColor) => void }) {
  return (
    <div role="radiogroup" aria-label="Label color" className="grid w-max grid-cols-8 gap-1.5">
      {LABEL_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={clsx("h-5 w-5 rounded-full ring-offset-2", LABEL_CLASSES[c].dot, value === c && "ring-2 ring-slate-900")}
        />
      ))}
    </div>
  );
}

/** One colour dot that opens the full colour grid (instead of showing all 16 dots in every row). */
export function ColorDot({ value, onChange, label }: { value: LabelColor; onChange: (c: LabelColor) => void; label: string }) {
  return (
    <Popover
      label={label}
      align="right"
      width="w-auto"
      buttonClassName="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-2 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400"
      buttonContent={
        <>
          <span className={clsx("h-5 w-5 rounded-full", LABEL_CLASSES[value].dot)} aria-hidden />
          <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden />
        </>
      }
    >
      {(close) => (
        <div className="p-2">
          <ColorPicker value={value} onChange={(c) => { close(); onChange(c); }} />
        </div>
      )}
    </Popover>
  );
}

export function useLabelActions() {
  const { board } = useBoard();
  return {
    add: async (name: string, color: LabelColor): Promise<BoardLabel> => {
      const label = { id: newId(), name, color };
      await updateBoard(board.id, { labels: [...board.labels, label] });
      return label;
    },
    save: (labels: BoardLabel[]) => updateBoard(board.id, { labels }),
  };
}

export function BoardSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { board, members, canManage } = useBoard();
  const { user } = useSignedIn();
  const { users } = useUsers();
  const toast = useToast();
  const navigate = useNavigate();
  const labelActions = useLabelActions();

  const [name, setName] = useState(board.name);
  const [description, setDescription] = useState(board.description);
  const [savingDetails, setSavingDetails] = useState(false);
  const [adding, setAdding] = useState<string[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newColor, setNewColor] = useState<LabelColor>("indigo");
  const [confirmDelete, setConfirmDelete] = useState(false);
  type Tab = "general" | "members" | "labels" | "excel";
  const tabs: [Tab, string][] = [
    ...(canManage ? [["general", "General"] as [Tab, string]] : []),
    ["members", "Members"],
    ["labels", "Labels"],
    ["excel", "Import / Export"],
  ];
  const [tab, setTab] = useState<Tab>(canManage ? "general" : "members");

  useEffect(() => {
    if (open) {
      setName(board.name);
      setDescription(board.description);
      setAdding([]);
      setConfirmDelete(false);
      setTab(canManage ? "general" : "members");
    }
  }, [open, board.name, board.description]);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    try {
      await fn();
      toast(success);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  async function saveDetails(e: FormEvent) {
    e.preventDefault();
    setSavingDetails(true);
    await run(() => updateBoard(board.id, { name: name.trim(), description: description.trim() }), "Board details saved");
    setSavingDetails(false);
  }

  const nonMembers = (users ?? []).filter((u) => u.active && !board.memberIds.includes(u.uid));

  const removeMember = (uid: string) => {
    if (board.memberIds.length <= 1) return toast("A board needs at least one member.", "error");
    void run(
      () => setBoardMembers(user.uid, board.id, board.memberIds.filter((m) => m !== uid)),
      uid === user.uid ? "You left the board" : "Member removed. Their assignments on this board were cleared."
    ).then(() => uid === user.uid && navigate("/"));
  };

  const section = "border-t border-slate-200 pt-5";

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Board settings">
      {/* Tabs keep each part short and easy to scan. */}
      <div role="tablist" aria-label="Board settings sections" className="-mt-1 mb-5 flex gap-1 rounded-lg bg-slate-100 p-1">
        {tabs.map(([t, label]) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={clsx(
              "flex-1 rounded-md px-2 py-1.5 text-sm font-semibold transition",
              tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-6" role="tabpanel">
        {canManage && tab === "general" && (
          <form onSubmit={saveDetails} className="space-y-4">
            <TextField label="Board name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                loading={savingDetails}
                disabled={!name.trim() || (name.trim() === board.name && description.trim() === board.description)}
              >
                Save details
              </Button>
            </div>
          </form>
        )}

        {tab === "members" && (
        <section aria-labelledby="members-h">
          <h3 id="members-h" className="font-sans text-sm font-semibold">Members ({members.length})</h3>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {members.map((m) => (
              <li key={m.uid} className="flex items-center gap-3 py-2">
                <Avatar name={m.displayName} url={m.avatarUrl} seed={m.uid} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {m.displayName} {m.uid === user.uid && <span className="text-slate-500">(you)</span>}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{m.email}</span>
                </span>
                {!m.active && <Badge tone="muted">Deactivated</Badge>}
                {canManage && (
                  <Button size="sm" variant="ghost" aria-label={`Remove ${m.displayName}`} onClick={() => removeMember(m.uid)}>
                    <X className="h-4 w-4" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {canManage && nonMembers.length > 0 && (
            <div className="mt-3 space-y-3">
              <MemberChecklist label="Add people" people={nonMembers} selected={adding} onChange={setAdding} />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!adding.length}
                  onClick={() =>
                    void run(() => setBoardMembers(user.uid, board.id, [...board.memberIds, ...adding]), `${adding.length} added to the board`).then(() =>
                      setAdding([])
                    )
                  }
                >
                  Add {adding.length || ""} to board
                </Button>
              </div>
            </div>
          )}
        </section>
        )}

        {tab === "labels" && (
        <section aria-labelledby="labels-h">
          <h3 id="labels-h" className="font-sans text-sm font-semibold">Labels</h3>
          <p className="text-sm text-slate-500">Anyone on the board can manage labels.</p>
          <ul className="mt-3 space-y-2">
            {board.labels.map((l) => (
              <li key={l.id} className="flex items-center gap-3">
                <LabelChip label={l} />
                <span className="flex-1" />
                <ColorDot
                  label={`Colour for label ${l.name}`}
                  value={l.color}
                  onChange={(c) => void labelActions.save(board.labels.map((x) => (x.id === l.id ? { ...x, color: c } : x)))}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete label ${l.name}`}
                  onClick={() => void run(() => labelActions.save(board.labels.filter((x) => x.id !== l.id)), `Label “${l.name}” deleted`)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
            {board.labels.length === 0 && <li className="text-sm text-slate-500">No labels yet.</li>}
          </ul>
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newLabel.trim()) return;
              void run(() => labelActions.add(newLabel.trim(), newColor), `Label “${newLabel.trim()}” added`).then(() => setNewLabel(""));
            }}
          >
            <TextField label="New label" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} maxLength={30} className="min-w-[10rem] flex-1" />
            <ColorDot label="Colour for the new label" value={newColor} onChange={setNewColor} />
            <Button type="submit" size="sm" variant="secondary" disabled={!newLabel.trim()}>Add label</Button>
          </form>
        </section>
        )}

        {tab === "excel" && <ExcelSection />}

        {canManage && tab === "general" && (
          <section className={section} aria-labelledby="danger-h">
            <h3 id="danger-h" className="font-sans text-sm font-semibold text-red-700 dark:text-red-400">Delete board</h3>
            <p className="mt-1 text-sm text-slate-500">Deletes the board and every task, comment and activity entry on it. This can't be undone.</p>
            {confirmDelete ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() =>
                    void run(async () => {
                      await deleteBoard(user.uid, board.id);
                      onClose();
                      navigate("/");
                    }, `Board “${board.name}” deleted`)
                  }
                >
                  Yes, delete “{board.name}”
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>Keep board</Button>
              </div>
            ) : (
              <Button variant="secondary" size="sm" className="mt-3" icon={Trash2} onClick={() => setConfirmDelete(true)}>
                Delete board
              </Button>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}

/** Download the board's tasks to Excel, or add tasks from an Excel file in the same format. */
function ExcelSection() {
  const { board, columns, tasks, members, usersById } = useBoard();
  const { user } = useSignedIn();
  const toast = useToast();
  const [busy, setBusy] = useState<"download" | "read" | "import" | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileName, setFileName] = useState("");

  const download = async () => {
    setBusy("download");
    try {
      await downloadBoardXlsx(board, columns, tasks, usersById);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const read = async (file: File | undefined) => {
    if (!file) return;
    setBusy("read");
    setFileName(file.name);
    try {
      setPlan(await planXlsxImport(file, board, columns, tasks, members));
    } catch {
      setPlan({ seeds: [], warnings: ["That file couldn't be read. Upload an .xlsx file saved from Excel or Google Sheets."], skipped: 0 });
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!plan?.seeds.length) return;
    setBusy("import");
    try {
      await importTasks(user.uid, board, plan);
      toast(`${plan.seeds.length} task${plan.seeds.length === 1 ? "" : "s"} added from ${fileName}`);
      setPlan(null);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="excel-h">
      <h3 id="excel-h" className="flex items-center gap-2 font-sans text-sm font-semibold">
        <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden /> Excel
      </h3>
      <p className="mt-1 text-sm text-slate-500">
        Download every task on this board, or upload an .xlsx in the same format to <strong>add</strong> tasks. Uploading never
        changes or deletes existing tasks. Lists, owners (email or name) and labels are matched by name.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={Download} loading={busy === "download"} disabled={!!busy} onClick={() => void download()}>
          Download to Excel
        </Button>
        <label
          className={clsx(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-slate-300 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800",
            busy && "pointer-events-none opacity-50"
          )}
        >
          <Upload className="h-4 w-4" aria-hidden /> {busy === "read" ? "Reading…" : "Upload from Excel"}
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(e) => {
              void read(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      {plan && (
        <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
          <p className="text-sm font-semibold">
            {plan.seeds.length
              ? `${plan.seeds.length} new task${plan.seeds.length === 1 ? "" : "s"} will be added from ${fileName}.`
              : `No tasks to add from ${fileName}.`}
          </p>
          {plan.warnings.length > 0 && (
            <Alert tone="info">
              <ul className="list-disc space-y-1 pl-4">
                {plan.warnings.slice(0, 8).map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </Alert>
          )}
          <div className="flex gap-2">
            {plan.seeds.length > 0 && (
              <Button size="sm" loading={busy === "import"} onClick={() => void confirm()}>
                Add {plan.seeds.length} task{plan.seeds.length === 1 ? "" : "s"}
              </Button>
            )}
            <Button size="sm" variant="secondary" disabled={busy === "import"} onClick={() => setPlan(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}
