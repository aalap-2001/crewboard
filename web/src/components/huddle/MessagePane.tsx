import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ArrowLeft, FileText, Hash, Info, Lock, Paperclip, Pencil, Phone, SendHorizontal, Trash2, Video, X } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { checkAttachments, deleteMessage, editMessage, endCall, joinChannel, markRead, openAttachment, sendMessage, startCall, watchMessages, type ChannelDoc, type MessageDoc } from "@/lib/huddle";
import { ACCEPT_ATTR, formatBytes } from "@/lib/files";
import { useUsers } from "@/lib/users";
import { Avatar, AvatarStack } from "@/components/Avatar";
import { Button, Spinner } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ChannelDetailsModal } from "./ChannelModals";

const PAGE = 60;
/** A call card stays live for this long after it starts, in case nobody ended it. */
const CALL_LIFETIME_MS = 6 * 60 * 60 * 1000;
const timeOf = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dayKey = (d: Date) => d.toLocaleDateString("en-CA");
const dayLabel = (d: Date) => {
  const k = dayKey(d);
  const now = new Date();
  if (k === dayKey(now)) return "Today";
  if (k === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
};

/** Message text with web addresses turned into links. */
function Body({ text, mine }: { text: string; mine?: boolean }) {
  const parts: ReactNode[] = [];
  const re = /(https?:\/\/[^\s<]+)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(text.slice(last, i));
    const url = m[0].replace(/[.,;:!?)]+$/, "");
    parts.push(<a key={i} href={url} target="_blank" rel="noopener noreferrer" className={mine ? "text-white underline decoration-white/60 hover:decoration-white" : "text-brand-700 underline decoration-brand-300 hover:decoration-brand-700"}>{url}</a>);
    if (url.length < m[0].length) parts.push(m[0].slice(url.length));
    last = i + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{parts}</p>;
}

