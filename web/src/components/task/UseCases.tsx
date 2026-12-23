import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { newId, watchMemberTasks } from "@/lib/firestore";
import { MAX_USE_CASES, itemTypeOf } from "@/lib/items";
import type { TaskDoc, UseCase } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { Button, TextField } from "@/components/ui";
import { useBoardsList } from "@/components/tickets/useBoardsList";
import { useTaskUpdate } from "./useTaskUpdate";

const emptyCase = (): UseCase => ({ id: newId(), title: "", details: "" });

/** One use case: shown as a card, or as a small form while it is being written or changed. */
function UseCaseRow({ item, editing, readOnly, onSave, onCancel, onEdit, onRemove }: {
  item: UseCase;
  editing: boolean;
  readOnly?: boolean;
  onSave: (u: UseCase) => void;
  onCancel: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [details, setDetails] = useState(item.details);
  useEffect(() => { setTitle(item.title); setDetails(item.details); }, [item, editing]);

  if (editing) {
    return (
      <li className="space-y-2 rounded-xl border border-brand-300 bg-white p-3">
        <TextField label="Use case" autoFocus maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. User resets a forgotten password" />
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">Steps and expected result</label>
          <textarea
            rows={3}
            maxLength={2000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="What the person does and what should happen"
            className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
          <Button size="sm" disabled={!title.trim()} onClick={() => onSave({ ...item, title: title.trim(), details: details.trim() })}>Save use case</Button>
        </div>
      </li>
    );
  }
  return (
    <li className="group rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{item.title}</p>
          {item.details && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{item.details}</p>}
        </div>
        {!readOnly && (
          <div className="flex shrink-0 gap-1">
            <button type="button" onClick={onEdit} aria-label={`Edit use case ${item.title}`} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <Pencil className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" onClick={onRemove} aria-label={`Remove use case ${item.title}`} className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700">
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * The use cases of a story: a list with "New use case" and "Add existing" (copy from another story).
 * Controlled: the caller keeps the list (the create form) or saves each change (the story itself).
 */
export function UseCaseEditor({ items, onChange, excludeTaskId, readOnly }: {
  items: UseCase[];
  onChange: (next: UseCase[]) => void;
  excludeTaskId?: string;
  readOnly?: boolean;
}) {
  const [draft, setDraft] = useState<UseCase | null>(null); // a brand-new one being written
  const [editingId, setEditingId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const full = items.length >= MAX_USE_CASES;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Use cases{items.length > 0 && <span className="ml-1.5 font-normal text-slate-500">({items.length})</span>}</h3>
        {!readOnly && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" icon={Copy} disabled={full} onClick={() => setPicking(true)}>Add existing</Button>
            <Button variant="secondary" size="sm" icon={Plus} disabled={full || !!draft} onClick={() => { setEditingId(null); setDraft(emptyCase()); }}>New use case</Button>
          </div>
        )}
      </div>

      {items.length === 0 && !draft && (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-500">
          <ClipboardList className="h-4 w-4 shrink-0" aria-hidden /> {readOnly ? "No use cases." : "No use cases yet. Write a new one, or copy the ones that also apply from another story."}
        </p>
      )}

      <ul className="space-y-2">
        {items.map((u) => (
          <UseCaseRow
            key={u.id}
            item={u}
            editing={editingId === u.id}
            readOnly={readOnly}
            onEdit={() => { setDraft(null); setEditingId(u.id); }}
            onCancel={() => setEditingId(null)}
            onSave={(next) => { setEditingId(null); onChange(items.map((x) => (x.id === u.id ? next : x))); }}
            onRemove={() => onChange(items.filter((x) => x.id !== u.id))}
          />
        ))}
        {draft && (
          <UseCaseRow
            item={draft}
            editing
            onEdit={() => undefined}
            onRemove={() => undefined}
            onCancel={() => setDraft(null)}
            onSave={(next) => { setDraft(null); onChange([...items, next]); }}
          />
        )}
      </ul>

      <UseCasePicker
        open={picking}
        onClose={() => setPicking(false)}
        excludeTaskId={excludeTaskId}
        room={MAX_USE_CASES - items.length}
        onPick={(picked) => { setPicking(false); onChange([...items, ...picked]); }}
      />
    </div>
  );
}

/** Choose another story and tick the use cases that apply here. They are copied, so each story keeps its own. */
function UseCasePicker({ open, onClose, onPick, excludeTaskId, room }: {
  open: boolean;
  onClose: () => void;
  onPick: (copies: UseCase[]) => void;
  excludeTaskId?: string;
  room: number;
}) {
  const { user } = useSignedIn();
  const boards = useBoardsList();
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [storyId, setStoryId] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setStoryId(""); setPicked(new Set());
    return watchMemberTasks(user.uid, setTasks, () => setTasks([]));
  }, [open, user.uid]);

  const boardName = useMemo(() => new Map(boards.map((b) => [b.id, b.name])), [boards]);
  const stories = useMemo(
    () =>
      tasks
        .filter((t) => itemTypeOf(t) === "story" && !t.deleted && t.id !== excludeTaskId && (t.useCases?.length ?? 0) > 0)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [tasks, excludeTaskId]
  );
  const story = stories.find((s) => s.id === storyId);
  const cases = story?.useCases ?? [];
  const chosen = cases.filter((c) => picked.has(c.id));
  const tooMany = chosen.length > room;

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add existing use cases"
      description="Pick a story that already has the use cases that also apply here. They are copied, so changing one later does not change the other story."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={chosen.length === 0 || tooMany} onClick={() => onPick(chosen.map((c) => ({ id: newId(), title: c.title, details: c.details })))}>
            {chosen.length ? `Add ${chosen.length} use case${chosen.length === 1 ? "" : "s"}` : "Add use cases"}
          </Button>
        </>
      }
    >
      {stories.length === 0 ? (
        <p className="text-sm text-slate-600">No other story on your boards has use cases yet.</p>
      ) : (
        <div className="space-y-4">
          <div>
            <label htmlFor="uc-story" className="mb-1.5 block text-sm font-medium text-slate-700">Copy from story</label>
            <select
              id="uc-story"
              value={storyId}
              onChange={(e) => { setStoryId(e.target.value); setPicked(new Set()); }}
              className="block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
            >
              <option value="">Choose a story</option>
              {stories.map((s) => (
                <option key={s.id} value={s.id}>{s.title} · {boardName.get(s.boardId) ?? "Board"} ({s.useCases?.length})</option>
              ))}
            </select>
          </div>
          {story && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Use cases</p>
                <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setPicked(picked.size === cases.length ? new Set() : new Set(cases.map((c) => c.id)))}>
                  {picked.size === cases.length ? "Clear all" : "Select all"}
                </button>
              </div>
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {cases.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-slate-300">
                      <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900">{c.title}</span>
                        {c.details && <span className="mt-0.5 line-clamp-3 block whitespace-pre-wrap text-sm text-slate-600">{c.details}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {tooMany && <p className="mt-2 text-sm text-red-600">A story can hold {MAX_USE_CASES} use cases. Untick some.</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/** The use cases section on a story's panel and page: every change is saved and recorded in Activity. */
export function TaskUseCases({ task }: { task: TaskDoc }) {
  const save = useTaskUpdate(task.id);
  return <UseCaseEditor items={task.useCases ?? []} excludeTaskId={task.id} readOnly={!!task.deleted} onChange={(next) => void save({ useCases: next })} />;
}
