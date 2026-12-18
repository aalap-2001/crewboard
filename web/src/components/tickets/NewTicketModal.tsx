import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { parseMentions } from "@/lib/mentions";
import { convertTaskToTicket, copyTaskFilesToTicket, createTicket, watchTickets } from "@/lib/tickets";
import { useUsers } from "@/lib/users";
import { PRIORITIES, PRIORITY_LABELS, TICKET_TYPES, TICKET_TYPE_LABELS, ticketKey, type Priority, type TaskDoc, type TicketDoc, type TicketType } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { Button, SelectField, TextField } from "@/components/ui";
import { MarkdownEditor } from "@/components/task/Description";
import { TagInput } from "./TicketBits";
import { useBoardsList } from "./useBoardsList";

/** The task's description, checklist and links, as the starting description of its ticket. */
function describeTask(task: TaskDoc): string {
  const parts = [task.description.trim()];
  if (task.checklist.length) parts.push("**Checklist**\n" + task.checklist.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`).join("\n"));
  if (task.attachments.length) parts.push("**Links**\n" + task.attachments.map((a) => `- [${a.title || a.url}](${a.url})`).join("\n"));
  return parts.filter(Boolean).join("\n\n").slice(0, 20000);
}

/**
 * New ticket form. With `fromTask` it converts that board task instead: the fields start from the task,
 * the task stays on its board, and both link to each other.
 */
export function NewTicketModal({
  open,
  onClose,
  tagSuggestions: givenTags,
  nextNumber: givenNext,
  fromTask,
  labelNames = [],
}: {
  open: boolean;
  onClose: () => void;
  tagSuggestions?: string[];
  nextNumber?: number;
  fromTask?: TaskDoc;
  labelNames?: string[];
}) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const toast = useToast();
  const navigate = useNavigate();
  const boards = useBoardsList();
  const people = (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName));

  const [title, setTitle] = useState("");
  const [type, setType] = useState<TicketType>("bug");
  const [priority, setPriority] = useState<Priority>("medium");
  const [boardId, setBoardId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  // Opened from a board (no ticket list around): look up existing tags and the next number ourselves.
  const [own, setOwn] = useState<TicketDoc[] | null>(null);
  const needOwn = open && givenTags === undefined;
  useEffect(() => {
    if (!needOwn) return;
    return watchTickets(setOwn, () => setOwn([]));
  }, [needOwn]);
  const tagSuggestions = givenTags ?? [...new Set((own ?? []).flatMap((t) => t.tags))].sort();
  const nextNumber = givenNext ?? (own ? (own[0]?.number ?? 0) + 1 : undefined);

  useEffect(() => {
    if (!open) return;
    if (fromTask) {
      setTitle(fromTask.title); setType("bug"); setPriority(fromTask.priority); setBoardId(fromTask.boardId);
      setAssigneeId(fromTask.assigneeIds[0] ?? ""); setTags(labelNames); setDescription(describeTask(fromTask));
    } else {
      setTitle(""); setType("bug"); setPriority("medium"); setBoardId(""); setAssigneeId(""); setTags([]); setDescription("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fromTask?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const fields = {
        title,
        description,
        type,
        priority,
        boardId: boardId || null,
        assigneeId: assigneeId || null,
        tags,
        mentioned: parseMentions(description, people.map((p) => p.uid)),
      };
      if (fromTask) {
        const { id, number } = await convertTaskToTicket(user.uid, fromTask, fields);
        const failed = (fromTask.fileCount ?? 0) > 0 ? await copyTaskFilesToTicket(user.uid, fromTask.id, id, number) : 0;
        toast(failed ? `Converted to ${ticketKey(number)}, but ${failed} file${failed === 1 ? "" : "s"} couldn't be copied` : `Converted to ${ticketKey(number)}`, failed ? "error" : undefined);
        onClose();
        return;
      }
      const id = await createTicket(user.uid, fields);
      toast("Ticket created");
      onClose();
      navigate(`/tickets/${id}`);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      size="lg"
      title={fromTask ? "Convert to ticket" : "New ticket"}
      description={
        fromTask
          ? `${nextNumber ? `This will be ${ticketKey(nextNumber)}. ` : ""}The task stays on the board and links to the ticket. Its files are copied over.`
          : nextNumber
            ? `This will be ${ticketKey(nextNumber)}. Report a bug, suggest an improvement or log a small job.`
            : "Report a bug, suggest an improvement or log a small job."
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Title" autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Login button does nothing on Safari" />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value as TicketType)}>
            {TICKET_TYPES.map((t) => <option key={t} value={t}>{TICKET_TYPE_LABELS[t]}</option>)}
          </SelectField>
          <SelectField label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
          </SelectField>
          <SelectField label="Assign to" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">No one yet</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}</option>)}
          </SelectField>
          <SelectField label="Board (optional)" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
            <option value="">Not linked to a board</option>
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </SelectField>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Tags</p>
          <TagInput value={tags} onChange={setTags} suggestions={tagSuggestions} />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Description</p>
          <MarkdownEditor
            label="Description"
            value={description}
            onChange={setDescription}
            rows={5}
            people={people}
            placeholder="What happened? Steps to reproduce, what you expected… Type @ to mention someone."
          />
        </div>
        {!fromTask && <p className="text-xs text-slate-500">You can attach screenshots and files once the ticket is created.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!title.trim()}>{fromTask ? "Convert to ticket" : "Create ticket"}</Button>
        </div>
      </form>
    </Modal>
  );
}
