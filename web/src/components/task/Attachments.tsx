import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, ExternalLink, FileText, Link2, Paperclip, Trash2, Upload } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { ACCEPT_ATTR, MAX_FILE_BYTES, checkFile, downloadFile, formatBytes, openFile, removeFile, uploadFile, watchFiles } from "@/lib/files";
import { newId } from "@/lib/firestore";
import { relativeTime } from "@/lib/format";
import { useUserName } from "@/lib/users";
import type { TaskDoc, TaskFileDoc } from "@/lib/types";
import { useToast } from "@/components/Toast";
import { Button, TextField } from "@/components/ui";
import { useTaskUpdate } from "./useTaskUpdate";

function parseUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

/** Recognises common document hosts so links show where they point. */
export function linkSource(raw: string): string | null {
  const u = parseUrl(raw);
  if (!u) return null;
  const h = u.hostname.toLowerCase();
  const p = u.pathname;
  if (h === "docs.google.com") {
    if (p.startsWith("/document")) return "Google Docs";
    if (p.startsWith("/spreadsheets")) return "Google Sheets";
    if (p.startsWith("/presentation")) return "Google Slides";
    if (p.startsWith("/forms")) return "Google Forms";
    return "Google Docs";
  }
  if (h === "drive.google.com") return "Google Drive";
  if (h === "box.com" || h.endsWith(".box.com") || h === "box.net" || h.endsWith(".box.net")) return "Box";
  if (h.endsWith("dropbox.com")) return "Dropbox";
  if (h.endsWith(".sharepoint.com")) return "SharePoint";
  if (h === "onedrive.live.com" || h === "1drv.ms") return "OneDrive";
  if (h.endsWith("notion.so") || h.endsWith("notion.site")) return "Notion";
  if (h.endsWith("figma.com")) return "Figma";
  if (h === "github.com") return "GitHub";
  return null;
}

function FileRow({ task, file, canRemove }: { task: TaskDoc; file: TaskFileDoc; canRemove: boolean }) {
  const { user } = useSignedIn();
  const toast = useToast();
  const name = useUserName();
  const [busy, setBusy] = useState<"open" | "download" | "remove" | null>(null);
  const run = async (kind: "open" | "download" | "remove", fn: () => Promise<unknown>, ok?: string) => {
    setBusy(kind);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
      <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      <button
        type="button"
        onClick={() => void run("open", () => openFile(task.id, file))}
        disabled={!!busy}
        className="min-w-0 flex-1 truncate text-left text-sm font-medium text-brand-700 hover:underline disabled:opacity-60"
        title={`Open ${file.name}`}
      >
        {file.name}
        <span className="ml-2 text-xs font-normal text-slate-500">
          {formatBytes(file.size)} · {name(file.uploadedBy)} · {relativeTime(file.createdAt)}
        </span>
      </button>
      <button
        type="button"
        onClick={() => void run("download", () => downloadFile(task.id, file))}
        disabled={!!busy}
        aria-label={`Download ${file.name}`}
        className="rounded p-1 text-slate-400 hover:text-slate-800"
      >
        <Download className="h-4 w-4" />
      </button>
      {canRemove && (
        <button
          type="button"
          onClick={() => {
            if (confirm(`Remove “${file.name}” from this task?`)) void run("remove", () => removeFile(user.uid, task.id, file), "File removed");
          }}
          disabled={!!busy}
          aria-label={`Remove file ${file.name}`}
          className="rounded p-1 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

export function Attachments({ task }: { task: TaskDoc }) {
  const { user, role } = useSignedIn();
  const toast = useToast();
  const save = useTaskUpdate(task.id);
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<TaskFileDoc[] | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const parsed = parseUrl(url);
  const source = parsed ? linkSource(url) : null;
  const locked = !!task.deleted;

  useEffect(() => watchFiles(task.id, setFiles, () => setFiles([])), [task.id]);

  async function onPick(list: FileList | null) {
    if (!list?.length) return;
    for (const f of Array.from(list)) {
      const problem = checkFile(f);
      if (problem) {
        toast(problem, "error");
        continue;
      }
      setUploading(f.name);
      try {
        await uploadFile(user.uid, task.id, f);
        toast(`“${f.name}” attached`);
      } catch (err) {
        toast(errorMessage(err), "error");
      }
    }
    setUploading(null);
    if (input.current) input.current.value = "";
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!parsed) return;
    const ok = await save({
      attachments: [...task.attachments, { id: newId(), url: parsed.toString(), title: title.trim() || source || parsed.hostname }],
    });
    if (ok) { setUrl(""); setTitle(""); setAdding(false); }
  }

  const empty = task.attachments.length === 0 && (files?.length ?? 0) === 0;

  return (
    <section aria-labelledby="att-h">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id="att-h" className="flex items-center gap-2 font-sans text-sm font-semibold">
          <Paperclip className="h-4 w-4 text-slate-400" aria-hidden /> Attachments
        </h3>
        {!locked && (
          <div className="flex gap-1">
            <input ref={input} type="file" multiple accept={ACCEPT_ATTR} className="sr-only" tabIndex={-1} onChange={(e) => void onPick(e.target.files)} />
            <Button size="sm" variant="ghost" icon={Upload} loading={!!uploading} onClick={() => input.current?.click()}>
              {uploading ? "Uploading…" : "Upload file"}
            </Button>
            {!adding && <Button size="sm" variant="ghost" icon={Link2} onClick={() => setAdding(true)}>Add link</Button>}
          </div>
        )}
      </div>

      {files && files.length > 0 && (
        <ul className="space-y-1">
          {files.map((f) => (
            <FileRow key={f.id} task={task} file={f} canRemove={!locked && (f.uploadedBy === user.uid || role === "admin")} />
          ))}
        </ul>
      )}

      {task.attachments.length > 0 && (
        <ul className="space-y-1">
          {task.attachments.map((a) => {
            const src = linkSource(a.url);
            return (
              <li key={a.id} className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                <Link2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                <a href={a.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-brand-700 hover:underline">
                  {a.title}
                  {src ? (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{src}</span>
                  ) : (
                    <span className="ml-2 text-xs font-normal text-slate-500">{parseUrl(a.url)?.hostname}</span>
                  )}
                  <ExternalLink className="ml-1 inline h-3 w-3" aria-label="(opens in new tab)" />
                </a>
                {!locked && (
                  <button
                    onClick={() => void save({ attachments: task.attachments.filter((x) => x.id !== a.id) })}
                    aria-label={`Remove link ${a.title}`}
                    className="rounded p-1 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {empty && !adding && (
        <p className="text-sm text-slate-500">
          Upload files (PDF, Word, Excel, PowerPoint, images; up to {formatBytes(MAX_FILE_BYTES)} each) or add a link to Google Drive, Google Docs, Box or any other document.
        </p>
      )}

      {adding && (
        <form onSubmit={add} className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3">
          <TextField
            label="Link"
            type="url"
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://drive.google.com/…, https://app.box.com/…, https://docs.google.com/…"
            error={url && !parsed ? "Enter a full link starting with https://" : null}
            hint={source ? `${source} link` : undefined}
          />
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} hint="Optional. Defaults to where the link points (e.g. Google Drive)." />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => { setAdding(false); setUrl(""); setTitle(""); }}>Cancel</Button>
            <Button size="sm" type="submit" disabled={!parsed}>Add link</Button>
          </div>
        </form>
      )}
    </section>
  );
}
