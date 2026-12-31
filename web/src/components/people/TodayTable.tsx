import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Search } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { holidaySet, watchAnnouncements } from "@/lib/announcements";
import { addDaysISO, formatDate } from "@/lib/dates";
import { formatRange, isRegularize, isSunday, watchRequests, workedHours } from "@/lib/leave";
import { PLACE_LABELS, dayRecord, formatWorked, sessionsOf, watchPunches, type PunchDoc } from "@/lib/punches";
import { LEAVE_TYPE_LABELS, type AnnouncementDoc, type LeaveDoc, type UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { DayNav } from "@/components/DayNav";
import { Spinner, StateMessage } from "@/components/ui";

type Status = "office" | "home" | "leave" | "out" | "none" | "off";

const STATUS_LABEL: Record<Status, string> = {
  office: "In the office",
  home: "Working from home",
  leave: "On leave",
  out: "Checked out",
  none: "Not checked in yet",
  off: "Day off",
};
/** Wording for a day that has already passed. */
const PAST_LABEL: Partial<Record<Status, string>> = { none: "Did not check in" };

// Each status has its own calm colour so the table can be scanned quickly.
const STATUS_STYLE: Record<Status, string> = {
  office: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  home: "bg-sky-50 text-sky-800 ring-sky-200",
  leave: "bg-amber-50 text-amber-800 ring-amber-200",
  out: "bg-slate-100 text-slate-700 ring-slate-200",
  none: "bg-rose-50 text-rose-800 ring-rose-200",
  off: "bg-slate-50 text-slate-500 ring-slate-200",
};

const DOT_STYLE: Record<Status, string> = {
  office: "bg-emerald-500",
  home: "bg-sky-500",
  leave: "bg-amber-500",
  out: "bg-slate-400",
  none: "bg-rose-500",
  off: "bg-slate-300",
};

const FILTERS: Status[] = ["office", "home", "leave", "none", "out"];

const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

interface Row {
  user: UserDoc;
  status: Status;
  detail: string;
}

/** Admin-only: who is in, working from home, on leave or has not signed in yet, for today or any earlier day. */
export function TodayTable({ users }: { users: UserDoc[] }) {
  const [punches, setPunches] = useState<PunchDoc[] | null>(null);
  const [leaves, setLeaves] = useState<LeaveDoc[] | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<string | null>(null);

  // Look the date up again every minute, so the table moves to the new day at midnight.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const workday = useMemo(() => new Date(now).toLocaleDateString("en-CA"), [now]);
  // The day being looked at: today unless an earlier one was picked.
  const day = picked && picked < workday ? picked : workday;
  const isToday = day === workday;
  const changeDay = (iso: string) => {
    setPunches(null);
    setPicked(iso >= workday ? null : iso);
  };

  // For today, yesterday too: someone still signed in from before midnight is still signed in. An earlier day uses only its own events.
  useEffect(() => watchPunches(isToday ? [day, addDaysISO(day, -1)] : day, null, setPunches, (e) => setError(errorMessage(e))), [day, isToday]);
  useEffect(() => watchRequests(true, "", setLeaves, (e) => setError(errorMessage(e))), []);
  useEffect(() => watchAnnouncements(setAnnouncements, () => setAnnouncements([])), []);

  const rows = useMemo<Row[] | null>(() => {
    if (!punches || !leaves) return null;
    const holidays = holidaySet(announcements);
    const dayOff = isSunday(day) ? "Weekly off" : holidays.has(day) ? "Holiday" : null;
    const byPerson = new Map<string, PunchDoc[]>();
    punches.forEach((p) => byPerson.set(p.userId, [...(byPerson.get(p.userId) ?? []), p]));
    // Sunday is the weekly off, so nobody counts as on leave or at home then.
    const approved = (isSunday(day) ? [] : leaves).filter((l) => !isRegularize(l) && l.status === "approved" && l.startDate <= day && day <= l.endDate);

    // Approved corrections for this day: the hours someone asked for after forgetting to check in or out.
    const fixes = new Map(leaves.filter((l) => isRegularize(l) && l.status === "approved" && l.startDate === day).map((l) => [l.applicantId, l]));

    return users
      .filter((u) => u.active)
      .map<Row>((user) => {
        const mine = approved.filter((l) => l.applicantId === user.uid);
        const leave = mine.find((l) => l.type !== "wfh");
        const wfh = mine.find((l) => l.type === "wfh");
        const list = byPerson.get(user.uid) ?? [];
        // The day's own sessions, plus (for today) one that is still open from before midnight.
        const sessions = sessionsOf(list).filter((s) => s.day === day || (isToday && s.end === null && !s.missed));
        const rec = dayRecord(sessions, now);
        const open = rec.open;
        const worked = sessions.length ? ` · ${formatWorked(rec.spanMs)} worked` : "";

        const fix = fixes.get(user.uid);
        // While today is still going, the live check-in below says more.
        if (fix && (!isToday || !open)) {
          return { user, status: fix.place === "home" ? "home" : "office", detail: `${workedHours(fix)} · Regularized` };
        }
        if (!isToday && sessions.length) {
          // An earlier day: the first sign-in, the last sign-out and the hours between them.
          const wfh = (p: string | null) => (p === "home" ? " [WFH]" : "");
          const first = `${time(rec.firstIn!)}${wfh(rec.firstInPlace)}`;
          const last = rec.lastOut ? `${time(rec.lastOut)}${wfh(rec.lastOutPlace)}` : "no check-out";
          const hours = rec.lastOut ? ` \u00b7 ${formatWorked(rec.spanMs)} worked` : "";
          const count = sessions.length > 1 ? ` \u00b7 ${sessions.length} check-ins` : "";
          return { user, status: sessions.every((s) => s.place === "home") ? "home" : "office", detail: `${first} \u2013 ${last}${rec.auto ? " (automatic)" : ""}${hours}${count}` };
        }
        if (leave) {
          const half = leave.halfDay ? "Half day · " : "";
          return { user, status: "leave", detail: `${half}${LEAVE_TYPE_LABELS[leave.type]} · ${formatRange(leave.startDate, leave.endDate)}` };
        }
        if (open) {
          const s = sessions[sessions.length - 1];
          return {
            user,
            status: s.place === "home" ? "home" : "office",
            detail: s.day < day ? `Still checked in from ${formatDate(s.day)}, ${time(s.start)} · ${PLACE_LABELS[s.place]}` : `Checked in ${time(s.start)} · ${PLACE_LABELS[s.place]}${worked}`,
          };
        }
        if (sessions.length) {
          const last = sessions[sessions.length - 1];
          return { user, status: "out", detail: `Checked out ${last.end ? time(last.end) : ""}${last.auto ? " automatically" : ""} · ${PLACE_LABELS[last.place]}${worked}` };
        }
        if (wfh) return { user, status: "home", detail: isToday ? "Work from home approved · not checked in yet" : "Work from home approved · did not check in" };
        if (dayOff) return { user, status: "off", detail: dayOff };
        return { user, status: "none", detail: isToday ? "No check-in today" : "No check-in" };
      })
      .sort((a, b) => a.user.displayName.localeCompare(b.user.displayName));
  }, [punches, leaves, announcements, users, day, isToday, now]);

  const counts = useMemo(() => {
    const c: Record<Status, number> = { office: 0, home: 0, leave: 0, out: 0, none: 0, off: 0 };
    (rows ?? []).forEach((r) => c[r.status]++);
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) => (filter === "all" || r.status === filter) && (!q || r.user.displayName.toLowerCase().includes(q) || r.user.email.includes(q))
    );
  }, [rows, filter, search]);

  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="Couldn't load attendance" body={error} />;
  if (!rows) return <div className="grid place-items-center py-16"><Spinner /></div>;

  return (
    <section aria-label={isToday ? "Team status today" : `Team status on ${formatDate(day)}`}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DayNav value={day} max={workday} onChange={changeDay} label="Attendance day" />
        <span className="text-sm text-slate-600">{formatDate(day)}</span>
        {!isToday && (
          <button type="button" onClick={() => changeDay(workday)} className="text-sm font-medium text-brand-700 hover:underline">
            Back to today
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={clsx(
            "rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition",
            filter === "all" ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
          )}
        >
          Everyone <span className="ml-1 tabular-nums opacity-70">{rows.length}</span>
        </button>
        {FILTERS.filter((s) => isToday || s !== "out").map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(filter === s ? "all" : s)}
            aria-pressed={filter === s}
            className={clsx(
              "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition",
              filter === s ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
            )}
          >
            <span className={clsx("h-2 w-2 rounded-full", DOT_STYLE[s])} aria-hidden />
            {(!isToday && PAST_LABEL[s]) || STATUS_LABEL[s]}
            <span className="tabular-nums opacity-70">{counts[s]}</span>
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-64">
          <label htmlFor="today-search" className="sr-only">Search people</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="today-search"
            type="search"
            placeholder="Search by name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block h-9 w-full rounded-lg border-0 bg-white pl-9 pr-3 text-sm shadow-sm ring-1 ring-inset ring-slate-300 transition hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl surface">
        {shown.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-slate-500">No one matches this view.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-4 py-3">Person</th>
                  <th scope="col" className="px-4 py-3">{isToday ? "Status today" : "Status"}</th>
                  <th scope="col" className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {shown.map((r) => (
                  <tr key={r.user.uid}>
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={r.user.displayName} url={r.user.avatarUrl} seed={r.user.uid} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{r.user.displayName}</p>
                          <p className="truncate text-xs text-slate-500">{r.user.designation || r.user.department || r.user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={clsx("inline-flex items-center gap-2 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1", STATUS_STYLE[r.status])}>
                        <span className={clsx("h-1.5 w-1.5 rounded-full", DOT_STYLE[r.status])} aria-hidden />
                        {(!isToday && PAST_LABEL[r.status]) || STATUS_LABEL[r.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Only admins see this. Each day runs from midnight to midnight. Leave counts once it is approved, Monday to Saturday.
      </p>
    </section>
  );
}
