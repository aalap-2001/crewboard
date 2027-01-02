import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, Download, Home, LogIn, LogOut, Clock } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { downloadHolidayCalendar, holidaySet, watchAnnouncements } from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { addDaysISO, formatDate, todayISO } from "@/lib/dates";
import { PLACE_LABELS, dayRecord, formatWorked, openSession, punch, sessionsOf, watchPunches, type PunchDoc, type PunchPlace } from "@/lib/punches";
import { answerStillWorking } from "@/lib/stillWorking";
import { approversOf, isRegularize, isSunday, watchRequests, workedHours } from "@/lib/leave";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { AnnouncementsAdmin } from "@/components/leave/AnnouncementsAdmin";
import { GoogleCalendarButton } from "@/components/gcal/GoogleCalendarModal";
import { AttendanceModal } from "@/components/leave/AttendanceModal";
import { ApplyLeaveModal } from "@/components/leave/ApplyLeaveModal";
import { NoticeBoard } from "@/components/leave/NoticeBoard";
import { RegularizeModal } from "@/components/leave/RegularizeModal";
import { RequestMenu } from "@/components/leave/RequestMenu";
import { LeaveCalendar } from "@/components/leave/LeaveCalendar";
import { LeaveFeed, LeaveRow } from "@/components/leave/LeaveFeed";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/components/Toast";
import { Button, InlineSelect, Spinner, StateMessage } from "@/components/ui";
import { Modal } from "@/components/Modal";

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

/** Marks someone working from home. */
const WfhTag = () => (
  <span title="Working from home" className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-yellow-300 px-1 py-px text-[10px] font-bold leading-4 text-yellow-950">
    <Home className="h-2.5 w-2.5" strokeWidth={2.5} aria-hidden />WFH
  </span>
);

