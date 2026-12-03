import { useEffect, useState } from "react";
import clsx from "clsx";
import { parseMentions } from "@/lib/mentions";
import type { TaskDoc, UserDoc } from "@/lib/types";
import { Markdown } from "@/components/Markdown";
import { MentionTextarea } from "@/components/MentionTextarea";
import { useBoard } from "@/components/board/BoardContext";
import { Button } from "@/components/ui";
import { useTaskUpdate } from "./useTaskUpdate";

export function MarkdownEditor({
  value,
  onChange,
  label,
  placeholder,
  rows = 6,
  onSubmitShortcut,
  autoFocus,
  people,
  preview = true,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
  rows?: number;
  onSubmitShortcut?: () => void;
  autoFocus?: boolean;
  /** Enables @mention autocomplete for these people. */
  people?: UserDoc[];
  /** Show the Write/Preview tabs. Comments turn this off: what you type is what gets posted. */
  preview?: boolean;
}) {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const tabCls = (t: string) =>
    clsx("rounded-md px-2.5 py-1 text-xs font-semibold", tab === t ? "bg-white shadow-sm dark:bg-slate-700" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200");
  return (
    // A real border (not a ring) so the text box underneath can never paint over it.
    <div className="rounded-xl border border-slate-300 bg-white transition-colors focus-within:border-brand-500 focus-within:shadow-[0_0_0_1px_theme(colors.brand.500)]">
      <div className="flex min-h-[2rem] items-center gap-1 rounded-t-[11px] border-b border-slate-200 bg-slate-50 p-1" role={preview ? "tablist" : undefined} aria-label={preview ? `${label} editor` : undefined}>
        {preview && (
          <>
            <button type="button" role="tab" aria-selected={tab === "write"} className={tabCls("write")} onClick={() => setTab("write")}>Write</button>
            <button type="button" role="tab" aria-selected={tab === "preview"} className={tabCls("preview")} onClick={() => setTab("preview")}>Preview</button>
          </>
        )}
        <span className="ml-auto pr-2 text-[11px] text-slate-500">{people ? "Type @ to mention · " : ""}Markdown supported</span>
      </div>
      {!preview || tab === "write" ? (
        <MentionTextarea
          aria-label={label}
          autoFocus={autoFocus}
          value={value}
          rows={rows}
          placeholder={placeholder}
          people={people ?? []}
          allowAll={!!people}
          onChange={onChange}
          onKeyDown={(e) => {
            if (onSubmitShortcut && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              onSubmitShortcut();
            }
          }}
          className={clsx(
            "block w-full rounded-b-[11px] border-0 bg-transparent p-3 text-sm outline-none focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0",
            // Comments start small and grow with the text; the description keeps its fixed size.
            preview ? "resize-y" : "max-h-80 min-h-[4.25rem] resize-none [field-sizing:content]"
          )}
        />
      ) : (
        <div className="min-h-[6rem] rounded-b-[11px] p-3">
          {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-sm text-slate-500">Nothing to preview.</p>}
        </div>
      )}
    </div>
  );
}

export function Description({ task }: { task: TaskDoc }) {
  const save = useTaskUpdate(task.id);
  const { members } = useBoard();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.description);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(task.description);
  }, [task.description, editing]);

  const commit = async () => {
    setBusy(true);
    // mentionedUserIds = everyone ever mentioned on this task (description or comments); used by My Tasks.
    const mentioned = parseMentions(draft, task.memberIds);
    const mentionedUserIds = Array.from(new Set([...task.mentionedUserIds, ...mentioned])).filter((id) => task.memberIds.includes(id));
    if (await save({ description: draft, mentionedUserIds })) setEditing(false);
    setBusy(false);
  };

  return (
    <section aria-labelledby="desc-h">
      <div className="mb-2 flex items-center justify-between">
        <h3 id="desc-h" className="font-sans text-sm font-semibold">Description</h3>
        {!editing && task.description && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button>}
      </div>
      {editing ? (
        <>
          <MarkdownEditor label="Description" value={draft} onChange={setDraft} rows={8} autoFocus people={members} onSubmitShortcut={() => void commit()} placeholder="Add context, links, acceptance criteria…" />
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => { setDraft(task.description); setEditing(false); }}>Cancel</Button>
            <Button size="sm" loading={busy} disabled={draft === task.description} onClick={() => void commit()}>Save description</Button>
          </div>
        </>
      ) : task.description ? (
        <Markdown>{task.description}</Markdown>
      ) : (
        <button
          onClick={() => setEditing(true)}
          className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-4 text-left text-sm text-slate-500 hover:border-brand-400 hover:text-slate-700 dark:border-slate-700 dark:hover:text-slate-300"
        >
          Add a description
        </button>
      )}
    </section>
  );
}
