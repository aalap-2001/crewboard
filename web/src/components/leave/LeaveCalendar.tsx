import { useMemo, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Link } from "react-router-dom";
import { CalendarClock, ChevronLeft, ChevronRight, Home, Video } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { deleteEvent, type EventDoc } from "@/lib/huddle";
import { BIRTHDAY_LEFT, BIRTHDAY_RIGHT, festivalEmoji } from "@/lib/festivals";
import { formatDate, todayISO } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { isSunday } from "@/lib/leave";
import { meetingTime, useMeetings, type Meeting } from "@/lib/gcal/meetings";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { Avatar } from "../Avatar";
import { HoverCard } from "../HoverCard";
import { EventModal } from "../huddle/EventModal";
import { CardActions, MeetingDetails, MeetingList } from "../MeetingDetails";
import { useToast } from "../Toast";
import { Button } from "../ui";
import { EditEntryModal, useRemoveEntry } from "./EntryForm";

const pad = (n: number) => String(n).padStart(2, "0");
const weekday = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { weekday: "long" });
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The card for a holiday, birthday or someone's day away. */
function DayDetails({ title, lines, note, actions }: { title: string; lines: string[]; note?: string; actions?: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="break-words text-sm font-semibold text-slate-900">{title}</p>
      {lines.map((l) => <p key={l} className="text-xs text-slate-600">{l}</p>)}
      {note && <p className="border-t border-slate-100 pt-2 text-xs text-slate-700">{note}</p>}
      {actions && <div className="pt-1">{actions}</div>}
    </div>
  );
}

