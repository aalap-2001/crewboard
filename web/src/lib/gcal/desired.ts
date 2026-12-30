import { festivalEmoji } from "../festivals";
import { addDaysISO } from "../dates";
import { isSunday, requestName } from "../leave";
import type { AnnouncementDoc, LeaveDoc, TaskDoc } from "../types";
import type { EventDoc } from "../huddle";
import type { GEventBody } from "./google";

export type GcalCategory = "meetings" | "leave" | "holidays" | "tasks";
export const CATEGORIES: { id: GcalCategory; label: string; hint: string }[] = [
  { id: "meetings", label: "Huddle meetings", hint: "Events you are invited to in the Huddle calendar, with the call link." },
  { id: "leave", label: "My approved leave and work from home", hint: "Added as all-day events once approved." },
  { id: "holidays", label: "Holidays and festivals", hint: "From the Home calendar." },
  { id: "tasks", label: "My task due dates", hint: "Open tasks assigned to you that have a due date." },
];

export interface Wanted {
  /** Stable name for this event, so syncing twice never doubles it. */
  key: string;
  body: GEventBody;
  /** Changes whenever the event's content changes, so only edited events are sent again. */
  hash: string;
}

export interface Sources {
  uid: string;
  today: string;
  enabled: Record<GcalCategory, boolean>;
  leaves: LeaveDoc[];
  announcements: AnnouncementDoc[];
  tasks: TaskDoc[];
  events: EventDoc[];
  appUrl: (path?: string) => string;
}

/** How far ahead (and a day back) OneDesk keeps things on the Google Calendar. */
export const WINDOW_DAYS = 120;

const allDay = (start: string, endInclusive: string) => ({ start: { date: start }, end: { date: addDaysISO(endInclusive, 1) } });

/** Splits a range at its Sundays (the weekly off): Fri to Tue becomes Fri to Sat, and Mon to Tue. */
export function weekdayRuns(from: string, to: string): [string, string][] {
  const runs: [string, string][] = [];
  for (let d = from, guard = 0; d <= to && guard < 400; d = addDaysISO(d, 1), guard++) {
    if (isSunday(d)) continue;
    const last = runs[runs.length - 1];
    if (last && addDaysISO(last[1], 1) === d) last[1] = d;
    else runs.push([d, d]);
  }
  return runs;
}

/** Everything that should be on this person's Google Calendar right now. */
export function wantedEvents(s: Sources): Wanted[] {
  const from = addDaysISO(s.today, -1);
  const to = addDaysISO(s.today, WINDOW_DAYS);
  const out: Wanted[] = [];
  const add = (key: string, body: GEventBody) => {
    // No "reminders" field: Google then applies the person's own default reminders, and never rejects the event over them.
    const full: GEventBody = { ...body, extendedProperties: { private: { onedeskUid: s.uid, onedeskKey: key } } };
    out.push({ key, body: full, hash: JSON.stringify([body.summary, body.description ?? "", body.location ?? "", body.start, body.end, body.colorId ?? ""]) });
  };

  if (s.enabled.leave) {
    for (const l of s.leaves) {
      if (l.applicantId !== s.uid || l.status !== "approved" || l.endDate < from || l.startDate > to) continue;
      weekdayRuns(l.startDate, l.endDate).forEach(([start, end], i) =>
        add(i ? `leave:${l.id}:${start}` : `leave:${l.id}`, {
          summary: requestName(l.type) + (l.halfDay ? " (half day)" : ""),
          description: "Added by OneDesk.",
          ...allDay(start, end),
          colorId: l.type === "wfh" ? "7" : "6",
        })
      );
    }
  }

  if (s.enabled.holidays) {
    for (const a of s.announcements) {
      if (a.kind === "birthday" || a.kind === "optional" || !a.date || a.date < from || a.date > to) continue;
      add(`day:${a.id}`, {
        summary: `${festivalEmoji(a.name)} ${a.name}`,
        description: a.note ? `${a.note}\n\nAdded by OneDesk.` : "Added by OneDesk.",
        ...allDay(a.date, a.date),
        colorId: a.kind === "holiday" ? "11" : "5",
      });
    }
  }

  if (s.enabled.tasks) {
    for (const t of s.tasks) {
      if (t.deleted || t.done || !t.dueDate || !t.assigneeIds.includes(s.uid) || t.dueDate < from || t.dueDate > to) continue;
      add(`task:${t.id}`, {
        summary: `Due: ${t.title}`,
        description: `Open it in OneDesk: ${s.appUrl(`/items/${t.id}`)}`,
        ...allDay(t.dueDate, t.dueDate),
        colorId: "9",
      });
    }
  }

  if (s.enabled.meetings) {
    for (const e of s.events) {
      if (!e.attendeeIds.includes(s.uid)) continue;
      const start = e.start.toDate();
      const end = e.end.toDate();
      const day = start.toLocaleDateString("en-CA");
      if (day < from || day > to) continue;
      const link = e.callRoom ? `https://meet.jit.si/${e.callRoom}` : "";
      const description = [e.description, link ? `Join the call: ${link}` : "", `Open in OneDesk: ${s.appUrl("/huddle/calendar")}`].filter(Boolean).join("\n\n");
      add(`event:${e.id}`, {
        summary: e.title,
        description,
        ...(link ? { location: link } : {}),
        ...(e.allDay
          ? allDay(day, end.toLocaleDateString("en-CA") < day ? day : end.toLocaleDateString("en-CA"))
          : { start: { dateTime: start.toISOString() }, end: { dateTime: (end > start ? end : new Date(start.getTime() + 30 * 60_000)).toISOString() } }),
        colorId: "10",
      });
    }
  }
  return out;
}
