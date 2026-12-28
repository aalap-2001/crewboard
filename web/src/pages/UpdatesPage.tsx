import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Download, Home, LogIn, LogOut, Clock } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { downloadAnnouncementsXlsx, holidaySet, upcoming, watchAnnouncements } from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { todayISO, workdayISO } from "@/lib/dates";
import { PLACE_LABELS, formatWorked, isSignedIn, punch, sessionsOf, watchPunches, workedMs, type PunchDoc, type PunchPlace } from "@/lib/punches";
import { approversOf, leaveBalance, watchLeaves } from "@/lib/leave";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { AnnouncementsAdmin } from "@/components/leave/AnnouncementsAdmin";
import { GoogleCalendarButton } from "@/components/gcal/GoogleCalendarModal";
import { AttendanceModal } from "@/components/leave/AttendanceModal";
import { ApplyLeaveModal } from "@/components/leave/ApplyLeaveModal";
import { NoticeBoard } from "@/components/leave/NoticeBoard";
import { RequestMenu } from "@/components/leave/RequestMenu";
import { LeaveCalendar } from "@/components/leave/LeaveCalendar";
import { LeaveFeed, LeaveRow } from "@/components/leave/LeaveFeed";
import { UpcomingPanel } from "@/components/leave/UpcomingPanel";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/Toast";
import { Button, InlineSelect, Spinner, StateMessage } from "@/components/ui";

function Card({
  title,
  subtitle,
  action,
  children,
  tone,
  scroll,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  tone?: "attention";
  /** Tailwind max-height class: the body scrolls inside the card instead of making the page longer. */
  scroll?: string;
}) {
  return (
    <section className={`surface flex min-h-0 flex-col overflow-hidden rounded-2xl ${tone === "attention" ? "ring-2 ring-amber-300/80" : ""}`}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className={scroll ? `${scroll} overflow-y-auto` : undefined}>{children}</div>
    </section>
  );
}

