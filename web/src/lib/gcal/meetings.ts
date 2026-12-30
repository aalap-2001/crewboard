import { useEffect, useMemo, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchEvents, type EventDoc } from "../huddle";
import { useGcal } from "./GcalProvider";
import type { GEvent } from "./google";

/** One meeting on the signed-in person's day, from the Huddle calendar or from their own Google Calendar. */
export interface Meeting {
  id: string;
  title: string;
  /** The day it starts on, as 2026-12-31. */
  day: string;
  start: Date;
  end: Date;
  allDay: boolean;
  source: "huddle" | "google";
  /** Where to join: a video link for Google meetings. */
  joinUrl: string | null;
  /** The meeting's own page in Google Calendar. */
  openUrl: string | null;
  /** Set for Huddle events. */
  event: EventDoc | null;
}

const dayOf = (d: Date) => d.toLocaleDateString("en-CA");
export const meetingTime = (m: Meeting) => {
  const t = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return m.allDay ? "All day" : `${t(m.start)} – ${t(m.end)}`;
};

const https = (s: string | undefined) => (s && /^https:\/\/\S+$/i.test(s.trim()) ? s.trim() : null);

/** Keeps real meetings only: not all-day notes, not ones this person declined, and not the copies OneDesk itself added. */
export function googleMeetings(items: GEvent[]): Meeting[] {
  const out: Meeting[] = [];
  for (const e of items) {
    if (e.status === "cancelled" || !e.start?.dateTime || !e.end?.dateTime) continue;
    if (e.eventType && e.eventType !== "default" && e.eventType !== "fromGmail") continue;
    if (e.extendedProperties?.private?.onedeskKey) continue;
    if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    const start = new Date(e.start.dateTime);
    out.push({
      id: `g:${e.id}`,
      title: e.summary?.trim() || "(No title)",
      day: dayOf(start),
      start,
      end: new Date(e.end.dateTime),
      allDay: false,
      source: "google",
      joinUrl: https(e.hangoutLink) ?? https(e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri) ?? https(e.location),
      openUrl: https(e.htmlLink),
      event: null,
    });
  }
  return out;
}

export function huddleMeetings(events: EventDoc[]): Meeting[] {
  return events.map((e) => {
    const start = e.start.toDate();
    return { id: `h:${e.id}`, title: e.title, day: dayOf(start), start, end: e.end.toDate(), allDay: e.allDay, source: "huddle", joinUrl: null, openUrl: null, event: e };
  });
}

/**
 * This person's meetings between two days (both included), earliest first. Google meetings are read straight into this
 * browser and never saved in OneDesk, so nobody else sees them. They refresh every few minutes while the tab is open.
 */
export function useMeetings(from: string, to: string): { meetings: Meeting[]; loading: boolean; error: string | null } {
  const { user } = useSignedIn();
  const { ready, showMeetings, listMeetings } = useGcal();
  const [events, setEvents] = useState<EventDoc[] | null>(null);
  const [google, setGoogle] = useState<Meeting[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchEvents(user.uid, setEvents, () => setEvents([])), [user.uid]);

  useEffect(() => {
    if (!ready || !showMeetings) {
      setGoogle([]);
      setError(null);
      return;
    }
    let live = true;
    const load = () =>
      listMeetings(from, to)
        .then((items) => {
          if (!live) return;
          setGoogle(googleMeetings(items));
          setError(null);
        })
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : "Google meetings couldn't be loaded."));
    void load();
    const every = setInterval(() => document.visibilityState === "visible" && void load(), 3 * 60_000);
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      clearInterval(every);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [ready, showMeetings, listMeetings, from, to]);

  const meetings = useMemo(
    () =>
      [...huddleMeetings(events ?? []), ...google]
        .filter((m) => m.day >= from && m.day <= to)
        .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime()),
    [events, google, from, to]
  );
  return { meetings, loading: events === null, error };
}
