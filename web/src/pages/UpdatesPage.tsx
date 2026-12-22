import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarPlus, CalendarCog, LogIn, LogOut, Clock } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { holidaySet, upcoming, watchAnnouncements } from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { formatDate, todayISO, workdayISO } from "@/lib/dates";
import { PLACE_LABELS, formatWorked, punch, sessionsOf, watchPunches, workedMs, type PunchDoc, type PunchPlace } from "@/lib/punches";
import { leaveBalance, watchLeaves } from "@/lib/leave";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { AnnouncementsAdmin } from "@/components/leave/AnnouncementsAdmin";
import { ApplyLeaveModal } from "@/components/leave/ApplyLeaveModal";
import { LeaveCalendar } from "@/components/leave/LeaveCalendar";
import { LeaveFeed, LeaveRow } from "@/components/leave/LeaveFeed";
import { UpcomingPanel } from "@/components/leave/UpcomingPanel";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/Toast";
import { Button, Spinner, StateMessage } from "@/components/ui";

function Card({ title, subtitle, children, tone }: { title: string; subtitle?: string; children: React.ReactNode; tone?: "attention" }) {
  return (
    <section className={`surface overflow-hidden rounded-2xl ${tone === "attention" ? "ring-2 ring-amber-300/80" : ""}`}>
      <div className="border-b border-slate-200/70 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/** Leave requests and decisions, who is away, and upcoming birthdays and holidays, for the whole team. */
export function UpdatesPage() {
  const { user, role } = useSignedIn();
  const { byId, users } = useUsers();
  const [leaves, setLeaves] = useState<LeaveDoc[] | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [managing, setManaging] = useState(false);
  const [punches, setPunches] = useState<PunchDoc[]>([]);
  const [punching, setPunching] = useState(false);
  const [place, setPlace] = useState<PunchPlace>("office");
  const [workday, setWorkday] = useState(workdayISO());
  const [tick, setTick] = useState(Date.now());
  const toast = useToast();
  const isAdmin = role === "admin";

  // The working day resets at 9:15 AM; keep the page in step if it stays open across that moment.
  useEffect(() => {
    const t = setInterval(() => { setTick(Date.now()); setWorkday(workdayISO()); }, 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => watchPunches(workday, isAdmin ? null : user.uid, setPunches, () => setPunches([])), [workday, isAdmin, user.uid]);

  const today = todayISO();
  const mine = useMemo(() => punches.filter((p) => p.userId === user.uid), [punches, user.uid]);
  const signedIn = mine.length > 0 && mine[mine.length - 1].kind === "in";
  const adminIds = useMemo(() => (users ?? []).filter((u) => u.role === "admin" && u.active).map((u) => u.uid), [users]);
  const timeOf = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const byPerson = useMemo(() => {
    const m = new Map<string, PunchDoc[]>();
    for (const p of punches) m.set(p.userId, [...(m.get(p.userId) ?? []), p]);
    return [...m.entries()].map(([uid, list]) => ({ uid, sessions: sessionsOf(list), open: list[list.length - 1].kind === "in" }));
  }, [punches]);
  async function doPunch() {
    setPunching(true);
    try {
      const lastPlace = mine.length ? mine[mine.length - 1].place : place;
      await punch(user.uid, workday, signedIn ? "out" : "in", signedIn ? lastPlace : place, adminIds);
    } catch (e) { toast(errorMessage(e), "error"); } finally { setPunching(false); }
  }

  useEffect(() => watchLeaves(setLeaves, (e) => setError(errorMessage(e))), []);
  useEffect(() => watchAnnouncements(setAnnouncements, (e) => setError(errorMessage(e))), []);

  const holidays = useMemo(() => holidaySet(announcements ?? []), [announcements]);
  const items = useMemo(() => upcoming(announcements ?? [], today), [announcements, today]);
  const waiting = useMemo(
    () => (leaves ?? []).filter((l) => l.approverId === user.uid && (l.status === "pending" || (l.status === "approved" && l.cancelRequested && l.endDate >= today))),
    [leaves, user.uid, today]
  );
  const awayToday = useMemo(
    () => (leaves ?? []).filter((l) => l.status === "approved" && l.startDate <= today && today <= l.endDate),
    [leaves, today]
  );
  const balance = useMemo(() => leaveBalance(leaves ?? [], user.uid, holidays), [leaves, user.uid, holidays]);

  return (
    <>
      <PageHeader
        title="Updates"
        subtitle="Leave, birthdays and holidays for the whole team."
        actions={
          <>
            {role === "admin" && (
              <Button variant="secondary" icon={CalendarCog} onClick={() => setManaging(true)}>Birthdays and holidays</Button>
            )}
            <Button icon={CalendarPlus} onClick={() => setApplying(true)}>Apply for leave</Button>
            {signedIn ? (
              <Button variant="danger" icon={LogOut} onClick={doPunch} disabled={punching}>Sign out</Button>
            ) : (
              <>
                <select aria-label="Where are you working from?" value={place} onChange={(e) => setPlace(e.target.value as PunchPlace)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700">
                  <option value="office">Office</option>
                  <option value="home">Work from home</option>
                </select>
                <Button variant="success" icon={LogIn} onClick={doPunch} disabled={punching}>Sign in</Button>
              </>
            )}
          </>
        }
      />

      {error ? (
        <StateMessage icon={AlertTriangle} tone="error" title="Updates couldn't load" body={error} />
      ) : !leaves || !announcements ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            {waiting.length > 0 && (
              <Card tone="attention" title={`Waiting for you (${waiting.length})`} subtitle="Leave requests that name you as the approver.">
                <ul className="divide-y divide-slate-200/70">
                  {waiting.map((l) => <LeaveRow key={l.id} leave={l} holidays={holidays} />)}
                </ul>
              </Card>
            )}
            <Card title="Team calendar" subtitle="Round photos show who is on leave. A solid ring is approved; a dashed ring is waiting for approval.">
              <LeaveCalendar leaves={leaves} announcements={announcements} />
            </Card>
            <Card title="Leave updates" subtitle="Every request and decision, newest first.">
              <LeaveFeed leaves={leaves} holidays={holidays} actionsElsewhere={new Set(waiting.map((l) => l.id))} />
            </Card>
          </div>

          <div className="min-w-0 space-y-6">
            <Card title="Your leave this year">
              <div className="px-4 py-4">
                <p className="text-2xl font-bold tracking-tight text-slate-900">
                  {balance.left} <span className="text-sm font-medium text-slate-500">of {balance.total} paid days left</span>
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200/80" role="img" aria-label={`${balance.used} of ${balance.total} days used`}>
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, (balance.used / balance.total) * 100)}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {balance.used} used{balance.pending ? `, ${balance.pending} waiting for approval` : ""}. Unpaid leave isn't counted.
                </p>
              </div>
            </Card>
            <Card title={isAdmin ? "Attendance today" : "Your attendance today"} subtitle={isAdmin ? `${byPerson.filter((x) => x.open).length} signed in now \u00b7 day resets at 9:15 AM` : "Day resets at 9:15 AM"}>
              {byPerson.length ? (
                <ul className="divide-y divide-slate-200/70 px-4 text-sm text-slate-800">
                  {byPerson.map(({ uid, sessions, open }) => (
                    <li key={uid} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-medium">
                          <span className={`h-2 w-2 rounded-full ${open ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden />
                          {uid === user.uid ? "You" : byId.get(uid)?.displayName ?? "Someone"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3 w-3" />{formatWorked(workedMs(sessions, tick))}</span>
                      </div>
                      <ul className="mt-1 space-y-0.5 pl-4 text-xs text-slate-500">
                        {sessions.map((s, k) => (
                          <li key={k}>{timeOf(s.start)} \u2013 {s.end ? timeOf(s.end) : "now"} \u00b7 {PLACE_LABELS[s.place]}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-4 text-sm text-slate-500">{isAdmin ? "Nobody has signed in yet." : "You haven't signed in yet."}</p>
              )}
            </Card>
            <Card title="Away today">
              {awayToday.length ? (
                <ul className="px-4 py-3 text-sm text-slate-800">
                  {awayToday.map((l) => (
                    <li key={l.id} className="flex items-center gap-2 py-1">
                      <Avatar name={byId.get(l.applicantId)?.displayName ?? "?"} url={byId.get(l.applicantId)?.avatarUrl} seed={l.applicantId} size="sm" />
                      <span>
                        <span className="font-semibold">{byId.get(l.applicantId)?.displayName ?? "Former teammate"}</span>
                        <span className="text-slate-500"> · {l.endDate === today ? "today only" : `until ${formatDate(l.endDate)}`}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-4 text-sm text-slate-500">Nobody is on leave today.</p>
              )}
            </Card>
            <Card title="Upcoming" subtitle="Birthdays and holidays in the next 30 days.">
              <UpcomingPanel items={items} />
            </Card>
          </div>
        </div>
      )}

      <ApplyLeaveModal open={applying} onClose={() => setApplying(false)} holidays={holidays} />
      {role === "admin" && <AnnouncementsAdmin open={managing} onClose={() => setManaging(false)} announcements={announcements ?? []} />}
    </>
  );
}