/** Leave requests and decisions, who is away, and upcoming birthdays and holidays, for the whole team. */
export function UpdatesPage() {
  const { user, role } = useSignedIn();
  const { byId } = useUsers();
  const [leaves, setLeaves] = useState<LeaveDoc[] | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  // "main" is the calendar page; "requests" is the full Requests & decisions page.
  const [view, setView] = useState<"main" | "requests">("main");
  // When this person last opened Requests & decisions, kept on this device. Decisions after it count as news.
  const seenKey = `onedesk.requestsSeen.${user.uid}`;
  const [seenAt, setSeenAt] = useState(() => {
    try {
      const v = Number(localStorage.getItem(seenKey));
      if (v > 0) return v;
      localStorage.setItem(seenKey, String(Date.now()));
    } catch { /* storage unavailable: nothing is ever "new" */ }
    return Date.now();
  });
  const [managing, setManaging] = useState(false);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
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
  const signedIn = isSignedIn(mine, tick);
  const timeOf = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const byPerson = useMemo(() => {
    const m = new Map<string, PunchDoc[]>();
    for (const p of punches) m.set(p.userId, [...(m.get(p.userId) ?? []), p]);
    return [...m.entries()].map(([uid, list]) => ({ uid, sessions: sessionsOf(list, tick), open: isSignedIn(list, tick) }));
  }, [punches, tick]);
  async function doPunch() {
    setPunching(true);
    try {
      const lastPlace = mine.length ? mine[mine.length - 1].place : place;
      await punch(user.uid, workday, signedIn ? "out" : "in", signedIn ? lastPlace : place);
    } catch (e) { toast(errorMessage(e), "error"); } finally { setPunching(false); }
  }

  useEffect(() => watchLeaves(isAdmin, user.uid, setLeaves, (e) => setError(errorMessage(e))), [isAdmin, user.uid]);
  useEffect(() => watchAnnouncements(setAnnouncements, (e) => setError(errorMessage(e))), []);

  const holidays = useMemo(() => holidaySet(announcements ?? []), [announcements]);
  const items = useMemo(() => upcoming(announcements ?? [], today), [announcements, today]);
  const waiting = useMemo(
    () => (leaves ?? []).filter((l) => approversOf(l).includes(user.uid) && (l.status === "pending" || (l.status === "approved" && l.cancelRequested && l.endDate >= today))),
    [leaves, user.uid, today]
  );
  const decidedForMe = useMemo(
    () => (leaves ?? []).filter((l) => l.applicantId === user.uid && !!l.decidedAt && l.decidedAt.toMillis() > seenAt).length,
    [leaves, user.uid, seenAt]
  );
  const requestBadge = waiting.length + (view === "requests" ? 0 : decidedForMe);
  const openRequests = () => {
    setView("requests");
    const t = Date.now();
    setSeenAt(t);
    try { localStorage.setItem(seenKey, String(t)); } catch { /* ignore */ }
  };
  const awayToday = useMemo(
    () => (leaves ?? []).filter((l) => l.status === "approved" && l.startDate <= today && today <= l.endDate),
    [leaves, today]
  );
  const downloadHolidays = () => void downloadAnnouncementsXlsx(announcements ?? [], { holidaysOnly: true }).catch((e) => toast(errorMessage(e), "error"));
  const thisYear = new Date().getFullYear();
  const balance = useMemo(() => leaveBalance(leaves ?? [], user.uid, holidays, thisYear), [leaves, user.uid, holidays, thisYear]);

  return (
    <>
      <PageHeader
        title="Updates"
        subtitle={isAdmin ? "Leave, birthdays and holidays for the whole team." : "Your leave, birthdays and holidays."}
        actions={
          <>
            <RequestMenu count={requestBadge} onNew={() => setApplying(true)} onList={openRequests} />
            {isAdmin && <Button variant="secondary" icon={Download} onClick={() => setAttendanceOpen(true)}>Attendance</Button>}
            {signedIn ? (
              <Button variant="danger" icon={LogOut} onClick={doPunch} disabled={punching}>Sign out</Button>
            ) : (
              <>
                <InlineSelect aria-label="Where are you working from?" className="w-44 shrink-0" value={place} onChange={(e) => setPlace(e.target.value as PunchPlace)}>
                  <option value="office">Office</option>
                  <option value="home">Work from home</option>
                </InlineSelect>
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
      ) : view === "requests" ? (
        <div className="space-y-4">
          <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => setView("main")}>Back to Updates</Button>
          {waiting.length > 0 && (
            <Card tone="attention" title={`Waiting for you (${waiting.length})`} subtitle="Requests that name you as an approver.">
              <ul className="divide-y divide-slate-200/70">
                {waiting.map((l) => <LeaveRow key={l.id} leave={l} holidays={holidays} />)}
              </ul>
            </Card>
          )}
          <Card title="Requests and decisions" subtitle={isAdmin ? "Newest first." : "Your requests, and requests that name you. Newest first."}>
            <LeaveFeed leaves={leaves} holidays={holidays} actionsElsewhere={new Set(waiting.map((l) => l.id))} />
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <NoticeBoard />
          {/* Row 1: four small cards about today. Each one scrolls inside itself, so the row stays short. */}
          <div className={`grid gap-4 sm:grid-cols-2 ${isAdmin ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            <Card title={`Your leave in ${balance.year}`}>
              <div className="px-4 py-3">
                <p className="text-xl font-bold tracking-tight text-slate-900">
                  {balance.left} <span className="text-sm font-medium text-slate-500">of {balance.total} paid days left</span>
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/80" role="img" aria-label={`${balance.used} of ${balance.total} days used`}>
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, (balance.used / balance.total) * 100)}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {balance.used} used{balance.pending ? `, ${balance.pending} waiting` : ""}. Starts again every Jan 1. Unpaid leave and work from home aren't counted.
                </p>
              </div>
            </Card>
            <Card title={isAdmin ? "Attendance today" : "Your attendance today"} subtitle={isAdmin ? `${byPerson.filter((x) => x.open).length} signed in now \u00b7 resets at 9:15 AM` : "Resets at 9:15 AM"} scroll="max-h-[8.5rem]">
              {byPerson.length ? (
                <ul className="divide-y divide-slate-200/70 px-4 text-sm text-slate-800">
                  {byPerson.map(({ uid, sessions, open }) => (
                    <li key={uid} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2 font-medium">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${open ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden />
                          <span className="truncate">{uid === user.uid ? "You" : byId.get(uid)?.displayName ?? "Someone"}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500"><Clock className="h-3 w-3" />{formatWorked(workedMs(sessions, tick))}</span>
                      </div>
                      <ul className="mt-0.5 space-y-0.5 pl-4 text-xs text-slate-500">
                        {sessions.map((s, k) => (
                          <li key={k}>{timeOf(s.start)} – {s.end ? timeOf(s.end) : "now"} · {PLACE_LABELS[s.place]}{s.auto ? " · auto signed out after 9 hours" : ""}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-sm text-slate-500">{isAdmin ? "Nobody has signed in yet." : "You haven't signed in yet."}</p>
              )}
            </Card>
            {isAdmin && (
            <Card title="Away or at home today" scroll="max-h-[8.5rem]">
              {awayToday.length ? (
                <ul className="px-4 py-2 text-sm text-slate-800">
                  {awayToday.map((l) => (
                    <li key={l.id} className="flex items-center gap-2 py-1">
                      <Avatar name={byId.get(l.applicantId)?.displayName ?? "?"} url={byId.get(l.applicantId)?.avatarUrl} seed={l.applicantId} size="sm" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{byId.get(l.applicantId)?.displayName ?? "Former teammate"}</span>
                      {l.type === "wfh" ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-teal-50 px-1.5 py-0.5 text-xs font-semibold text-teal-700"><Home className="h-3 w-3" aria-hidden />Home</span>
                      ) : (
                        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">Leave</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-sm text-slate-500">Everyone is in today.</p>
              )}
            </Card>
            )}
            <Card title="Upcoming" subtitle="Birthdays and holidays, next 30 days" scroll="max-h-[8.5rem]">
              <UpcomingPanel items={items} />
            </Card>
          </div>

          {/* Row 2: the calendar, and the requests next to it (the ones waiting for you first). */}
          <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
            <div className="min-w-0 lg:col-span-7">
              <Card
                title="Team calendar"
                subtitle="Photo: on leave · House: at home · Dashed: waiting"
                action={
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button variant="secondary" size="sm" icon={Download} onClick={downloadHolidays}>Holidays</Button>
                    <GoogleCalendarButton />
                    {isAdmin && <Button variant="secondary" size="sm" onClick={() => setManaging(true)}>Add +</Button>}
                  </div>
                }
              >
                <LeaveCalendar leaves={leaves} announcements={announcements} />
              </Card>
            </div>
            <div className="min-w-0 space-y-4 lg:col-span-5">
              {waiting.length > 0 && (
                <Card tone="attention" title={`Waiting for you (${waiting.length})`} subtitle="Requests that name you as an approver." scroll="max-h-64">
                  <ul className="divide-y divide-slate-200/70">
                    {waiting.map((l) => <LeaveRow key={l.id} leave={l} holidays={holidays} />)}
                  </ul>
                </Card>
              )}
              <Card title="Requests and decisions" subtitle={isAdmin ? "Newest first." : "Your requests, and requests that name you. Newest first."} scroll={waiting.length ? "max-h-64" : "max-h-[26rem]"}>
                <LeaveFeed leaves={leaves} holidays={holidays} actionsElsewhere={new Set(waiting.map((l) => l.id))} />
              </Card>
            </div>
          </div>
        </div>
      )}

      <ApplyLeaveModal open={applying} onClose={() => setApplying(false)} holidays={holidays} />
      {isAdmin && <AttendanceModal open={attendanceOpen} onClose={() => setAttendanceOpen(false)} />}
      {role === "admin" && <AnnouncementsAdmin open={managing} onClose={() => setManaging(false)} announcements={announcements ?? []} />}
    </>
  );
}