/** Admins: attendance, who is on leave and who hasn't checked in, one at a time in the same panel. `short` leaves room for another card above it. */
function TeamToday({ tabs, short }: { short: boolean; tabs: { label: string; count: number; title: string; body: React.ReactNode }[] }) {
  const [open, setOpen] = useState(0);
  return (
    <section aria-label="Team today" className="surface flex min-h-0 flex-col overflow-hidden rounded-2xl">
      <div role="tablist" aria-label="Team today" className="flex shrink-0 gap-1 border-b border-slate-200/70 p-1.5">
        {tabs.map((t, i) => (
          <button
            key={t.label}
            type="button"
            role="tab"
            aria-selected={open === i}
            title={t.title}
            onClick={() => setOpen(i)}
            className={clsx("flex-auto whitespace-nowrap rounded-lg px-1.5 py-1.5 text-xs font-semibold transition", open === i ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}
          >
            {t.label} · {t.count}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tabs[open].label} className={clsx("h-[17rem] overflow-y-auto", short && "lg:h-[10rem]")}>{tabs[open].body}</div>
    </section>
  );
}

/** Home: the team calendar, attendance, leave requests waiting for a decision, and announcements. */
export function UpdatesPage() {
  const { user, profile, role } = useSignedIn();
  const { users, byId } = useUsers();
  // Every request, and the ones that mean someone is away (all but attendance corrections).
  const [requests, setRequests] = useState<LeaveDoc[] | null>(null);
  const leaves = useMemo(() => requests?.filter((l) => !isRegularize(l)) ?? null, [requests]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [regularizing, setRegularizing] = useState<{ day: string | null } | null>(null);
  // The Requests & decisions popup, opened from the Request menu.
  const [requestsOpen, setRequestsOpen] = useState(false);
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
  const [calDay, setCalDay] = useState(todayISO());
  const [tick, setTick] = useState(Date.now());
  const toast = useToast();
  const isAdmin = role === "admin";

  // Keep the clock and the date moving if the page stays open past midnight.
  useEffect(() => {
    const t = setInterval(() => { setTick(Date.now()); setCalDay(todayISO()); }, 30000);
    return () => clearInterval(t);
  }, []);
  // Today and yesterday: signing in and out is a session that no day change can close, and today's record is kept apart from it.
  useEffect(() => watchPunches([calDay, addDaysISO(calDay, -1)], isAdmin ? null : user.uid, setPunches, () => setPunches([])), [calDay, isAdmin, user.uid]);

  const today = todayISO();
  const mine = useMemo(() => punches.filter((p) => p.userId === user.uid), [punches, user.uid]);
  const mySession = openSession(mine);
  const signedIn = !!mySession;
  // Still signed in from an earlier day: either working past midnight, or yesterday's sign-out was forgotten.
  const fromEarlier = !!mySession && mySession.day < calDay;
  const timeOf = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const byPerson = useMemo(() => {
    const m = new Map<string, PunchDoc[]>();
    for (const p of punches) m.set(p.userId, [...(m.get(p.userId) ?? []), p]);
    return [...m.entries()]
      .map(([uid, list]) => {
        // Today's sessions, plus one still open from before midnight.
        const sessions = sessionsOf(list).filter((s) => s.day === calDay || (s.end === null && !s.missed));
        return { uid, sessions, rec: dayRecord(sessions, tick) };
      })
      .filter((x) => x.sessions.length > 0);
  }, [punches, tick, calDay]);
  async function doPunch(kind: "in" | "out") {
    setPunching(true);
    try {
      // A sign-out is filed on the day of the sign-in it ends; a new sign-in goes on today.
      await (kind === "out" && mySession ? punch(user.uid, mySession.day, "out", mySession.place) : punch(user.uid, calDay, "in", place));
    } catch (e) { toast(errorMessage(e), "error"); } finally { setPunching(false); }
  }

  useEffect(() => watchRequests(isAdmin, user.uid, setRequests, (e) => setError(errorMessage(e))), [isAdmin, user.uid]);
  useEffect(() => watchAnnouncements(setAnnouncements, (e) => setError(errorMessage(e))), []);

  const holidays = useMemo(() => holidaySet(announcements ?? []), [announcements]);
  const waiting = useMemo(
    () => (requests ?? []).filter((l) => approversOf(l).includes(user.uid) && (l.status === "pending" || (l.status === "approved" && l.cancelRequested && l.endDate >= today))),
    [requests, user.uid, today]
  );
  const decidedForMe = useMemo(
    () => (requests ?? []).filter((l) => l.applicantId === user.uid && !!l.decidedAt && l.decidedAt.toMillis() > seenAt).length,
    [requests, user.uid, seenAt]
  );
  const requestBadge = waiting.length + (requestsOpen ? 0 : decidedForMe);
  const openRequests = () => {
    setRequestsOpen(true);
    const t = Date.now();
    setSeenAt(t);
    try { localStorage.setItem(seenKey, String(t)); } catch { /* ignore */ }
  };
  // A leave notification leads here with ?requests=1: open Requests and decisions, then tidy the address.
  const [params, setParams] = useSearchParams();
  const wantsRequests = params.get("requests") === "1";
  useEffect(() => {
    if (!wantsRequests) return;
    openRequests();
    setParams((p) => { p.delete("requests"); return p; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsRequests]);
  // The email that asks "Are you still working?" leads here with ?still=<that check-in>. (In Google Chat the buttons answer it there.)
  const [asked, setAsked] = useState<string | null>(null);
  const stillFor = params.get("still");
  useEffect(() => {
    if (!stillFor) return;
    setAsked(stillFor);
    setParams((p) => { p.delete("still"); return p; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stillFor]);
  const sayStillWorking = async () => {
    setPunching(true);
    try {
      await answerStillWorking(user.uid, asked!);
      setAsked(null);
      toast("Thanks. You stay checked in.", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setPunching(false); }
  };

  const myFixToday = (requests ?? []).find((l) => isRegularize(l) && l.applicantId === user.uid && l.startDate === today && (l.status === "pending" || l.status === "approved"));
  // On leave today. Working from home is not leave: those people check in, and show under Attendance.
  const onLeave = useMemo(
    () => (isSunday(today) ? [] : leaves ?? []).filter((l) => l.type !== "wfh" && l.status === "approved" && l.startDate <= today && today <= l.endDate),
    [leaves, today]
  );
  const attendanceList = byPerson.length ? (
    <ul className="divide-y divide-slate-200/70 px-4 text-sm text-slate-800">
      {byPerson.map(({ uid, sessions, rec }) => {
        const atHome = sessions[sessions.length - 1].place === "home";
        return (
        <li key={uid} className="py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <span className={`h-2 w-2 shrink-0 rounded-full ${rec.open ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden />
              <span className="truncate">{uid === user.uid ? "You" : byId.get(uid)?.displayName ?? "Someone"}</span>
              {atHome && <WfhTag />}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500"><Clock className="h-3 w-3" />{formatWorked(rec.spanMs)}</span>
          </div>
          <ul className="mt-0.5 space-y-0.5 pl-4 text-xs text-slate-500">
            {sessions.map((s, k) => (
              <li key={k}>{timeOf(s.start)} – {s.end ? timeOf(s.end) : s.missed ? "no check-out" : "now"}{atHome && s.place === "home" ? "" : ` · ${PLACE_LABELS[s.place]}`}{s.auto ? " · checked out automatically" : ""}{s.day < calDay ? ` · since ${formatDate(s.day)}` : ""}</li>
            ))}
          </ul>
        </li>
        );
      })}
    </ul>
  ) : (
    <p className="px-4 py-3 text-sm text-slate-500">{isAdmin ? "Nobody has checked in yet." : "You haven't checked in yet."}</p>
  );
  const leaveList = onLeave.length ? (
    <ul className="px-4 py-2 text-sm text-slate-800">
      {onLeave.map((l) => (
        <li key={l.id} className="flex items-center gap-2 py-1">
          <Avatar name={byId.get(l.applicantId)?.displayName ?? "?"} url={byId.get(l.applicantId)?.avatarUrl} seed={l.applicantId} size="sm" />
          <span className="min-w-0 flex-1 truncate font-semibold">{byId.get(l.applicantId)?.displayName ?? "Former teammate"}</span>
          {l.type === "optional" ? (
            <span className="shrink-0 whitespace-nowrap rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-semibold text-sky-700">Optional holiday</span>
          ) : (
            <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{l.halfDay ? "Half-day leave" : "Leave"}</span>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <p className="px-4 py-3 text-sm text-slate-500">{isSunday(today) ? "Today is the weekly off." : "Nobody is on leave today."}</p>
  );
  // Admins: everyone who should be in today and hasn't checked in. Not on Sundays and holidays, nor for a full day of leave.
  const dayOff = isSunday(today) ? "Today is the weekly off." : holidays.has(today) ? "Today is a holiday." : null;
  const notIn = useMemo(() => {
    if (!isAdmin || dayOff) return [];
    const seen = new Set(byPerson.map((x) => x.uid));
    return (users ?? [])
      .filter((u) => u.active && !seen.has(u.uid))
      .map((u) => ({ user: u, asked: (requests ?? []).filter((l) => l.applicantId === u.uid && l.startDate <= today && today <= l.endDate && (l.status === "approved" || l.status === "pending")) }))
      .filter(({ asked }) => !asked.some((l) => l.status === "approved" && l.type !== "wfh" && !l.halfDay))
      .map(({ user: u, asked }) => {
        const l = asked.find((x) => x.status === "approved") ?? asked[0];
        const note = !l ? "" : l.status === "pending" ? (isRegularize(l) ? "Regularize requested" : l.type === "wfh" ? "WFH requested" : "Leave requested") : l.type === "wfh" ? "WFH" : "Half-day leave";
        return { user: u, note };
      })
      .sort((a, b) => a.user.displayName.localeCompare(b.user.displayName));
  }, [isAdmin, dayOff, byPerson, users, requests, today]);
  const notInList = notIn.length ? (
    <ul className="px-4 py-2 text-sm text-slate-800">
      {notIn.map(({ user: u, note }) => (
        <li key={u.uid} className="flex items-center gap-2 py-1">
          <Avatar name={u.displayName} url={u.avatarUrl} seed={u.uid} size="sm" />
          <span className="min-w-0 flex-1 truncate font-semibold">{u.uid === user.uid ? "You" : u.displayName}</span>
          {note === "WFH" ? <WfhTag /> : note && <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{note}</span>}
        </li>
      ))}
    </ul>
  ) : (
    <p className="px-4 py-3 text-sm text-slate-500">{dayOff ?? "Everyone who should be in today has checked in."}</p>
  );
  const hour = new Date(tick).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const downloadHolidays = () => void downloadHolidayCalendar(announcements ?? []).catch((e) => toast(errorMessage(e), "error"));

  return (
    <>
      <PageHeader
        title="Home"
        subtitle={`${greeting}, ${profile.displayName.split(" ")[0]}. Here's your day at a glance.`}
        actions={
          <>
            <RequestMenu count={requestBadge} onNew={() => setApplying(true)} onRegularize={() => setRegularizing({ day: null })} onList={openRequests} />
            {isAdmin && <Button variant="secondary" icon={Download} onClick={() => setAttendanceOpen(true)}>Attendance</Button>}
            {signedIn && (
              <Button variant="danger" icon={LogOut} onClick={() => void doPunch("out")} disabled={punching} title={fromEarlier ? `Checked in since ${formatDate(mySession!.day)}, ${timeOf(mySession!.start)}` : undefined}>
                {fromEarlier ? `Check-Out of ${formatDate(mySession!.day).replace(/, \d{4}$/, "")}` : "Check-Out"}
              </Button>
            )}
            {(!signedIn || fromEarlier) && (
              <>
                <InlineSelect aria-label="Where are you working from?" className="w-44 shrink-0" value={place} onChange={(e) => setPlace(e.target.value as PunchPlace)}>
                  <option value="office">Office</option>
                  <option value="home">Work from home</option>
                </InlineSelect>
                <Button variant="success" icon={LogIn} onClick={() => void doPunch("in")} disabled={punching}>{fromEarlier ? "Check-In for today" : "Check-In"}</Button>
              </>
            )}
          </>
        }
      />

      {error ? (
        <StateMessage icon={AlertTriangle} tone="error" title="Home couldn't load" body={error} />
      ) : !leaves || !announcements ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : (
        // The calendar on the left; everything else beside it, ending level with it. Announcements take whatever height is left.
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8 lg:self-start">
            <Card
              title="Team calendar"
              action={
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button variant="secondary" size="sm" icon={Download} className="w-9 !px-0" aria-label="Holiday calendar (PDF)" title="Holiday calendar (PDF)" onClick={downloadHolidays} />
                  <GoogleCalendarButton />
                  {isAdmin && <Button variant="secondary" size="sm" onClick={() => setManaging(true)}>Add +</Button>}
                </div>
              }
            >
              <LeaveCalendar leaves={leaves} announcements={announcements} />
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            {waiting.length > 0 && (
              <Card tone="attention" title={`Waiting for you (${waiting.length})`} subtitle="Open Request, then Requests & decisions, to see them all." scroll="max-h-64">
                <ul className="divide-y divide-slate-200/70">
                  {waiting.map((l) => <LeaveRow key={l.id} leave={l} holidays={holidays} />)}
                </ul>
              </Card>
            )}
            {isAdmin ? (
              <TeamToday
                short={waiting.length > 0}
                tabs={[
                  { label: "Attendance", count: byPerson.filter((x) => x.rec.open).length, title: "Checked in now. The list shows first check-in to last check-out.", body: attendanceList },
                  { label: "On leave", count: onLeave.length, title: "On leave today", body: leaveList },
                  { label: "Not checked in", count: notIn.length, title: "Should be in today and hasn't checked in. People on leave are not listed.", body: notInList },
                ]}
              />
            ) : (
              <Card title="Your attendance today" subtitle="First check-in to last check-out" scroll="max-h-[8.5rem]">
                {attendanceList}
                {(myFixToday || !mine.some((p) => p.kind === "in" && p.day === calDay)) && (
                  <p className="border-t border-slate-200/70 px-4 py-2 text-xs text-slate-500">
                    {myFixToday ? (
                      <>Regularize: {workedHours(myFixToday)} · {myFixToday.status === "approved" ? "approved" : "waiting for approval"}</>
                    ) : (
                      <button type="button" onClick={() => setRegularizing({ day: today })} className="font-medium text-brand-700 hover:underline">Forgot to check in?</button>
                    )}
                  </p>
                )}
              </Card>
            )}
            <div className="lg:relative lg:min-h-[11rem] lg:flex-1">
              <div className="lg:absolute lg:inset-0"><NoticeBoard announcements={announcements} fill /></div>
            </div>
          </div>
        </div>
      )}

      <Modal open={requestsOpen} onClose={() => setRequestsOpen(false)} title="Requests and decisions" description={isAdmin ? "Newest first." : "Your requests, and requests that name you. Newest first."} size="lg">
        {requests && (
          <div className="space-y-4">
            {waiting.length > 0 && (
              <Card tone="attention" title={`Waiting for you (${waiting.length})`} subtitle="Requests that name you as an approver.">
                <ul className="divide-y divide-slate-200/70">
                  {waiting.map((l) => <LeaveRow key={l.id} leave={l} holidays={holidays} />)}
                </ul>
              </Card>
            )}
            <Card title="All requests">
              <LeaveFeed leaves={requests} holidays={holidays} actionsElsewhere={new Set(waiting.map((l) => l.id))} />
            </Card>
          </div>
        )}
      </Modal>
      <ApplyLeaveModal open={applying} onClose={() => setApplying(false)} holidays={holidays} optionalHolidays={(announcements ?? []).filter((a) => a.kind === "optional")} leaves={leaves ?? []} today={today} />
      <RegularizeModal open={!!regularizing} day={regularizing?.day ?? null} onClose={() => setRegularizing(null)} requests={announcements ? requests : null} holidays={holidays} today={today} />
      <Modal
        open={!!asked}
        onClose={() => setAsked(null)}
        title="Are you still working?"
        description={mySession ? "If you don't answer, you'll be checked out 9 hours after your first check-in of the day." : "You're already checked out. If you're still working, check in again."}
        footer={
          mySession ? (
            <>
              <Button variant="secondary" loading={punching} onClick={() => void doPunch("out").then(() => setAsked(null))}>No, check me out</Button>
              <Button loading={punching} onClick={() => void sayStillWorking()}>Yes, still working</Button>
            </>
          ) : (
            <Button onClick={() => setAsked(null)}>Close</Button>
          )
        }
      >
        <p className="text-sm text-slate-600">{mySession ? "If you stay checked in, we'll ask again every 9 hours." : "Use the Check-In button on this page."}</p>
      </Modal>
      {isAdmin && <AttendanceModal open={attendanceOpen} onClose={() => setAttendanceOpen(false)} />}
      {role === "admin" && <AnnouncementsAdmin open={managing} onClose={() => setManaging(false)} announcements={announcements ?? []} />}
    </>
  );
}
