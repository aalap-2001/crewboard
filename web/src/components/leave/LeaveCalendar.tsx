import { useMemo, useState } from "react";
import clsx from "clsx";
import { Link } from "react-router-dom";
import { CalendarClock, ChevronLeft, ChevronRight, Home, Video } from "lucide-react";
import { BIRTHDAY_LEFT, BIRTHDAY_RIGHT, festivalEmoji } from "@/lib/festivals";
import { todayISO } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { meetingTime, useMeetings, type Meeting } from "@/lib/gcal/meetings";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { Avatar } from "../Avatar";
import { Button } from "../ui";

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A month at a glance: who is on leave, holidays, birthdays and your own meetings. Approved leave is solid; waiting requests are dashed. */
export function LeaveCalendar({ leaves, announcements }: { leaves: LeaveDoc[]; announcements: AnnouncementDoc[] }) {
  const { byId } = useUsers();
  const today = todayISO();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [y, m] = ym.split("-").map(Number);

  const shift = (by: number) => {
    const d = new Date(y, m - 1 + by, 1);
    setYm(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };

  const { cells, perDay } = useMemo(() => {
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // weeks start on Monday
    const count = new Date(y, m, 0).getDate();
    const days = Array.from({ length: count }, (_, i) => `${ym}-${pad(i + 1)}`);
    const cells: (string | null)[] = [...Array(offset).fill(null), ...days];
    while (cells.length % 7) cells.push(null);

    type Person = { uid: string; name: string; full: string; avatarUrl: string | null; pending: boolean };
    const perDay = new Map<string, { holidays: string[]; optional: string[]; birthdays: string[]; away: Person[]; wfh: Person[] }>();
    const personOf = (l: LeaveDoc): Person => {
      const u = byId.get(l.applicantId);
      const full = u?.displayName ?? "Someone";
      return { uid: l.applicantId, name: firstName(full), full, avatarUrl: u?.avatarUrl ?? null, pending: l.status === "pending" };
    };
    for (const iso of days) {
      const day = Number(iso.slice(8));
      perDay.set(iso, {
        holidays: announcements.filter((a) => a.kind === "holiday" && a.date === iso).map((a) => a.name),
        optional: announcements.filter((a) => a.kind === "optional" && a.date === iso).map((a) => a.name),
        birthdays: announcements.filter((a) => a.kind === "birthday" && a.month === m && a.day === day).map((a) => a.name),
        away: leaves
          .filter((l) => l.type !== "wfh" && (l.status === "approved" || l.status === "pending") && l.startDate <= iso && iso <= l.endDate)
          .map(personOf),
        wfh: leaves
          .filter((l) => l.type === "wfh" && (l.status === "approved" || l.status === "pending") && l.startDate <= iso && iso <= l.endDate)
          .map(personOf),
      });
    }
    return { cells, perDay };
  }, [ym, y, m, leaves, announcements, byId]);

  // The month on screen, plus today for the list underneath.
  const monthEnd = `${ym}-${pad(new Date(y, m, 0).getDate())}`;
  const { meetings, error } = useMeetings(today < `${ym}-01` ? today : `${ym}-01`, today > monthEnd ? today : monthEnd);
  const meetingsOn = useMemo(() => {
    const by = new Map<string, Meeting[]>();
    for (const x of meetings) by.set(x.day, [...(by.get(x.day) ?? []), x]);
    return by;
  }, [meetings]);
  const todays = meetingsOn.get(today) ?? [];

  const title = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-4 py-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setYm(today.slice(0, 7))} disabled={ym === today.slice(0, 7)}>Today</Button>
          <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => shift(1)} aria-label="Next month" className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="overflow-x-auto px-3 pb-3">
        <div className="grid min-w-[30rem] grid-cols-7 gap-px overflow-hidden rounded-lg bg-slate-200/80 ring-1 ring-slate-200/80">
          {WEEKDAYS.map((d) => (
            <div key={d} className="bg-slate-50/90 px-1 py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-500">{d}</div>
          ))}
          {cells.map((iso, i) => {
            if (!iso) return <div key={`e${i}`} className="min-h-[3.4rem] bg-slate-50/60" />;
            const info = perDay.get(iso)!;
            const sunday = i % 7 === 6;
            const isToday = iso === today;
            const shown = info.away.slice(0, 3);
            const homeShown = info.wfh.slice(0, 2);
            const met = meetingsOn.get(iso) ?? [];
            return (
              <div key={iso} className={clsx("min-h-[3.4rem] p-1 text-[10px] leading-tight", sunday ? "bg-slate-100/80" : "bg-white/80", info.holidays.length > 0 && "bg-amber-50/80")}>
                <span className={clsx("mb-0.5 grid h-4 w-4 place-items-center rounded-full text-[11px] font-semibold", isToday ? "bg-brand-600 text-white" : "text-slate-600")}>
                  {Number(iso.slice(8))}
                </span>
                <div className="space-y-0.5">
                  {info.holidays.map((h) => (
                    <p key={h} className="flex items-center gap-1 font-semibold text-amber-800" title={h}>
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{festivalEmoji(h)}</span>
                      <span className="truncate">{h}</span>
                    </p>
                  ))}
                  {info.optional.map((h) => (
                    <p key={h} className="flex items-center gap-1 font-semibold text-sky-700" title={`${h} (optional holiday)`}>
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{festivalEmoji(h)}</span>
                      <span className="truncate">{h} (optional)</span>
                    </p>
                  ))}
                  {info.birthdays.map((b) => (
                    <p key={b} className="flex items-center gap-1 truncate font-medium text-pink-700" title={`${b}'s birthday`}>
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{BIRTHDAY_LEFT}</span>
                      <span className="truncate">{firstName(b)}</span>
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{BIRTHDAY_RIGHT}</span>
                    </p>
                  ))}
                  {met.slice(0, 2).map((x) => (
                    <p key={x.id} className="flex items-center gap-1 rounded bg-brand-50 px-1 font-medium text-brand-800" title={`${meetingTime(x)} ${x.title}`}>
                      <CalendarClock className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate">{x.title}</span>
                    </p>
                  ))}
                  {met.length > 2 && (
                    <p className="text-slate-500" title={met.slice(2).map((x) => `${meetingTime(x)} ${x.title}`).join("\n")}>+{met.length - 2} {met.length === 3 ? "meeting" : "meetings"}</p>
                  )}
                  {homeShown.map((a, k) => (
                    <p
                      key={`w${k}`}
                      className={clsx("flex items-center gap-1 truncate font-medium text-teal-700", a.pending && "opacity-70")}
                      title={a.pending ? `${a.full} works from home (waiting for approval)` : `${a.full} works from home`}
                    >
                      <Home className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate">{a.name}</span>
                    </p>
                  ))}
                  {info.wfh.length > homeShown.length && (
                    <p className="text-slate-500" title={info.wfh.map((a) => a.full).join(", ")}>+{info.wfh.length - homeShown.length} at home</p>
                  )}
                  {info.away.length > 0 && (
                    // Round photos show who is on leave. A solid ring is approved leave; a dashed ring is still waiting for approval.
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {shown.map((a, k) => (
                        <span
                          key={k}
                          title={a.pending ? `${a.full} (waiting for approval)` : `${a.full} is on leave`}
                          className={clsx(
                            "inline-grid rounded-full p-px",
                            a.pending ? "border border-dashed border-brand-400 opacity-70" : "ring-2 ring-brand-500"
                          )}
                        >
                          <Avatar name={a.full} url={a.avatarUrl} seed={a.uid} size="xs" />
                        </span>
                      ))}
                      {info.away.length > shown.length && (
                        <span className="text-slate-500" title={info.away.map((a) => a.full).join(", ")}>+{info.away.length - shown.length}</span>
                      )}
                      {info.away.length === 1 && <span className="min-w-0 truncate font-medium text-slate-700">{info.away[0].name}</span>}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {error && <p className="px-4 pb-2 text-xs text-red-600" role="alert">{error}</p>}
      {todays.length > 0 && (
        <section className="border-t border-slate-200/70 px-4 py-3" aria-label="Your meetings today">
          <h3 className="text-sm font-semibold text-slate-900">Your meetings today</h3>
          <ul className="mt-1.5 max-h-44 divide-y divide-slate-200/70 overflow-y-auto">
            {todays.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="w-36 shrink-0 text-xs font-medium tabular-nums text-slate-500">{meetingTime(x)}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={x.title}>{x.title}</span>
                {x.joinUrl ? (
                  <a href={x.joinUrl} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><Video className="h-3.5 w-3.5" aria-hidden />Join</a>
                ) : x.source === "huddle" ? (
                  <Link to="/huddle/calendar" className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">Open</Link>
                ) : x.openUrl ? (
                  <a href={x.openUrl} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">Open</a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
