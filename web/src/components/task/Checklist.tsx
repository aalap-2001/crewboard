import { useState, type FormEvent } from "react";
import clsx from "clsx";
import { Check, Trash2, UserPlus, UserX } from "lucide-react";
import { newId } from "@/lib/firestore";
import { firstName } from "@/lib/format";
import type { ChecklistItem, TaskDoc, UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { Popover } from "@/components/Popover";
import { useBoard } from "@/components/board/BoardContext";
import { useTaskUpdate } from "./useTaskUpdate";

/**
 * Finds "@name" in an item's text and matches it to one board member (by first name, full name
 * without spaces, or email). Returns the cleaned text and who to assign.
 */
function parseAssignee(raw: string, members: UserDoc[]): { text: string; assigneeId: string | null } {
  const m = /(^|\s)@([^\s@]+)/.exec(raw);
  if (!m) return { text: raw, assigneeId: null };
  const token = m[2].toLowerCase().replace(/[.,;:!?]+$/, "");
  const active = members.filter((u) => u.active);
  const hits = active.filter(
    (u) =>
      firstName(u.displayName).toLowerCase() === token ||
      u.displayName.toLowerCase().replace(/\s+/g, "") === token ||
      u.email.toLowerCase().split("@")[0] === token
  );
  const pick = hits.length === 1 ? hits[0] : active.filter((u) => u.displayName.toLowerCase().startsWith(token)).length === 1
    ? active.find((u) => u.displayName.toLowerCase().startsWith(token))!
    : null;
  if (!pick) return { text: raw, assigneeId: null };
  const text = (raw.slice(0, m.index) + m[1] + raw.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
  return { text: text || raw, assigneeId: pick.uid };
}

function AssignButton({ item, onAssign }: { item: { text: string; assigneeId?: string | null }; onAssign: (uid: string | null) => void }) {
  const { members, usersById } = useBoard();
  const who = item.assigneeId ? usersById.get(item.assigneeId) : undefined;
  return (
    <Popover
      label={who ? `Assigned to ${who.displayName}. Change` : `Assign “${item.text || "this item"}” to a teammate`}
      align="right"
      width="w-60"
      buttonClassName={clsx(
        "inline-flex items-center gap-1.5 rounded-full text-xs font-semibold",
        who ? "bg-slate-100 py-0.5 pl-0.5 pr-2 text-slate-700 hover:bg-slate-200" : "p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-700"
      )}
      buttonContent={
        who ? (
          <>
            <Avatar name={who.displayName} url={who.avatarUrl} seed={who.uid} size="sm" />
            {firstName(who.displayName)}
          </>
        ) : (
          <UserPlus className="h-4 w-4" />
        )
      }
    >
      {(close) => (
        <ul className="max-h-64 overflow-y-auto">
          {members.filter((u) => u.active).map((u) => (
            <li key={u.uid}>
              <button
                type="button"
                onClick={() => { close(); if (u.uid !== item.assigneeId) onAssign(u.uid); }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100"
              >
                <Avatar name={u.displayName} url={u.avatarUrl} seed={u.uid} size="sm" />
                <span className="min-w-0 flex-1 truncate">{u.displayName}</span>
                {u.uid === item.assigneeId && <Check className="h-4 w-4 text-brand-600" aria-hidden />}
              </button>
            </li>
          ))}
          {item.assigneeId && (
            <li className="mt-1 border-t border-slate-100 pt-1">
              <button type="button" onClick={() => { close(); onAssign(null); }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-slate-600 hover:bg-slate-100">
                <UserX className="h-4 w-4" aria-hidden /> Unassign
              </button>
            </li>
          )}
        </ul>
      )}
    </Popover>
  );
}

function Item({ item, onChange, onRemove }: { item: ChecklistItem; onChange: (i: ChecklistItem) => void; onRemove: () => void }) {
  const { members } = useBoard();
  const [text, setText] = useState(item.text);
  const commitText = () => {
    const t = text.trim();
    if (!t) return setText(item.text);
    // "@name" while editing assigns the item too.
    const parsed = parseAssignee(t, members);
    if (parsed.assigneeId) {
      setText(parsed.text);
      onChange({ ...item, text: parsed.text, assigneeId: parsed.assigneeId });
    } else if (t !== item.text) onChange({ ...item, text: t });
  };
  return (
    <li className="group flex items-center gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-50">
      <input
        type="checkbox"
        checked={item.done}
        aria-label={`Mark “${item.text}” ${item.done ? "not done" : "done"}`}
        onChange={() => onChange({ ...item, done: !item.done })}
        className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
      />
      <input
        aria-label="Checklist item"
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
        onBlur={commitText}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className={clsx("min-w-0 flex-1 rounded border-0 bg-transparent px-1 py-0.5 text-sm focus:ring-1 focus:ring-brand-500", item.done && "text-slate-500 line-through")}
      />
      <span className={clsx(!item.assigneeId && "opacity-0 focus-within:opacity-100 group-hover:opacity-100")}>
        <AssignButton item={item} onAssign={(assigneeId) => onChange({ ...item, assigneeId })} />
      </span>
      <button onClick={onRemove} aria-label={`Remove “${item.text}”`} className="rounded p-1 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100">
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

export function Checklist({ task }: { task: TaskDoc }) {
  const save = useTaskUpdate(task.id);
  const { members } = useBoard();
  const [text, setText] = useState("");
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const done = task.checklist.filter((i) => i.done).length;
  const pct = task.checklist.length ? Math.round((done / task.checklist.length) * 100) : 0;
  const setList = (checklist: ChecklistItem[]) => save({ checklist });

  async function add(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    const parsed = parseAssignee(t, members);
    const who = parsed.assigneeId ?? assigneeId;
    const item: ChecklistItem = { id: newId(), text: parsed.text, done: false, ...(who ? { assigneeId: who } : {}) };
    if (await setList([...task.checklist, item])) {
      setText("");
      setAssigneeId(null);
    }
  }

  return (
    <section aria-labelledby="check-h">
      <div className="mb-2 flex items-center justify-between">
        <h3 id="check-h" className="font-sans text-sm font-semibold">Checklist</h3>
        {task.checklist.length > 0 && <span className="text-xs text-slate-500">{done} of {task.checklist.length} done</span>}
      </div>
      {task.checklist.length > 0 && (
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}
      <ul>
        {task.checklist.map((item) => (
          <Item
            key={item.id}
            item={item}
            onChange={(next) => void setList(task.checklist.map((i) => (i.id === item.id ? next : i)))}
            onRemove={() => void setList(task.checklist.filter((i) => i.id !== item.id))}
          />
        ))}
      </ul>
      <form onSubmit={add} className="mt-1 flex items-center gap-2">
        <label htmlFor="new-check" className="sr-only">Add checklist item</label>
        <input
          id="new-check"
          value={text}
          maxLength={200}
          placeholder="Add an item, type @name to assign, press Enter"
          onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border-0 bg-transparent px-2 py-1.5 text-sm ring-1 ring-transparent placeholder:text-slate-400 hover:ring-slate-200 focus:ring-2 focus:ring-brand-500"
        />
        <AssignButton item={{ text, assigneeId }} onAssign={setAssigneeId} />
      </form>
    </section>
  );
}