export function MessagePane({
  channel,
  onBack,
  onJoinCall,
  onLeft,
}: {
  channel: ChannelDoc;
  onBack: () => void;
  onJoinCall: (room: string, title: string) => void;
  onLeft: () => void;
}) {
  const { user, role } = useSignedIn();
  const { byId } = useUsers();
  const toast = useToast();
  const [messages, setMessages] = useState<MessageDoc[] | null>(null);
  const [max, setMax] = useState(PAGE);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [details, setDetails] = useState(false);
  const [calling, setCalling] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const isMember = channel.memberIds.includes(user.uid);
  const dmPerson = channel.kind === "dm" ? byId.get(channel.memberIds.find((id) => id !== user.uid) ?? user.uid) : undefined;
  const title = channel.kind === "dm" ? dmPerson?.displayName ?? "Former teammate" : `#${channel.name}`;
  const myName = byId.get(user.uid)?.displayName ?? "Someone";

  useEffect(() => {
    setMessages(null);
    setMax(PAGE);
    setText("");
    setFiles([]);
    setEditing(null);
    stick.current = true;
  }, [channel.id]);
  useEffect(() => watchMessages(channel.id, max, setMessages, () => setMessages([])), [channel.id, max]);

  // Stay at the bottom for new messages, unless the person has scrolled up to read.
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Looking at it marks it read. Not while the tab is in the background: then nobody has seen it yet.
  const newest = messages?.length ? messages[messages.length - 1].createdAt?.toMillis() ?? 0 : 0;
  useEffect(() => {
    if (!isMember && channel.kind === "channel") return;
    let t: number | undefined;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", look);
      t = window.setTimeout(() => void markRead(user.uid, channel.id).catch(() => undefined), 400);
    };
    document.addEventListener("visibilitychange", look);
    look();
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.clearTimeout(t);
    };
  }, [channel.id, newest, user.uid, isMember, channel.kind]);

  async function send() {
    const body = text.trim();
    if ((!body && !files.length) || sending) return;
    setSending(true);
    try {
      stick.current = true;
      await sendMessage(user.uid, channel, body, files, [...byId.values()]);
      setText("");
      setFiles([]);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSending(false);
    }
  }

  function addFiles(list: FileList | File[] | null) {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    const next = [...files, ...picked];
    const problem = checkAttachments(next);
    if (problem) return toast(problem, "error");
    setFiles(next);
  }

  async function call() {
    setCalling(true);
    try {
      const room = await startCall(user.uid, channel, myName);
      onJoinCall(room, title);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setCalling(false);
    }
  }

  const rows = useMemo(() => {
    const out: { m: MessageDoc; head: boolean; day: string | null }[] = [];
    let prev: MessageDoc | null = null;
    for (const m of messages ?? []) {
      const at = (m.createdAt ?? null)?.toDate() ?? new Date();
      const pAt = prev?.createdAt?.toDate() ?? null;
      const newDay = !pAt || dayKey(pAt) !== dayKey(at);
      const head = newDay || !prev || prev.authorId !== m.authorId || prev.kind !== "text" || m.kind !== "text" || at.getTime() - (pAt?.getTime() ?? 0) > 5 * 60_000;
      out.push({ m, head, day: newDay ? dayLabel(at) : null });
      prev = m;
    }
    return out;
  }, [messages]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-slate-200/70 px-4 py-2.5">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="-ml-1 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden">
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
        {channel.kind === "dm" ? (
          <Avatar name={dmPerson?.displayName ?? "?"} url={dmPerson?.avatarUrl} seed={dmPerson?.uid} size="sm" />
        ) : channel.private ? (
          <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        ) : (
          <Hash className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold text-slate-900">{channel.kind === "dm" ? title : channel.name}</h1>
          {channel.kind === "channel" && channel.topic && <p className="truncate text-xs text-slate-500">{channel.topic}</p>}
          {channel.kind === "dm" && dmPerson?.department && <p className="truncate text-xs text-slate-500">{dmPerson.department}</p>}
        </div>
        {channel.kind === "channel" && (
          <button type="button" onClick={() => setDetails(true)} className="hidden items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-100 sm:flex" aria-label={`${channel.memberIds.length} members. Channel details`}>
            <AvatarStack people={channel.memberIds.map((id) => byId.get(id)).filter((u): u is NonNullable<typeof u> => !!u)} max={3} size="sm" />
            <span className="text-xs font-medium text-slate-600">{channel.memberIds.length}</span>
          </button>
        )}
        {isMember && (
          <Button size="sm" variant="secondary" icon={Video} loading={calling} onClick={() => void call()}>
            <span className="max-sm:sr-only">Start call</span>
          </Button>
        )}
        {channel.kind === "channel" && (
          <button type="button" onClick={() => setDetails(true)} aria-label="Channel details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <Info className="h-4 w-4" aria-hidden />
          </button>
        )}
      </header>

      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
      >
        {!messages ? (
          <div className="grid h-full place-items-center"><Spinner /></div>
        ) : (
          <>
            {messages.length >= max && (
              <div className="mb-3 text-center">
                <button type="button" onClick={() => { stick.current = false; setMax((n) => n + PAGE); }} className="text-xs font-semibold text-brand-700 hover:underline">Load earlier messages</button>
              </div>
            )}
            {messages.length === 0 && (
              <div className="grid h-full place-items-center text-center">
                <div>
                  <p className="text-base font-semibold text-slate-800">{channel.kind === "dm" ? `This is the start of your conversation with ${title}.` : `Welcome to ${title}`}</p>
                  <p className="mt-1 text-sm text-slate-500">{isMember ? "Say hello, or start a call." : "Join the channel to start talking."}</p>
                </div>
              </div>
            )}
            {rows.map(({ m, head, day }) => {
              const author = byId.get(m.authorId);
              const at = m.createdAt?.toDate() ?? new Date();
              const mine = m.authorId === user.uid;
              return (
                <div key={m.id}>
                  {day && (
                    <div className="my-3 flex items-center gap-3 text-xs font-semibold text-slate-500">
                      <span className="h-px flex-1 bg-slate-200" />{day}<span className="h-px flex-1 bg-slate-200" />
                    </div>
                  )}
                  {m.kind === "call" && m.callRoom ? (
                    <div className={clsx("my-1.5 flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1", channel.callRoom === m.callRoom && Date.now() - at.getTime() < CALL_LIFETIME_MS ? "bg-emerald-50 ring-emerald-200" : "bg-slate-50 ring-slate-200")}>
                      <span className={clsx("grid h-8 w-8 shrink-0 place-items-center rounded-full text-white", channel.callRoom === m.callRoom && Date.now() - at.getTime() < CALL_LIFETIME_MS ? "bg-emerald-600" : "bg-slate-400")}><Phone className="h-4 w-4" aria-hidden /></span>
                      <p className="min-w-0 flex-1 text-sm text-slate-800"><span className="font-semibold">{author?.displayName ?? "Someone"}</span> started a call <span className="text-xs text-slate-500">· {timeOf(at)}</span></p>
                      {channel.callRoom === m.callRoom && Date.now() - at.getTime() < CALL_LIFETIME_MS ? (
                        <>
                          {mine && <button type="button" onClick={() => void endCall(channel.id).catch((e) => toast(errorMessage(e), "error"))} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white">End call</button>}
                          <Button size="sm" variant="success" onClick={() => onJoinCall(m.callRoom!, title)}>Join</Button>
                        </>
                      ) : (
                        <span className="rounded-full bg-slate-200/70 px-2.5 py-1 text-xs font-semibold text-slate-500">Call ended</span>
                      )}
                    </div>
                  ) : (
                    <div className={clsx("group relative flex gap-2.5 rounded-lg px-2", mine && "flex-row-reverse", head ? "mt-2.5 pt-1" : "")}>
                      <div className="w-8 shrink-0 pt-0.5">
                        {head ? <Avatar name={author?.displayName ?? "?"} url={author?.avatarUrl} seed={m.authorId} size="sm" /> : <span className="block" />}
                      </div>
                      <div className={clsx("flex min-w-0 max-w-[85%] flex-col pb-0.5 sm:max-w-[70%]", mine ? "ml-auto items-end" : "mr-auto items-start")}>
                        {head && (
                          <p className="mb-0.5 px-1 text-sm">{!mine && <span className="font-semibold text-slate-900">{author?.displayName ?? "Former teammate"} </span>}<span className="text-xs text-slate-500">{timeOf(at)}</span></p>
                        )}
                        {editing?.id === m.id ? (
                          <form
                            className="mt-1 space-y-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!editing.body.trim()) return;
                              void editMessage(channel.id, m.id, editing.body).then(() => setEditing(null)).catch((err) => toast(errorMessage(err), "error"));
                            }}
                          >
                            <textarea
                              autoFocus
                              value={editing.body}
                              maxLength={4000}
                              onChange={(e) => setEditing({ id: m.id, body: e.target.value })}
                              onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
                              rows={2}
                              className="block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500"
                            />
                            <div className="flex gap-2"><Button size="sm" type="submit">Save</Button><Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div>
                          </form>
                        ) : (
                          <div className={clsx("flex max-w-full min-w-0 items-center gap-1.5", mine && "flex-row-reverse")}>
                          <div className={clsx("min-w-0 max-w-full rounded-2xl px-3.5 py-2 shadow-sm", mine ? "rounded-tr-md bg-brand-600 text-white" : "rounded-tl-md bg-white text-slate-800 ring-1 ring-slate-200")}>{m.body && <Body text={m.body} mine={mine} />}
                            {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                              <ul className={clsx("space-y-1.5", m.body && "mt-2")}>
                                {m.attachments.map((a) => (
                                  <li key={String(a.id)}>
                                    <button
                                      type="button"
                                      onClick={() => void openAttachment(channel.id, m.id, a).catch((e) => toast(errorMessage(e), "error"))}
                                      className={clsx("flex w-full max-w-xs items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition", mine ? "bg-white/15 hover:bg-white/25" : "bg-slate-50 ring-1 ring-slate-200 hover:bg-slate-100")}
                                    >
                                      <FileText className="h-5 w-5 shrink-0" aria-hidden />
                                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{String(a.name)}</span><span className={clsx("block text-[11px]", mine ? "text-white/75" : "text-slate-500")}>{formatBytes(Number(a.size) || 0)}</span></span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}{m.edited && <span className={clsx("text-[11px]", mine ? "text-white/70" : "text-slate-400")}> (edited)</span>}</div>
                          {(mine || (role === "admin" && channel.kind === "channel" && !channel.private)) && (
                        <div className="flex shrink-0 gap-0.5 rounded-lg bg-white p-0.5 opacity-100 shadow ring-1 ring-slate-200 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                          {mine && <button type="button" aria-label="Edit message" onClick={() => setEditing({ id: m.id, body: m.body })} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Pencil className="h-3.5 w-3.5" aria-hidden /></button>}
                          <button
                            type="button"
                            aria-label="Delete message"
                            onClick={() => { if (window.confirm("Delete this message for everyone?")) void deleteMessage(channel.id, m).catch((err) => toast(errorMessage(err), "error")); }}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          ><Trash2 className="h-3.5 w-3.5" aria-hidden /></button>
                        </div>
                          )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      {isMember ? (
        <form
          className="border-t border-slate-200/70 p-3"
          onSubmit={(e) => { e.preventDefault(); void send(); }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
          onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } }}
        >
          {files.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-2" aria-label="Files to send">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex max-w-[16rem] items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-300">
                  <FileText className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{f.name}</span>
                  <span className="shrink-0 text-slate-500">{formatBytes(f.size)}</span>
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((l) => l.filter((_x, j) => j !== i))} className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X className="h-3.5 w-3.5" aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-2 rounded-xl bg-white p-2 ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-500">
            <input ref={picker} type="file" multiple accept={ACCEPT_ATTR} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <button type="button" aria-label="Attach files" title="Attach files" onClick={() => picker.current?.click()} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <Paperclip className="h-4 w-4" aria-hidden />
            </button>
            <label htmlFor="huddle-composer" className="sr-only">Message {title}</label>
            <textarea
              id="huddle-composer"
              value={text}
              rows={1}
              maxLength={4000}
              placeholder={`Message ${title}`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
              className="max-h-40 min-h-[2.25rem] flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-sm [field-sizing:content] focus:outline-none focus:ring-0"
            />
            <Button type="submit" size="sm" icon={SendHorizontal} loading={sending} disabled={!text.trim() && !files.length} aria-label="Send message"><span className="max-sm:sr-only">Send</span></Button>
          </div>
          <p className="mt-1 px-1 text-[11px] text-slate-400">Enter to send, Shift+Enter for a new line. {channel.kind === "channel" && "Type @name or @all to alert people. "}Attach up to 3 files, 5 MB each.</p>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 bg-slate-50 px-4 py-3">
          <p className="text-sm text-slate-600">You're viewing this channel. Join to post and start calls.</p>
          <Button size="sm" onClick={() => void joinChannel(user.uid, channel.id).catch((e) => toast(errorMessage(e), "error"))}>Join channel</Button>
        </div>
      )}

      {channel.kind === "channel" && <ChannelDetailsModal open={details} onClose={() => setDetails(false)} channel={channel} onLeft={onLeft} />}
    </div>
  );
}
