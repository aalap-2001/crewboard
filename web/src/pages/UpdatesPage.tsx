import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarPlus, CalendarCog } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { holidaySet, upcoming, watchAnnouncements } from "@/lib/announcements";
import { errorMessage } from "@/lib/api";
import { formatDate, todayISO } from "@/lib/dates";
import { leaveBalance, watchLeaves } from "@/lib/leave";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { AnnouncementsAdmin } from "@/components/leave/AnnouncementsAdmin";
import { ApplyLeaveModal } from "@/components/leave/ApplyLeaveModal";
import { LeaveCalendar } from "@/components/leave/LeaveCalendar";
import { LeaveFeed, LeaveRow } from "@/components/leave/LeaveFeed";
import { UpcomingPanel } from "@/components/leave/UpcomingPanel";
import { PageHeader } from "@/components/PageHeader";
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
  const { byId } = useUsers();
  const [leaves, setLeaves] = useState<LeaveDoc[] | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [managing, setManaging] = useState(false);

  useEffect(() => watchLeaves(setLeaves, (e) => setError(errorMessage(e))), []);
  useEffect(() => watchAnnouncements(setAnnouncements, (e) => setError(errorMessage(e))), []);

  const holidays = useMemo(() => holidaySet(announcements ?? []), [announcements]);
  const today = todayISO();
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
            <Card title="Team calendar" subtitle="Solid names are approved leave. Dashed names are waiting for approval.">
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
            <Card title="Away today">
              {awayToday.length ? (
                <ul className="px-4 py-3 text-sm text-slate-800">
                  {awayToday.map((l) => (
                    <li key={l.id} className="py-0.5">
                      <span className="font-semibold">{byId.get(l.applicantId)?.displayName ?? "Former teammate"}</span>
                      <span className="text-slate-500"> · {l.endDate === today ? "today only" : `until ${formatDate(l.endDate)}`}</span>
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
