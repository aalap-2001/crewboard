import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import clsx from "clsx";
import { ArrowLeft, Download, FileText, Link2, MessageSquare, RotateCcw, SearchX, Trash2, Upload } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { ACCEPT_ATTR, checkFile, downloadFile, formatBytes, openFile, watchFiles } from "@/lib/files";
import { formatDateTime, relativeTime } from "@/lib/format";
import { parseMentions } from "@/lib/mentions";
import {
  addTicketComment,
  deleteTicketComment,
  describeTicketChange,
  editTicketComment,
  removeTicketFile,
  updateTicket,
  uploadTicketFile,
  watchTicket,
  watchTicketActivity,
  watchTicketComments,
  watchTickets,
  type TicketPatch,
} from "@/lib/tickets";
import { useUserName, useUsers } from "@/lib/users";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  OPEN_TICKET_STATUSES,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  TICKET_TYPES,
  TICKET_TYPE_LABELS,
  ticketKey,
  type ActivityDoc,
  type CommentDoc,
  type Priority,
  type TaskFileDoc,
  type TicketDoc,
  type TicketStatus,
  type TicketType,
} from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { Markdown } from "@/components/Markdown";
import { useToast } from "@/components/Toast";
import { Alert, Button, SelectField, Spinner, StateMessage } from "@/components/ui";
import { MarkdownEditor } from "@/components/task/Description";
import { StatusBadge, TagInput, TypeIcon } from "@/components/tickets/TicketBits";
import { useBoardsList } from "@/components/tickets/useBoardsList";

function useActivePeople() {
  const { users } = useUsers();
  return useMemo(() => (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName)), [users]);
}

