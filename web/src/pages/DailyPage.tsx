import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, History, NotebookPen, RefreshCw } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { addDaysISO, todayISO } from "@/lib/dates";
import {
  describeActivity,
  loadActivity,
  loadContext,
  loadMyNote,
  loadNotesForDate,
  loadNotesForUser,
  localDay,
  namesFrom,
  saveNote,
  type DailyContext,
  type DayActivity,
  type NoteFields,
} from "@/lib/daily";
import { useUserName, useUsers } from "@/lib/users";
import type { DailyUpdateDoc, UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { taskUrl } from "@/components/board/TaskCard";
import { useToast } from "@/components/Toast";
import { Alert, Badge, Button, Spinner } from "@/components/ui";

const HISTORY_DAYS = 7;
const isISO = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

function formatDay(iso: string, withWeekday = true) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    ...(withWeekday ? { weekday: "long" } : {}),
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function timeOf(a: DayActivity) {
  return a.createdAt ? a.createdAt.toDate().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
}

interface Loaded {
  key: string;
  activity: DayActivity[];
  notes: DailyUpdateDoc[];
  ctx: DailyContext;
}

/** Loads activity + notes for a key; reload() fetches again. */
function useDailyData(key: string, load: () => Promise<{ activity: DayActivity[]; notes: DailyUpdateDoc[] }>) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    (async () => {
      const { activity, notes } = await load();
      const ctx = await loadContext(activity.map((a) => a.taskId));
      if (alive) setData({ key, activity, notes, ctx });
    })().catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, token]);
  return { data: data?.key === key ? data : null, error, reload: () => setToken((t) => t + 1) };
}

// ---------- page ----------
export function DailyPage() {
  const { user, role } = useSignedIn();
  const isAdmin = role === "admin";
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const rawDate = params.get("date");
  const date = isISO(rawDate) && rawDate <= today ? rawDate : today;
  const personParam = params.get("user");
  // Only admins can look at someone else.
  const person = personParam && (isAdmin || personParam === user.uid) ? personParam : null;

  const go = (next: { date?: string; user?: string | null }) => {
    const p = new URLSearchParams(params);
    if (next.date !== undefined) next.date === today ? p.delete("date") : p.set("date", next.date);
    if (next.user !== undefined) next.user ? p.set("user", next.user) : p.delete("user");
    setParams(p);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Daily updates</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isAdmin
              ? "What each person worked on, day by day: their task activity and their written note."
              : "Your task activity for the day, plus a short note on what you did, what's next and anything blocking you."}
          </p>
        </div>
        <DateNav date={date} today={today} onChange={(d) => go({ date: d })} />
      </div>

      {person ? (
        <PersonHistory uid={person} endDate={date} isAdmin={isAdmin} onBack={isAdmin ? () => go({ user: null }) : undefined} />
      ) : isAdmin ? (
        <TeamDay date={date} onOpenPerson={(uid) => go({ user: uid })} />
      ) : (
        <MyDay date={date} onHistory={() => go({ user: user.uid })} />
      )}
    </div>
  );
}

function DateNav({ date, today, onChange }: { date: string; today: string; onChange: (d: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Button variant="secondary" size="sm" aria-label="Previous day" onClick={() => onChange(addDaysISO(date, -1))}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      <label className="relative">
        <span className="sr-only">Date</span>
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => isISO(e.target.value) && e.target.value <= today && onChange(e.target.value)}
          className="h-8 rounded-lg border-0 bg-white px-2.5 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700 dark:[color-scheme:dark]"
        />
      </label>
      <Button variant="secondary" size="sm" aria-label="Next day" disabled={date >= today} onClick={() => onChange(addDaysISO(date, 1))}>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
      {date !== today && (
        <Button variant="ghost" size="sm" onClick={() => onChange(today)}>
          Today
        </Button>
      )}
    </div>
  );
}

