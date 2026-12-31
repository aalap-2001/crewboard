import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { ImagePlus, Megaphone, Trash2, Users, X } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { upcoming } from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { BIRTHDAY_LEFT } from "@/lib/festivals";
import { firstName } from "@/lib/format";
import { NOTICE_DEFAULT_HOURS, NOTICE_IMAGE_ACCEPT, NOTICE_MAX_DAYS, deleteNotice, isLive, loadNoticeImage, postNotice, prepareNoticeImage, setCanAnnounce, watchNotices, type NoticeImage } from "@/lib/notices";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, NoticeDoc } from "@/lib/types";
import { Avatar } from "../Avatar";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, RequiredMark, SelectField, Switch, TextField } from "../ui";

const when = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
/** The value a datetime-local box wants: local time, no seconds. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/**
 * Live announcements for everyone, and a birthday post on the day itself. People who only read it see it as their "Feed";
 * people allowed to post keep the Post button, and admins the "Who can post" switchboard. With `fill` it takes the height
 * it is given on a wide screen, and a long list scrolls inside it.
 */
export function NoticeBoard({ announcements, fill = false }: { announcements: AnnouncementDoc[]; fill?: boolean }) {
  const { user, profile, role } = useSignedIn();
  const { users } = useUsers();
  const toast = useToast();
  const [notices, setNotices] = useState<NoticeDoc[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [posting, setPosting] = useState(false);
  const [managing, setManaging] = useState(false);
  const isAdmin = role === "admin";
  const canPost = isAdmin || !!profile.canAnnounce;

  useEffect(() => watchNotices(setNotices, () => setNotices([])), []);
  // An announcement drops off an open page the moment it expires.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const live = useMemo(() => (notices ?? []).filter((n) => isLive(n, now)), [notices, now]);
  // Worked out from the birthday list each time, so nothing is posted or stored and it is gone the next day.
  const today = new Date(now).toLocaleDateString("en-CA");
  const birthdays = useMemo(() => upcoming(announcements.filter((a) => a.kind === "birthday"), today, 0), [announcements, today]);
  const empty = live.length === 0 && birthdays.length === 0;
  const heading = canPost ? "Announcements" : "Feed";

  const remove = async (n: NoticeDoc) => {
    try {
      await deleteNotice(n);
      toast("Announcement removed");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <section aria-label={heading} className={clsx("surface flex flex-col overflow-hidden rounded-2xl ring-1 ring-brand-200", fill && "lg:h-full")}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 px-4 py-2.5">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900"><Megaphone className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />{heading}</h2>
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Just the icon beside the calendar and on a phone, where there is no room for the words. */}
          {isAdmin && <Button variant="secondary" size="sm" icon={Users} title="Who can post" onClick={() => setManaging(true)}><span className={clsx(fill && "max-sm:sr-only lg:sr-only")}>Who can post</span></Button>}
          {canPost && <Button size="sm" onClick={() => setPosting(true)}>Post</Button>}
        </div>
      </div>
      {empty && !canPost ? (
        <div className="grid min-h-[10rem] flex-1 place-items-center px-6 py-8 text-center">
          {notices && (
            <div>
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-brand-50"><Megaphone className="h-5 w-5 text-brand-500" aria-hidden /></span>
              <p className="mt-3 text-sm font-semibold text-slate-800">Nothing new right now</p>
              <p className="mt-1 text-sm text-slate-500">You're all caught up. Announcements and birthdays will show up here.</p>
            </div>
          )}
        </div>
      ) : empty ? (
        <p className="px-4 py-3 text-sm text-slate-500">Nothing right now. Announcements disappear on their own after {NOTICE_DEFAULT_HOURS} hours, or at the time the poster sets.</p>
      ) : (
        <ul className={clsx("max-h-[26rem] min-h-0 divide-y divide-slate-200/70 overflow-y-auto", fill && "lg:max-h-none lg:flex-1")}>
          {birthdays.map((b) => {
            const mine = b.name.trim().toLowerCase() === profile.displayName.trim().toLowerCase();
            return (
              <li key={b.key} className="flex items-start gap-3 bg-pink-50/70 px-4 py-3">
                <span className="text-xl leading-6" aria-hidden>{BIRTHDAY_LEFT}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{mine ? `Happy birthday, ${firstName(b.name)}!` : `It's ${b.name}'s birthday today!`}</p>
                  <p className="mt-0.5 break-words text-sm text-slate-700">{b.note || (mine ? "Wishing you a wonderful day from everyone on the team." : `Wish ${firstName(b.name)} a happy birthday.`)}</p>
                </div>
              </li>
            );
          })}
          {live.map((n) => (
            <li key={n.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                {n.body && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700">{n.body}</p>}
                {n.image && <NoticePicture notice={n} size={n.image} />}
                <p className="mt-1 text-xs text-slate-500">{n.authorName} · until {when(n.expiresAt.toDate())}</p>
              </div>
              {(isAdmin || n.authorId === user.uid) && (
                <button type="button" aria-label={`Remove announcement ${n.title}`} onClick={() => void remove(n)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-700">
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canPost && <PostModal open={posting} onClose={() => setPosting(false)} />}
      {isAdmin && (
        <Modal open={managing} onClose={() => setManaging(false)} title="Who can post announcements" description="Admins can always post. Switch it on for anyone else you trust with it." size="md">
          <ul className="divide-y divide-slate-200/70">
            {(users ?? []).filter((u) => u.active && u.role !== "admin").map((u) => (
              <li key={u.uid} className="flex items-center gap-3">
                <Avatar name={u.displayName} url={u.avatarUrl} seed={u.uid} size="sm" />
                <div className="min-w-0 flex-1">
                  <Switch
                    label={u.displayName}
                    description={u.designation || u.email}
                    checked={!!u.canAnnounce}
                    onChange={(v) => void setCanAnnounce(u.uid, v).catch((e) => toast(errorMessage(e), "error"))}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}

/** The picture under an announcement. A click opens it in full. */
function NoticePicture({ notice, size }: { notice: NoticeDoc; size: { width: number; height: number } }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    loadNoticeImage(notice.id).then(
      (b) => {
        if (!live) return;
        if (b) setUrl((made = URL.createObjectURL(b)));
        else setFailed(true);
      },
      () => live && setFailed(true)
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [notice.id]);
  if (failed) return <p className="mt-2 text-xs text-slate-500">The image couldn't be loaded. Refresh the page to try again.</p>;
  return (
    <>
      <button type="button" aria-label={`Open the image of ${notice.title}`} disabled={!url} onClick={() => setOpen(true)} className="mt-2 block max-w-full overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200 hover:ring-brand-300">
        {/* The size is known before the picture arrives, so the list doesn't jump. */}
        <img src={url ?? undefined} alt="" width={size.width} height={size.height} className={url ? "h-auto max-h-60 w-auto max-w-full" : "invisible h-auto max-h-60 w-auto max-w-full"} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={notice.title} size="lg">
        {open && url && <img src={url} alt={notice.title} className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg" />}
      </Modal>
    </>
  );
}

function PostModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, profile } = useSignedIn();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"24h" | "custom">("24h");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [image, setImage] = useState<(NoticeImage & { url: string; name: string }) | null>(null);
  const [preparing, setPreparing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (image && URL.revokeObjectURL(image.url)), [image]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      const pic = await prepareNoticeImage(file);
      setImage({ ...pic, name: file.name, url: URL.createObjectURL(new Blob([pic.bytes as BlobPart], { type: pic.contentType })) });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPreparing(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setTitle(""); setBody(""); setMode("24h"); setError(null); setImage(null);
    setUntil(localInput(new Date(Date.now() + NOTICE_DEFAULT_HOURS * 3600_000)));
  }, [open]);

  const submit = async () => {
    setError(null);
    if (!title.trim()) return setError("Add a title.");
    const expiresAt = mode === "24h" ? new Date(Date.now() + NOTICE_DEFAULT_HOURS * 3600_000) : new Date(until);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now() + 60_000) return setError("Choose a time in the future.");
    if (expiresAt.getTime() > Date.now() + NOTICE_MAX_DAYS * 86_400_000 - 60_000) return setError(`An announcement can stay up for at most ${NOTICE_MAX_DAYS} days.`);
    setBusy(true);
    try {
      await postNotice({ uid: user.uid, displayName: profile.displayName }, { title, body, expiresAt, image });
      toast("Announcement posted");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Post an announcement"
      description="Everyone sees it on the Home page until it expires."
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void submit()} loading={busy} disabled={preparing}>Post</Button></>}
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <TextField label="Title" required value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Office closed on Friday" />
        <div>
          <label htmlFor="notice-body" className="mb-1.5 block text-sm font-medium text-slate-700">Message</label>
          <textarea id="notice-body" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} className="block w-full rounded-lg border-0 bg-white px-3 py-2.5 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-inset focus:ring-brand-500" />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Image</p>
          <input ref={picker} type="file" accept={NOTICE_IMAGE_ACCEPT} className="hidden" aria-label="Choose an image" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
          {image ? (
            <div className="flex items-center gap-3 rounded-lg p-2 ring-1 ring-inset ring-slate-300">
              <img src={image.url} alt="" className="h-16 w-16 shrink-0 rounded-md bg-slate-100 object-contain" />
              <p className="min-w-0 flex-1 truncate text-sm text-slate-700">{image.name}</p>
              <Button size="sm" variant="secondary" loading={preparing} onClick={() => picker.current?.click()}>Change</Button>
              <button type="button" aria-label="Remove image" onClick={() => setImage(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-700"><X className="h-4 w-4" aria-hidden /></button>
            </div>
          ) : (
            <Button size="sm" variant="secondary" icon={ImagePlus} loading={preparing} onClick={() => picker.current?.click()}>Add image</Button>
          )}
          <p className="mt-1 text-xs text-slate-500">PNG, JPG or JPEG.</p>
        </div>
        <SelectField label="Stays up for" value={mode} onChange={(e) => setMode(e.target.value as "24h" | "custom")}>
          <option value="24h">24 hours (default)</option>
          <option value="custom">Until a time I choose</option>
        </SelectField>
        {mode === "custom" && (
          <div>
            <label htmlFor="notice-until" className="mb-1.5 block text-sm font-medium text-slate-700">Expires on <RequiredMark /></label>
            <input
              id="notice-until"
              type="datetime-local"
              value={until}
              min={localInput(new Date())}
              max={localInput(new Date(Date.now() + NOTICE_MAX_DAYS * 86_400_000))}
              onChange={(e) => setUntil(e.target.value)}
              className="h-10 w-full rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400"
            />
            <p className="mt-1 text-xs text-slate-500">Up to {NOTICE_MAX_DAYS} days from now, in your local time.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