/** A month at a glance: who is on leave, holidays, birthdays and your own meetings. Approved leave is solid; waiting requests are dashed. */
export function LeaveCalendar({ leaves, announcements }: { leaves: LeaveDoc[]; announcements: AnnouncementDoc[] }) {
  const { byId } = useUsers();
  const { user, role } = useSignedIn();
  const toast = useToast();
  const [entry, setEntry] = useState<AnnouncementDoc | null>(null);
  const [event, setEvent] = useState<EventDoc | null>(null);
  const removeEntry = useRemoveEntry();
  // Admins change holidays and birthdays; whoever made a Huddle event changes that event.
  const entryActions = (a: AnnouncementDoc) => role === "admin" && <CardActions onEdit={() => setEntry(a)} onRemove={() => void removeEntry(a)} />;
  const eventActions = (x: Meeting) => {
    const e = x.event;
    if (!e || e.createdBy !== user.uid) return {};
    return {
      onEdit: () => setEvent(e),
      onRemove: () => { if (window.confirm(`Delete "${e.title}" for everyone invited?`)) void deleteEvent(e.id).catch((err) => toast(errorMessage(err), "error")); },
    };
  };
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

    type Person = { uid: string; name: string; full: string; avatarUrl: string | null; pending: boolean; days: string };
    const perDay = new Map<string, { holidays: AnnouncementDoc[]; optional: AnnouncementDoc[]; birthdays: AnnouncementDoc[]; away: Person[]; wfh: Person[] }>();
    const personOf = (l: LeaveDoc): Person => {
      const u = byId.get(l.applicantId);
      const full = u?.displayName ?? "Someone";
      return { uid: l.applicantId, name: firstName(full), full, avatarUrl: u?.avatarUrl ?? null, pending: l.status === "pending", days: l.startDate === l.endDate ? formatDate(l.startDate) + (l.halfDay ? " (half day)" : "") : `${formatDate(l.startDate)} to ${formatDate(l.endDate)}` };
    };
    for (const iso of days) {
      const day = Number(iso.slice(8));
      // Sunday is the weekly off, so leave and work from home are shown Monday to Saturday only.
      const present = isSunday(iso) ? [] : leaves;
      perDay.set(iso, {
        holidays: announcements.filter((a) => a.kind === "holiday" && a.date === iso),
        optional: announcements.filter((a) => a.kind === "optional" && a.date === iso),
        birthdays: announcements.filter((a) => a.kind === "birthday" && a.month === m && a.day === day),
        away: present
          .filter((l) => l.type !== "wfh" && (l.status === "approved" || l.status === "pending") && l.startDate <= iso && iso <= l.endDate)
          .map(personOf),
        wfh: present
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
                    <HoverCard key={h.id} focusable label={h.name} card={<DayDetails title={`${festivalEmoji(h.name)} ${h.name}`} lines={[`${weekday(iso)}, ${formatDate(iso)}`, "Company holiday"]} note={h.note} actions={entryActions(h)} />} className="flex items-center gap-1 font-semibold text-amber-800">
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{festivalEmoji(h.name)}</span>
                      <span className="truncate">{h.name}</span>
                    </HoverCard>
                  ))}
                  {info.optional.map((h) => (
                    <HoverCard key={h.id} focusable label={`${h.name} (optional holiday)`} card={<DayDetails title={`${festivalEmoji(h.name)} ${h.name}`} lines={[`${weekday(iso)}, ${formatDate(iso)}`, "Optional holiday. Each person can take one a year."]} note={h.note} actions={entryActions(h)} />} className="flex items-center gap-1 font-semibold text-sky-700">
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{festivalEmoji(h.name)}</span>
                      <span className="truncate">{h.name} (optional)</span>
                    </HoverCard>
                  ))}
                  {info.birthdays.map((b) => (
                    <HoverCard key={b.id} focusable label={`${b.name}'s birthday`} card={<DayDetails title={`${BIRTHDAY_LEFT} ${b.name}'s birthday`} lines={[`${weekday(iso)}, ${formatDate(iso)}`]} note={b.note} actions={entryActions(b)} />} className="flex items-center gap-1 truncate font-medium text-pink-700">
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{BIRTHDAY_LEFT}</span>
                      <span className="truncate">{firstName(b.name)}</span>
                      <span className="shrink-0 text-xs leading-none" aria-hidden>{BIRTHDAY_RIGHT}</span>
                    </HoverCard>
                  ))}
                  {met.slice(0, 2).map((x) => (
                    <HoverCard key={x.id} focusable label={`${meetingTime(x)} ${x.title}`} card={<MeetingDetails meeting={x} {...eventActions(x)} />} className="flex items-center gap-1 rounded bg-brand-50 px-1 font-medium text-brand-800 hover:bg-brand-100">
                      <CalendarClock className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate">{x.title}</span>
                    </HoverCard>
                  ))}
                  {met.length > 2 && (
                    <HoverCard focusable label={`${met.length - 2} more`} card={<MeetingList meetings={met.slice(2)} />} className="block text-slate-500 hover:text-slate-800">+{met.length - 2} {met.length === 3 ? "meeting" : "meetings"}</HoverCard>
                  )}
                  {homeShown.map((a, k) => (
                    <HoverCard
                      key={`w${k}`}
                      focusable
                      label={`${a.full} works from home`}
                      card={<DayDetails title={a.full} lines={["Works from home", a.days, ...(a.pending ? ["Waiting for approval"] : [])]} />}
                      className={clsx("flex items-center gap-1 truncate font-medium text-teal-700", a.pending && "opacity-70")}
                    >
                      <Home className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate">{a.name}</span>
                    </HoverCard>
                  ))}
                  {info.wfh.length > homeShown.length && (
                    <p className="text-slate-500" title={info.wfh.map((a) => a.full).join(", ")}>+{info.wfh.length - homeShown.length} at home</p>
                  )}
                  {info.away.length > 0 && (
                    // Round photos show who is on leave. A solid ring is approved leave; a dashed ring is still waiting for approval.
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {shown.map((a, k) => (
                        <HoverCard
                          key={k}
                          focusable
                          label={`${a.full} is on leave`}
                          card={<DayDetails title={a.full} lines={["On leave", a.days, ...(a.pending ? ["Waiting for approval"] : [])]} />}
                          className={clsx(
                            "inline-grid rounded-full p-px",
                            a.pending ? "border border-dashed border-brand-400 opacity-70" : "ring-2 ring-brand-500"
                          )}
                        >
                          <Avatar name={a.full} url={a.avatarUrl} seed={a.uid} size="xs" />
                        </HoverCard>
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
                <HoverCard focusable label={x.title} card={<MeetingDetails meeting={x} {...eventActions(x)} />} className="min-w-0 flex-1 truncate font-medium text-slate-800">{x.title}</HoverCard>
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
      <EditEntryModal entry={entry} all={announcements} onClose={() => setEntry(null)} />
      <EventModal open={!!event} onClose={() => setEvent(null)} day={today} event={event} />
    </div>
  );
}