// ---------- admin: everyone on one day ----------
function TeamDay({ date, onOpenPerson }: { date: string; onOpenPerson: (uid: string) => void }) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const { data, error, reload } = useDailyData(`team:${date}`, async () => {
    const [activity, notes] = await Promise.all([loadActivity(date, date), loadNotesForDate(date)]);
    return { activity, notes };
  });

  const people = useMemo(() => {
    if (!data || !users) return [];
    const byActor = new Map<string, DayActivity[]>();
    data.activity.forEach((a) => byActor.set(a.actorId, [...(byActor.get(a.actorId) ?? []), a]));
    const noteBy = new Map(data.notes.map((n) => [n.uid, n]));
    const known = new Set(users.map((u) => u.uid));
    // Active people, plus anyone inactive who still did something that day.
    const list = users.filter((u) => u.active || byActor.has(u.uid) || noteBy.has(u.uid));
    return list
      .map((u) => ({ user: u, activity: byActor.get(u.uid) ?? [], note: noteBy.get(u.uid) ?? null }))
      .concat(
        [...byActor.keys()].filter((id) => !known.has(id) && id !== "system").map((id) => ({
          user: { uid: id, displayName: "Former teammate", email: "", active: false } as UserDoc,
          activity: byActor.get(id) ?? [],
          note: null,
        }))
      )
      .sort(
        (a, b) =>
          Number(!!b.note || b.activity.length > 0) - Number(!!a.note || a.activity.length > 0) ||
          a.user.displayName.localeCompare(b.user.displayName)
      );
  }, [data, users]);

  if (error) return <Alert>Daily updates couldn't load: {error}</Alert>;
  if (!data || !users) return <Spinner />;

  const withNote = people.filter((p) => p.note).length;
  const active = people.filter((p) => p.activity.length > 0).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          <CalendarDays className="mr-1.5 inline h-4 w-4 align-[-3px]" aria-hidden />
          <strong className="font-semibold text-slate-800 dark:text-slate-200">{formatDay(date)}</strong> · {withNote} of {people.length} wrote a note ·{" "}
          {active} worked on tasks · {data.activity.length} task update{data.activity.length === 1 ? "" : "s"}
        </p>
        <Button variant="ghost" size="sm" icon={RefreshCw} onClick={reload}>
          Refresh
        </Button>
      </div>
      <ul className="space-y-4">
        {people.map((p) => (
          <li key={p.user.uid}>
            <DayCard
              heading={
                <PersonHeading user={p.user} count={p.activity.length} onOpen={() => onOpenPerson(p.user.uid)} />
              }
              date={date}
              uid={p.user.uid}
              activity={p.activity}
              note={p.note}
              ctx={data.ctx}
              editable={p.user.uid === user.uid}
              onSaved={reload}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PersonHeading({ user, count, onOpen }: { user: UserDoc; count: number; onOpen?: () => void }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={user.displayName} url={user.avatarUrl} seed={user.uid} />
      <div className="min-w-0">
        {onOpen ? (
          <button onClick={onOpen} className="truncate text-left font-semibold text-slate-900 hover:underline dark:text-white" title="See the last 7 days">
            {user.displayName}
          </button>
        ) : (
          <p className="truncate font-semibold text-slate-900 dark:text-white">{user.displayName}</p>
        )}
        <p className="truncate text-xs text-slate-500">
          {user.email}
          {!user.active && " · deactivated"}
        </p>
      </div>
      {count > 0 && <Badge tone="brand">{count} update{count === 1 ? "" : "s"}</Badge>}
    </div>
  );
}

// ---------- member: my day ----------
function MyDay({ date, onHistory }: { date: string; onHistory: () => void }) {
  const { user, profile } = useSignedIn();
  const { data, error, reload } = useDailyData(`me:${user.uid}:${date}`, async () => {
    const [activity, note] = await Promise.all([loadActivity(date, date, user.uid), loadMyNote(user.uid, date)]);
    return { activity, notes: note ? [note] : [] };
  });

  if (error) return <Alert>Your daily update couldn't load: {error}</Alert>;
  if (!data) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="secondary" size="sm" icon={History} onClick={onHistory}>
          My last {HISTORY_DAYS} days
        </Button>
      </div>
      <DayCard
        heading={<PersonHeading user={profile} count={data.activity.length} />}
        date={date}
        uid={user.uid}
        activity={data.activity}
        note={data.notes[0] ?? null}
        ctx={data.ctx}
        editable
        onSaved={reload}
      />
    </div>
  );
}

// ---------- one person, last N days ----------
function PersonHistory({ uid, endDate, isAdmin, onBack }: { uid: string; endDate: string; isAdmin: boolean; onBack?: () => void }) {
  const { user } = useSignedIn();
  const { byId } = useUsers();
  const startDate = addDaysISO(endDate, -(HISTORY_DAYS - 1));
  const { data, error, reload } = useDailyData(`person:${uid}:${endDate}`, async () => {
    const [activity, notes] = await Promise.all([loadActivity(startDate, endDate, uid), loadNotesForUser(uid, startDate, endDate)]);
    return { activity, notes };
  });
  const person = byId.get(uid);
  const back = onBack ?? (() => history.back());

  const days = useMemo(() => {
    const out: { date: string; activity: DayActivity[]; note: DailyUpdateDoc | null }[] = [];
    for (let i = 0; i < HISTORY_DAYS; i++) {
      const d = addDaysISO(endDate, -i);
      out.push({
        date: d,
        activity: (data?.activity ?? []).filter((a) => localDay(a.createdAt) === d),
        note: data?.notes.find((n) => n.date === d) ?? null,
      });
    }
    return out;
  }, [data, endDate]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={back}>
            {isAdmin ? "Everyone" : "Back"}
          </Button>
          {person && <PersonHeading user={person} count={0} />}
        </div>
        <p className="text-sm text-slate-500">
          {formatDay(startDate, false)} – {formatDay(endDate, false)}
        </p>
      </div>
      {error ? (
        <Alert>Daily updates couldn't load: {error}</Alert>
      ) : !data ? (
        <Spinner />
      ) : (
        <ul className="space-y-4">
          {days.map((d) => (
            <li key={d.date}>
              <DayCard
                heading={
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">{formatDay(d.date)}</p>
                    {d.activity.length > 0 && <Badge tone="brand">{d.activity.length} update{d.activity.length === 1 ? "" : "s"}</Badge>}
                  </div>
                }
                date={d.date}
                uid={uid}
                activity={d.activity}
                note={d.note}
                ctx={data.ctx}
                editable={uid === user.uid}
                onSaved={reload}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- shared card ----------
function DayCard({
  heading,
  date,
  uid,
  activity,
  note,
  ctx,
  editable,
  onSaved,
}: {
  heading: ReactNode;
  date: string;
  uid: string;
  activity: DayActivity[];
  note: DailyUpdateDoc | null;
  ctx: DailyContext;
  editable: boolean;
  onSaved: () => void;
}) {
  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5 dark:bg-slate-900 dark:ring-slate-800">
      {heading}
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Task activity</h3>
          <ActivityGroups activity={activity} ctx={ctx} />
        </div>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Daily note</h3>
          {editable ? <NoteEditor uid={uid} date={date} note={note} onSaved={onSaved} /> : <NoteView note={note} />}
        </div>
      </div>
    </section>
  );
}

function ActivityGroups({ activity, ctx }: { activity: DayActivity[]; ctx: DailyContext }) {
  const userName = useUserName();
  const names = namesFrom(ctx, userName);
  const groups = useMemo(() => {
    const m = new Map<string, DayActivity[]>();
    activity.forEach((a) => m.set(a.taskId, [...(m.get(a.taskId) ?? []), a]));
    return [...m.entries()];
  }, [activity]);

  if (!groups.length) return <p className="text-sm text-slate-500">No task activity.</p>;

  return (
    <ul className="space-y-3">
      {groups.map(([taskId, entries]) => {
        const task = ctx.tasks.get(taskId) ?? null;
        const board = task ? ctx.boards.get(task.boardId) ?? null : null;
        return (
          <li key={taskId} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
            <div className="flex flex-wrap items-baseline gap-x-2">
              {task ? (
                <Link to={taskUrl(task.boardId, task.id)} className="font-semibold text-slate-900 hover:underline dark:text-white">
                  {task.title}
                </Link>
              ) : (
                <span className="font-semibold text-slate-500">A deleted task, or one you can't open</span>
              )}
              {board && <span className="text-xs text-slate-500">{board.name}</span>}
            </div>
            <ol className="mt-1.5 space-y-1">
              {entries.flatMap((a) =>
                describeActivity(a, names).map((line, i) => (
                  <li key={`${a.id}-${i}`} className="flex gap-2 text-sm text-slate-600 dark:text-slate-400">
                    <span className="w-16 shrink-0 tabular-nums text-xs leading-5 text-slate-400">{i === 0 ? timeOf(a) : ""}</span>
                    <span className="min-w-0 break-words">{line}</span>
                  </li>
                ))
              )}
            </ol>
          </li>
        );
      })}
    </ul>
  );
}

const NOTE_FIELDS: { key: keyof NoteFields; label: string; placeholder: string }[] = [
  { key: "done", label: "What I did", placeholder: "Finished the login screen, reviewed two PRs…" },
  { key: "plan", label: "What's next", placeholder: "Start on the reports page…" },
  { key: "blockers", label: "Blockers", placeholder: "Waiting on API access from…" },
];

function NoteView({ note }: { note: DailyUpdateDoc | null }) {
  const filled = note ? NOTE_FIELDS.filter((f) => note[f.key]) : [];
  if (!note || !filled.length) return <p className="text-sm text-slate-500">No note written.</p>;
  return (
    <dl className="space-y-3">
      {filled.map((f) => (
        <div key={f.key}>
          <dt className={f.key === "blockers" ? "text-sm font-semibold text-red-700 dark:text-red-400" : "text-sm font-semibold text-slate-800 dark:text-slate-200"}>
            {f.label}
          </dt>
          <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-600 dark:text-slate-400">{note[f.key]}</dd>
        </div>
      ))}
    </dl>
  );
}

function NoteEditor({ uid, date, note, onSaved }: { uid: string; date: string; note: DailyUpdateDoc | null; onSaved: () => void }) {
  const toast = useToast();
  const initial: NoteFields = { done: note?.done ?? "", plan: note?.plan ?? "", blockers: note?.blockers ?? "" };
  const [fields, setFields] = useState<NoteFields>(initial);
  const [busy, setBusy] = useState(false);
  const key = `${note?.id ?? "new"}:${note?.updatedAt?.toMillis() ?? 0}:${date}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setFields(initial), [key]);

  const dirty = NOTE_FIELDS.some((f) => fields[f.key].trim() !== initial[f.key].trim());
  const empty = NOTE_FIELDS.every((f) => !fields[f.key].trim());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveNote(uid, date, fields, !!note);
      toast("Daily note saved");
      onSaved();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      {NOTE_FIELDS.map((f) => (
        <label key={f.key} className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">{f.label}</span>
          <textarea
            value={fields[f.key]}
            onChange={(e) => setFields((s) => ({ ...s, [f.key]: e.target.value }))}
            maxLength={4000}
            rows={f.key === "done" ? 3 : 2}
            placeholder={f.placeholder}
            className="block w-full resize-y rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-500 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700"
          />
        </label>
      ))}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {note?.updatedAt ? `Saved ${note.updatedAt.toDate().toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Only you and admins can see this."}
        </p>
        <Button type="submit" size="sm" icon={NotebookPen} loading={busy} disabled={!dirty || (empty && !note)}>
          {note ? "Save changes" : "Save note"}
        </Button>
      </div>
    </form>
  );
}