export function TicketPage() {
  const { ticketId = "" } = useParams();
  const { user, role } = useSignedIn();
  const toast = useToast();
  const name = useUserName();
  const people = useActivePeople();
  const boards = useBoardsList();
  const [ticket, setTicket] = useState<TicketDoc | null | undefined>(undefined);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"comments" | "activity">("comments");

  useEffect(() => watchTicket(ticketId, setTicket, (e) => setError(errorMessage(e))), [ticketId]);
  // Tag suggestions from every ticket.
  useEffect(() => watchTickets((ts) => setAllTags([...new Set(ts.flatMap((t) => t.tags))].sort()), () => undefined), []);
  useEffect(() => {
    if (ticket) document.title = `${ticketKey(ticket.number)} ${ticket.title} · OneDesk`;
    return () => { document.title = "OneDesk"; };
  }, [ticket]);

  const save = async (patch: TicketPatch) => {
    if (!ticket) return false;
    try {
      await updateTicket(user.uid, ticket, patch);
      return true;
    } catch (err) {
      toast(errorMessage(err), "error");
      return false;
    }
  };

  const back = (
    <Link to="/my-tasks" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
      <ArrowLeft className="h-4 w-4" aria-hidden /> Tickets
    </Link>
  );

  if (error) return <div className="mx-auto max-w-5xl space-y-4">{back}<Alert>This ticket couldn't load: {error}</Alert></div>;
  if (ticket === undefined) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (ticket === null)
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        {back}
        <StateMessage icon={SearchX} title="This ticket isn't here" body="The link may be wrong." />
      </div>
    );

  const boardName = (id: string) => boards.find((b) => b.id === id)?.name ?? "a board";
  const fixedVisible = ticket.status === "fixed" || ticket.status === "closed" || !!ticket.fixedById;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        {back}
        <Button
          size="sm"
          variant="ghost"
          icon={Link2}
          onClick={() => void navigator.clipboard.writeText(window.location.href).then(() => toast("Link copied"), () => toast("Couldn't copy the link", "error"))}
        >
          Copy link
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {/* Main column */}
        <div className="min-w-0 space-y-6">
          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <TypeIcon type={ticket.type} withLabel />
              <StatusBadge status={ticket.status} />
              {!OPEN_TICKET_STATUSES.includes(ticket.status) && (
                <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void save({ status: "open" })}>Re-open</Button>
              )}
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-1.5 shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-sm font-semibold text-slate-700" title="ID">{ticketKey(ticket.number)}</span>
              <div className="min-w-0 flex-1"><TitleEditor ticket={ticket} onSave={(title) => void save({ title })} /></div>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Created by {name(ticket.reporterId)} {relativeTime(ticket.createdAt)} · updated {relativeTime(ticket.updatedAt)}
            </p>
            <div className="mt-5">
              <DescriptionEditor ticket={ticket} people={people} onSave={(description, mentioned) => save({ description, mentioned })} />
            </div>
          </div>

          <TicketFiles ticket={ticket} canAdmin={role === "admin"} />

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div role="tablist" aria-label="Ticket discussion" className="mb-4 flex gap-5 border-b border-slate-200">
              {(["comments", "activity"] as const).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={clsx("-mb-px border-b-2 px-1 pb-2 text-sm font-semibold", tab === t ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}
                >
                  {t === "comments" ? "Comments" : "Activity"}
                </button>
              ))}
            </div>
            {tab === "comments" ? <TicketComments ticket={ticket} people={people} /> : <TicketActivity ticket={ticket} boardName={boardName} />}
          </div>
        </div>

        {/* Details */}
        <aside className="h-fit space-y-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <SelectField label="Status" required value={ticket.status} onChange={(e) => void save({ status: e.target.value as TicketStatus })}>
            {TICKET_STATUSES.map((s) => <option key={s} value={s}>{TICKET_STATUS_LABELS[s]}</option>)}
          </SelectField>
          <SelectField label="Owner" required value={ticket.ownerId ?? ticket.reporterId} onChange={(e) => void save({ ownerId: e.target.value })}>
            {!people.some((p) => p.uid === (ticket.ownerId ?? ticket.reporterId)) && <option value={ticket.ownerId ?? ticket.reporterId}>{name(ticket.ownerId ?? ticket.reporterId)}</option>}
            {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}</option>)}
          </SelectField>
          <SelectField label="Assignee" value={ticket.assigneeId ?? ""} onChange={(e) => void save({ assigneeId: e.target.value || null })}>
            <option value="">Unassigned</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}</option>)}
          </SelectField>
          {fixedVisible && (
            <SelectField
              label="Fixed by"
              hint="Filled in automatically when marked Fixed. Change it if someone else did the fix."
              value={ticket.fixedById ?? ""}
              onChange={(e) => void save({ fixedById: e.target.value || null })}
            >
              <option value="">Not recorded</option>
              {people.map((p) => <option key={p.uid} value={p.uid}>{p.displayName}</option>)}
            </SelectField>
          )}
          <SelectField label="Type" value={ticket.type} onChange={(e) => void save({ type: e.target.value as TicketType })}>
            {TICKET_TYPES.map((t) => <option key={t} value={t}>{TICKET_TYPE_LABELS[t]}</option>)}
          </SelectField>
          <SelectField label="Priority" required value={ticket.priority} onChange={(e) => void save({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
          </SelectField>
          <SelectField label="Board" value={ticket.boardId ?? ""} onChange={(e) => void save({ boardId: e.target.value || null })}>
            <option value="">Not linked to a board</option>
            {ticket.boardId && !boards.some((b) => b.id === ticket.boardId) && <option value={ticket.boardId}>A board you're not on</option>}
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </SelectField>
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Tags</p>
            <TagInput value={ticket.tags} onChange={(tags) => void save({ tags })} suggestions={allTags} />
          </div>
          <dl className="space-y-1.5 border-t border-slate-100 pt-4 text-sm">
            {ticket.taskId && ticket.taskBoardId && (
              <Detail label="From task">
                <Link to={`/boards/${ticket.taskBoardId}/tasks/${ticket.taskId}`} className="font-medium text-brand-700 hover:underline">
                  Open the board task
                </Link>
              </Detail>
            )}
            <Detail label="Created">{formatDateTime(ticket.createdAt)}</Detail>
            <Detail label="Updated">{formatDateTime(ticket.updatedAt)}</Detail>
            {ticket.fixedAt && <Detail label="Fixed">{formatDateTime(ticket.fixedAt)}</Detail>}
          </dl>
        </aside>
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5rem_1fr] gap-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 text-slate-800">{children}</dd>
    </div>
  );
}

function TitleEditor({ ticket, onSave }: { ticket: TicketDoc; onSave: (title: string) => void }) {
  const [title, setTitle] = useState(ticket.title);
  useEffect(() => setTitle(ticket.title), [ticket.title]);
  const commit = () => {
    const t = title.trim();
    if (!t) return setTitle(ticket.title);
    if (t !== ticket.title) onSave(t);
  };
  return (
    <textarea
      aria-label="Ticket title"
      rows={1}
      value={title}
      maxLength={200}
      onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); }
        if (e.key === "Escape") { e.preventDefault(); setTitle(ticket.title); }
      }}
      className="-mx-2 mt-2 block w-[calc(100%+1rem)] resize-none rounded-lg border-0 bg-transparent px-2 py-1 font-display text-xl font-semibold text-slate-900 [field-sizing:content] hover:bg-slate-50 focus:ring-2 focus:ring-brand-500"
    />
  );
}

