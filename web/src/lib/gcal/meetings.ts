import { useEffect, useMemo, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchEvents, type EventDoc } from "../huddle";
import { useUsers } from "../users";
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
  /** Plain text, shortened. */
  description: string;
  /** A room or address; empty when it is only the video link. */
  location: string;
  /** Google meetings only: who set it up, and who is invited. */
  organizer: string;
  guests: { name: string; reply: string }[];
  /** Set for Huddle events. */
  event: EventDoc | null;
}

const dayOf = (d: Date) => d.toLocaleDateString("en-CA");
export const meetingTime = (m: Meeting) => {
  const t = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return m.allDay ? "All day" : `${t(m.start)} – ${t(m.end)}`;
};

const https = (s: string | undefined) => (s && /^https:\/\/\S+$/i.test(s.trim()) ? s.trim() : null);

/** Google keeps descriptions as small pieces of HTML; this keeps the words and line breaks only. */
function plain(html: string | undefined): string {
  if (!html) return "";
  const lines = html.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  const page = new DOMParser().parseFromString(lines, "text/html");
  page.querySelectorAll("script, style").forEach((e) => e.remove());
  const text = page.body.textContent ?? "";
  return text.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 600);
}

interface Person {
  self?: boolean;
  displayName?: string;
  email?: string;
}

/** Keeps real meetings only: not all-day notes, not ones this person declined, and not the copies OneDesk itself added. */
export function googleMeetings(items: GEvent[], nameOf: (email: string) => string | undefined = () => undefined): Meeting[] {
  const who = (p: Person | undefined) => (!p ? "" : p.self ? "You" : (p.email && nameOf(p.email.toLowerCase())) || p.displayName || p.email || "");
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
      description: plain(e.description),
      location: https(e.location) ? "" : (e.location?.trim() ?? ""),
      organizer: who(e.organizer),
      guests: (e.attendees ?? []).filter((a) => !a.resource).map((a) => ({ name: who(a), reply: a.responseStatus ?? "" })),
      event: null,
    });
  }
  return out;
}

export function huddleMeetings(events: EventDoc[]): Meeting[] {
  return events.map((e) => {
    const start = e.start.toDate();
    return { id: `h:${e.id}`, title: e.title, day: dayOf(start), start, end: e.end.toDate(), allDay: e.allDay, source: "huddle", joinUrl: null, openUrl: null, description: e.description, location: "", organizer: "", guests: [], event: e };
  });
}

/**
 * This person's meetings between two days (both included), earliest first. Google meetings are read straight into this
 * browser and never saved in OneDesk, so nobody else sees them. They refresh every few minutes while the tab is open.
 */
export function useMeetings(from: string, to: string): { meetings: Meeting[]; loading: boolean; error: string | null } {
  const { user } = useSignedIn();
  const { connected, ready, showMeetings, listMeetings } = useGcal();
  const [events, setEvents] = useState<EventDoc[] | null>(null);
  const { users } = useUsers();
  const [google, setGoogle] = useState<GEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchEvents(user.uid, setEvents, () => setEvents([])), [user.uid]);

  useEffect(() => {
    if (!connected || !showMeetings) {
      setGoogle([]);
      setError(null);
      return;
    }
    // The hour is up: what was already loaded stays on screen until the person connects again.
    if (!ready) return;
    let live = true;
    const load = () =>
      listMeetings(from, to)
        .then((items) => {
          if (!live) return;
          setGoogle(items);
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
  }, [connected, ready, showMeetings, listMeetings, from, to]);

  const names = useMemo(() => new Map((users ?? []).map((u) => [u.email.toLowerCase(), u.displayName])), [users]);
  const meetings = useMemo(
    () =>
      [...huddleMeetings(events ?? []), ...googleMeetings(google, (email) => names.get(email))]
        .filter((m) => m.day >= from && m.day <= to)
        .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime()),
    [events, google, names, from, to]
  );
  return { meetings, loading: events === null, error };
}
