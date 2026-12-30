import { useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowLeft, CalendarPlus, ChevronLeft, ChevronRight, Clock, Pencil, Trash2, Video } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { addDaysISO, formatDate, todayISO } from "@/lib/dates";
import { meetingTime, useMeetings, type Meeting } from "@/lib/gcal/meetings";
import { deleteEvent, type EventDoc } from "@/lib/huddle";
import { useUsers } from "@/lib/users";
import { AvatarStack } from "@/components/Avatar";
import { Button, Spinner } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { GoogleCalendarButton } from "@/components/gcal/GoogleCalendarModal";
import { HoverCard } from "@/components/HoverCard";
import { MeetingDetails, MeetingList } from "@/components/MeetingDetails";
import { EventModal } from "./EventModal";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const iso = (d: Date) => d.toLocaleDateString("en-CA");

/** A month grid with the day's agenda beside it. Events can carry a call people join from here. */
export function CalendarPane({ onBack, onJoinCall }: { onBack: () => void; onJoinCall: (room: string, title: string) => void }) {
  const { user } = useSignedIn();
  const { byId } = useUsers();
  const toast = useToast();
  const today = todayISO();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(today);
  const [editing, setEditing] = useState<EventDoc | null>(null);
  const [open, setOpen] = useState(false);

  // Monday-first grid of whole weeks that covers the month.
  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
    const count = Math.ceil((offset + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7) * 7;
    return Array.from({ length: count }, (_v, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);

  // Everything on screen, and always the next 60 days for "Coming up".
  const first = iso(cells[0]);
  const last = iso(cells[cells.length - 1]);
  const ahead = addDaysISO(today, 60);
  const { meetings, loading, error } = useMeetings(first < today ? first : today, last > ahead ? last : ahead);
  const byDay = useMemo(() => {
    const m = new Map<string, Meeting[]>();
    for (const e of meetings) m.set(e.day, [...(m.get(e.day) ?? []), e]);
    return m;
  }, [meetings]);

  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const agenda = byDay.get(selected) ?? [];
  const upcoming = useMemo(
    () => meetings.filter((e) => e.end.getTime() >= Date.now()).sort((a, b) => a.start.getTime() - b.start.getTime()).slice(0, 5),
    [meetings]
  );

  const edit = (e: EventDoc) => { setEditing(e); setOpen(true); };
  const remove = (e: EventDoc) => { if (window.confirm(`Delete "${e.title}" for everyone invited?`)) void deleteEvent(e.id).catch((err) => toast(errorMessage(err), "error")); };
  const mine = (m: Meeting) => (m.event?.createdBy === user.uid ? { onEdit: () => edit(m.event!), onRemove: () => remove(m.event!) } : {});

  function EventCard({ m }: { m: Meeting }) {
    const e = m.event;
    if (!e) {
      return (
        <li className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
          <p className="truncate text-sm font-semibold text-slate-900" title={m.title}>{m.title}</p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-600"><Clock className="h-3 w-3" aria-hidden />{meetingTime(m)}</p>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            {m.openUrl ? <a href={m.openUrl} target="_blank" rel="noreferrer" className="font-medium text-slate-500 hover:underline">Google Calendar</a> : <span className="text-slate-500">Google Calendar</span>}
            {m.joinUrl && <a href={m.joinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"><Video className="h-3.5 w-3.5" aria-hidden />Join</a>}
          </div>
        </li>
      );
    }
    return (
      <li className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{e.title}</p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-600"><Clock className="h-3 w-3" aria-hidden />{meetingTime(m)}</p>
          </div>
          {e.createdBy === user.uid && (
            <div className="flex shrink-0 gap-0.5">
              <button type="button" aria-label={`Edit ${e.title}`} onClick={() => edit(e)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Pencil className="h-3.5 w-3.5" aria-hidden /></button>
              <button
                type="button"
                aria-label={`Delete ${e.title}`}
                onClick={() => remove(e)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
              ><Trash2 className="h-3.5 w-3.5" aria-hidden /></button>
            </div>
          )}
        </div>
        {e.description && <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-600">{e.description}</p>}
        <div className="mt-2 flex items-center justify-between gap-2">
          <AvatarStack people={e.attendeeIds.map((id) => byId.get(id)).filter((u): u is NonNullable<typeof u> => !!u)} max={4} size="sm" />
          {e.callRoom && (
            <Button size="sm" variant="success" icon={Video} onClick={() => onJoinCall(e.callRoom!, e.title)}>Join call</Button>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200/70 px-4 py-2.5">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="-ml-1 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden">
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
        <h1 className="mr-auto text-base font-semibold text-slate-900">Calendar</h1>
        <GoogleCalendarButton />
        <Button size="sm" icon={CalendarPlus} onClick={() => { setEditing(null); setOpen(true); }}>New event</Button>
      </header>

      {loading ? (
        <div className="grid flex-1 place-items-center"><Spinner /></div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          {error && <p className="text-sm text-red-600 lg:col-span-2" role="alert">{error}</p>}
          <section aria-label="Month">
            <div className="mb-2 flex items-center gap-1">
              <h2 className="mr-auto text-lg font-semibold text-slate-900">{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
              <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
              <Button size="sm" variant="secondary" onClick={() => { setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); setSelected(today); }}>Today</Button>
              <button type="button" onClick={() => shift(1)} aria-label="Next month" className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><ChevronRight className="h-4 w-4" aria-hidden /></button>
            </div>
            <div role="grid" aria-label="Calendar" className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500">
                {WEEKDAYS.map((d) => <div key={d} role="columnheader" className="py-2">{d}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {cells.map((d) => {
                  const k = iso(d);
                  const inMonth = d.getMonth() === month.getMonth();
                  const list = byDay.get(k) ?? [];
                  return (
                    <button
                      key={k}
                      type="button"
                      role="gridcell"
                      aria-selected={k === selected}
                      aria-label={`${formatDate(k)}${list.length ? `, ${list.length} ${list.length === 1 ? "event" : "events"}` : ""}`}
                      onClick={() => setSelected(k)}
                      className={clsx(
                        "relative flex min-h-[4.5rem] flex-col items-stretch gap-0.5 border-b border-r border-slate-100 p-1.5 text-left transition hover:bg-brand-50/50",
                        !inMonth && "bg-slate-50/60 text-slate-400",
                        k === selected && "bg-brand-50 ring-2 ring-inset ring-brand-500"
                      )}
                    >
                      <span className={clsx("grid h-6 w-6 place-items-center rounded-full text-xs font-semibold", k === today ? "bg-brand-600 text-white" : inMonth ? "text-slate-800" : "text-slate-400")}>{d.getDate()}</span>
                      {list.slice(0, 2).map((e) => (
                        <HoverCard key={e.id} label={e.title} card={<MeetingDetails meeting={e} {...mine(e)} />} className="flex items-center gap-1 truncate rounded bg-brand-100 px-1 py-px text-[11px] font-medium text-brand-800 hover:bg-brand-200">
                          {(e.event?.callRoom || e.joinUrl) && <Video className="h-2.5 w-2.5 shrink-0" aria-hidden />}<span className="truncate">{e.title}</span>
                        </HoverCard>
                      ))}
                      {list.length > 2 && <HoverCard label="More events" card={<MeetingList meetings={list.slice(2)} />} className="px-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800">+{list.length - 2} more</HoverCard>}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <aside aria-label="Agenda" className="space-y-4">
            <section>
              <h2 className="mb-2 text-sm font-semibold text-slate-800">{selected === today ? "Today" : selected === addDaysISO(today, 1) ? "Tomorrow" : formatDate(selected)}</h2>
              {agenda.length ? (
                <ul className="space-y-2">{agenda.map((e) => <EventCard key={e.id} m={e} />)}</ul>
              ) : (
                <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">Nothing on this day.</p>
              )}
            </section>
            {upcoming.length > 0 && (
              <section>
                <h2 className="mb-2 text-sm font-semibold text-slate-800">Coming up</h2>
                <ul className="space-y-1.5">
                  {upcoming.map((e) => (
                    <li key={e.id}>
                      <button type="button" onClick={() => { const d = e.start; setSelected(iso(d)); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100">
                        <span className="w-16 shrink-0 text-xs font-semibold text-slate-500">{e.start.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                        <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{e.title}</span>
                        {(e.event?.callRoom || e.joinUrl) && <Video className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}
      <EventModal open={open} onClose={() => setOpen(false)} day={selected} event={editing} />
    </div>
  );
}