function DescriptionEditor({
  ticket,
  people,
  onSave,
}: {
  ticket: TicketDoc;
  people: ReturnType<typeof useActivePeople>;
  onSave: (description: string, mentioned: string[]) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(ticket.description);
  useEffect(() => { if (!editing) setDraft(ticket.description); }, [ticket.description, editing]);
  const commit = async () => {
    const ids = people.map((p) => p.uid);
    const before = new Set(parseMentions(ticket.description, ids));
    const mentioned = parseMentions(draft, ids).filter((m) => !before.has(m));
    if (await onSave(draft, mentioned)) setEditing(false);
  };
  return (
    <section aria-labelledby="t-desc">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="t-desc" className="text-sm font-semibold">Description</h2>
        {!editing && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button>}
      </div>
      {editing ? (
        <>
          <MarkdownEditor label="Description" value={draft} onChange={setDraft} rows={8} autoFocus people={people} onSubmitShortcut={() => void commit()} />
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => { setDraft(ticket.description); setEditing(false); }}>Cancel</Button>
            <Button size="sm" disabled={draft === ticket.description} onClick={() => void commit()}>Save description</Button>
          </div>
        </>
      ) : ticket.description.trim() ? (
        <div className="text-sm"><Markdown>{ticket.description}</Markdown></div>
      ) : (
        <button onClick={() => setEditing(true)} className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-4 text-left text-sm text-slate-500 hover:border-brand-400">
          Add steps to reproduce, what you expected, and what happened instead…
        </button>
      )}
    </section>
  );
}

