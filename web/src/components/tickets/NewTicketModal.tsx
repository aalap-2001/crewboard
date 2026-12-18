import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { parseMentions } from "@/lib/mentions";
import { createTicket } from "@/lib/tickets";
import { useUsers } from "@/lib/users";
import { PRIORITIES, PRIORITY_LABELS, TICKET_TYPES, TICKET_TYPE_LABELS, ticketKey, type Priority, type TicketType } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { Button, SelectField, TextField } from "@/components/ui";
import { MarkdownEditor } from "@/components/task/Description";
import { TagInput } from "./TicketBits";
import { useBoardsList } from "./useBoardsList";

export function NewTicketModal({ open, onClose, tagSuggestions, nextNumber }: { open: boolean; onClose: () => void; tagSuggestions: string[]; nextNumber?: number }) {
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

  useEffect(() => {
    if (open) {
      setTitle(""); setType("bug"); setPriority("medium"); setBoardId(""); setAssigneeId(""); setTags([]); setDescription("");
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const id = await createTicket(user.uid, {
        title,
        description,
        type,
        priority,
        boardId: boardId || null,
        assigneeId: assigneeId || null,
        tags,
        mentioned: parseMentions(description, people.map((p) => p.uid)),
      });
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
      title="New ticket"
      description={nextNumber ? `This will be ${ticketKey(nextNumber)}. Report a bug, suggest an improvement or log a small job.` : "Report a bug, suggest an improvement or log a small job."}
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
        <p className="text-xs text-slate-500">You can attach screenshots and files once the ticket is created.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!title.trim()}>Create ticket</Button>
        </div>
      </form>
    </Modal>
  );
}