function TicketFiles({ ticket, canAdmin }: { ticket: TicketDoc; canAdmin: boolean }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const name = useUserName();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<TaskFileDoc[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  useEffect(() => watchFiles(ticket.id, setFiles, () => setFiles([]), "tickets"), [ticket.id]);

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    void pick(e.dataTransfer.files);
  };

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    for (const f of Array.from(list)) {
      const problem = checkFile(f);
      if (problem) { toast(problem, "error"); continue; }
      try {
        await uploadTicketFile(user.uid, ticket, f);
        toast(`“${f.name}” attached`);
      } catch (err) {
        toast(errorMessage(err), "error");
      }
    }
    setUploading(false);
    if (input.current) input.current.value = "";
  };

  return (
    <section
      aria-labelledby="t-files"
      onDragEnter={(e) => { if (hasFiles(e)) { e.preventDefault(); depth.current += 1; setDragging(true); } }}
      onDragOver={(e) => { if (hasFiles(e)) e.preventDefault(); }}
      onDragLeave={(e) => { if (hasFiles(e)) { depth.current = Math.max(0, depth.current - 1); if (depth.current === 0) setDragging(false); } }}
      onDrop={onDrop}
      className={clsx(
        "rounded-2xl p-5 ring-1 transition",
        dragging ? "bg-brand-50 ring-2 ring-brand-500" : "bg-white ring-slate-200"
      )}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 id="t-files" className="text-sm font-semibold">Screenshots &amp; files</h2>
        <input ref={input} type="file" multiple accept={ACCEPT_ATTR} className="sr-only" tabIndex={-1} onChange={(e) => void pick(e.target.files)} />
        <Button size="sm" variant="ghost" icon={Upload} loading={uploading} onClick={() => input.current?.click()}>Upload file</Button>
      </div>
      {dragging && (
        <div className="mb-2 rounded-xl border-2 border-dashed border-brand-500 bg-white/70 px-4 py-6 text-center text-sm font-medium text-brand-700">
          Drop to attach
        </div>
      )}
      {!files ? (
        <Spinner />
      ) : files.length === 0 ? (
        <p className="text-sm text-slate-500">Drag and drop screenshots here, or use Upload file. PDF, Office files or images up to 5.0 MB.</p>
      ) : (
        <ul className="space-y-1">
          {files.map((f) => (
            <li key={f.id} className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
              <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              <button onClick={() => void openFile(ticket.id, f, "tickets").catch((e) => toast(errorMessage(e), "error"))} className="min-w-0 flex-1 truncate text-left text-sm font-medium text-brand-700 hover:underline">
                {f.name}
                <span className="ml-2 text-xs font-normal text-slate-500">{formatBytes(f.size)} · {name(f.uploadedBy)} · {relativeTime(f.createdAt)}</span>
              </button>
              <button onClick={() => void downloadFile(ticket.id, f, "tickets")} aria-label={`Download ${f.name}`} className="rounded p-1 text-slate-400 hover:text-slate-800">
                <Download className="h-4 w-4" />
              </button>
              {(f.uploadedBy === user.uid || canAdmin) && (
                <button
                  onClick={() => confirm(`Remove “${f.name}” from this ticket?`) && void removeTicketFile(user.uid, ticket, f).catch((e) => toast(errorMessage(e), "error"))}
                  aria-label={`Remove file ${f.name}`}
                  className="rounded p-1 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TicketComments({ ticket, people }: { ticket: TicketDoc; people: ReturnType<typeof useActivePeople> }) {
  const { user, profile } = useSignedIn();
  const toast = useToast();
  const [comments, setComments] = useState<CommentDoc[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const ids = people.map((p) => p.uid);
  useEffect(() => watchTicketComments(ticket.id, setComments, () => setComments([])), [ticket.id]);

  const post = async () => {
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    try {
      await addTicketComment(user.uid, ticket, body, parseMentions(body, ids));
      setDraft("");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {!comments ? (
        <Spinner />
      ) : comments.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><MessageSquare className="h-4 w-4" aria-hidden /> No comments yet.</p>
      ) : (
        <ul className="space-y-4">
          {comments.map((c) => <TicketComment key={c.id} ticket={ticket} comment={c} people={people} />)}
        </ul>
      )}
      <div className="mt-5 flex gap-3">
        <Avatar name={profile.displayName} url={profile.avatarUrl} seed={profile.uid} size="sm" />
        <div className="min-w-0 flex-1">
          <MarkdownEditor label="Write a comment" value={draft} onChange={setDraft} rows={2} placeholder="Write a comment… Type @ to mention someone" people={people} preview={false} onSubmitShortcut={() => void post()} />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-slate-500">Ctrl/⌘ + Enter to post</span>
            <Button size="sm" loading={busy} disabled={!draft.trim()} onClick={() => void post()}>Post comment</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TicketComment({ ticket, comment, people }: { ticket: TicketDoc; comment: CommentDoc; people: ReturnType<typeof useActivePeople> }) {
  const { user } = useSignedIn();
  const { byId } = useUsers();
  const toast = useToast();
  const author = byId.get(comment.authorId);
  const mine = comment.authorId === user.uid;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [confirming, setConfirming] = useState(false);
  const save = async () => {
    try {
      await editTicketComment(user.uid, ticket, comment, draft.trim(), parseMentions(draft, people.map((p) => p.uid)));
      setEditing(false);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };
  return (
    <li className="group flex gap-3">
      <Avatar name={author?.displayName ?? "?"} url={author?.avatarUrl} seed={comment.authorId} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-semibold text-slate-900">{author?.displayName ?? "Former teammate"}</span>{" "}
          <span className="text-xs text-slate-500">{relativeTime(comment.createdAt)}{comment.edited && " · edited"}</span>
        </p>
        {editing ? (
          <div className="mt-1.5">
            <MarkdownEditor label="Edit comment" value={draft} onChange={setDraft} rows={3} autoFocus people={people} preview={false} onSubmitShortcut={() => void save()} />
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setDraft(comment.body); setEditing(false); }}>Cancel</Button>
              <Button size="sm" disabled={!draft.trim() || draft.trim() === comment.body} onClick={() => void save()}>Save comment</Button>
            </div>
          </div>
        ) : (
          <div className="mt-1 rounded-xl bg-slate-50 px-3 py-2"><Markdown>{comment.body}</Markdown></div>
        )}
        {mine && !editing && (
          <div className={clsx("mt-1 flex gap-3 text-xs font-semibold text-slate-500 transition-opacity focus-within:opacity-100 group-hover:opacity-100", !confirming && "[@media(hover:hover)]:opacity-0")}>
            <button className="hover:text-slate-800" onClick={() => setEditing(true)}>Edit</button>
            {confirming ? (
              <>
                <button className="text-red-600 hover:text-red-700" onClick={() => void deleteTicketComment(user.uid, ticket, comment).catch((e) => toast(errorMessage(e), "error"))}>Confirm delete</button>
                <button onClick={() => setConfirming(false)}>Keep</button>
              </>
            ) : (
              <button className="hover:text-red-600" onClick={() => setConfirming(true)}>Delete</button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function TicketActivity({ ticket, boardName }: { ticket: TicketDoc; boardName: (id: string) => string }) {
  const { byId } = useUsers();
  const name = useUserName();
  const [items, setItems] = useState<ActivityDoc[] | null>(null);
  useEffect(() => watchTicketActivity(ticket.id, setItems, () => setItems([])), [ticket.id]);
  if (!items) return <Spinner />;
  if (!items.length) return <p className="text-sm text-slate-500">No activity yet.</p>;
  return (
    <ol className="space-y-3">
      {items.map((a) => {
        const actor = byId.get(a.actorId);
        const quote = a.changes.find((c) => c.field === "comment")?.text;
        const lines =
          a.type === "created"
            ? [a.changes.find((c) => c.field === "task") ? `created this ticket from the board task “${a.changes.find((c) => c.field === "task")?.to}”` : "created this ticket"]
            : a.type === "commented"
              ? [`commented${quote ? `: “${quote}”` : ""}`]
              : a.type === "comment_edited"
                ? [`edited a comment${quote ? `: “${quote}”` : ""}`]
                : a.type === "comment_deleted"
                  ? ["deleted a comment"]
                  : a.changes.map((c) => describeTicketChange(c, name, boardName));
        return (
          <li key={a.id} className="flex gap-3 text-sm text-slate-600">
            <Avatar name={actor?.displayName ?? "?"} url={actor?.avatarUrl} seed={a.actorId} size="sm" />
            <div className="min-w-0 flex-1">
              {lines.map((l, i) => (
                <p key={i}><strong className="font-semibold text-slate-800">{name(a.actorId)}</strong> {l}</p>
              ))}
              <p className="text-xs text-slate-500" title={formatDateTime(a.createdAt)}>{relativeTime(a.createdAt)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
