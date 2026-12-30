import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { appUrl, useSignedIn } from "@/auth/AuthProvider";
import { addDaysISO, todayISO } from "../dates";
import { db } from "../firebase";
import { watchAnnouncements } from "../announcements";
import { watchMemberTasks } from "../firestore";
import { watchEvents, type EventDoc } from "../huddle";
import { watchLeaves } from "../leave";
import type { AnnouncementDoc, LeaveDoc, TaskDoc } from "../types";
import { WINDOW_DAYS, wantedEvents, type GcalCategory } from "./desired";
import { GoogleAuthError, deleteGoogleEvent, insertEvent, listEvents, listOurEvents, patchEvent, requestToken, revokeToken, type GEvent, type GoogleToken } from "./google";

type Enabled = Record<GcalCategory, boolean>;
const DEFAULT_ENABLED: Enabled = { meetings: true, leave: true, holidays: true, tasks: true };

const storeKey = (uid: string) => `onedesk.gcal.${uid}`;
interface Saved {
  on: boolean;
  enabled: Enabled;
  lastSync: number | null;
  /** Show this person's Google meetings on their OneDesk calendars. */
  showMeetings: boolean;
}
const readSaved = (uid: string): Saved => {
  try {
    const s = JSON.parse(localStorage.getItem(storeKey(uid)) ?? "null") as Partial<Saved> | null;
    return { on: !!s?.on, enabled: { ...DEFAULT_ENABLED, ...(s?.enabled ?? {}) }, lastSync: s?.lastSync ?? null, showMeetings: s?.showMeetings ?? true };
  } catch {
    return { on: false, enabled: DEFAULT_ENABLED, lastSync: null, showMeetings: true };
  }
};
const tokenKey = (uid: string) => `onedesk.gcal.token.${uid}`;
const readToken = (uid: string): GoogleToken | null => {
  try {
    const t = JSON.parse(sessionStorage.getItem(tokenKey(uid)) ?? "null") as GoogleToken | null;
    return t && t.expires > Date.now() ? t : null;
  } catch {
    return null;
  }
};

interface GcalValue {
  /** The Google client id an admin set up (empty until then). */
  clientId: string;
  loaded: boolean;
  connected: boolean;
  /** Connected and Google's one-hour pass is still good. */
  ready: boolean;
  syncing: boolean;
  lastSync: number | null;
  error: string | null;
  enabled: Enabled;
  connect: () => Promise<void>;
  disconnect: (removeEvents: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  setCategory: (c: GcalCategory, on: boolean) => void;
  showMeetings: boolean;
  setShowMeetings: (on: boolean) => void;
  /** This person's own Google events between two days, both included. */
  listMeetings: (from: string, to: string) => Promise<GEvent[]>;
  saveClientId: (id: string) => Promise<void>;
}

const Ctx = createContext<GcalValue | null>(null);

export function useGcal() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGcal must be used inside <GcalProvider>");
  return v;
}

/**
 * Keeps one person's Google Calendar in step with OneDesk, only while they have it connected. Each person connects
 * their own calendar; nothing is shared. Google's pass lasts an hour, so syncing runs while OneDesk is open and the
 * pass is good, and one click on "Connect again" renews it.
 */
export function GcalProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useSignedIn();
  const uid = user.uid;
  const [clientId, setClientId] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<Saved>(() => readSaved(uid));
  const [token, setToken] = useState<GoogleToken | null>(() => readToken(uid));
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const [leaves, setLeaves] = useState<LeaveDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [events, setEvents] = useState<EventDoc[]>([]);

  useEffect(
    () =>
      onSnapshot(
        doc(db, "settings", "google"),
        (s) => {
          setClientId(typeof s.data()?.clientId === "string" ? s.data()!.clientId : "");
          setLoaded(true);
        },
        () => setLoaded(true)
      ),
    []
  );

  const persist = useCallback(
    (patch: Partial<Saved>) =>
      setSaved((s) => {
        const next = { ...s, ...patch };
        try {
          localStorage.setItem(storeKey(uid), JSON.stringify(next));
        } catch {
          /* private mode: keeps working for this visit */
        }
        return next;
      }),
    [uid]
  );

  // Only read the data while connected, so people who never connect cost nothing.
  const connected = saved.on && !!clientId;
  useEffect(() => {
    if (!connected) return;
    const none = () => undefined;
    const unsubs = [
      watchLeaves(false, uid, setLeaves, none),
      watchAnnouncements(setAnnouncements, none),
      watchMemberTasks(uid, setTasks, none),
      watchEvents(uid, setEvents, none),
    ];
    return () => unsubs.forEach((u) => u());
  }, [connected, uid]);

  // Notice when Google's pass runs out.
  useEffect(() => {
    if (!token) return;
    const t = setTimeout(() => setNow(Date.now()), Math.max(1000, token.expires - Date.now() + 500));
    return () => clearTimeout(t);
  }, [token]);
  const ready = connected && !!token && token.expires > now;

  const syncing_ = useRef(false);
  const again = useRef(false);
  const run = useCallback(async () => {
    if (!ready || !token) return;
    if (syncing_.current) {
      again.current = true;
      return;
    }
    syncing_.current = true;
    setSyncing(true);
    setError(null);
    try {
      const today = todayISO();
      const wanted = wantedEvents({ uid, today, enabled: saved.enabled, leaves, announcements, tasks, events, appUrl });
      // The hash travels with the event so an unchanged one is never sent again.
      for (const w of wanted) w.body.extendedProperties!.private.onedeskHash = w.hash;
      const existing = await listOurEvents(token.value, uid, new Date(`${addDaysISO(today, -2)}T00:00:00`).toISOString(), new Date(`${addDaysISO(today, WINDOW_DAYS + 2)}T00:00:00`).toISOString());
      const byKey = new Map(existing.map((e) => [e.extendedProperties?.private?.onedeskKey ?? "", e]));
      const want = new Set(wanted.map((w) => w.key));
      const jobs: (() => Promise<unknown>)[] = [];
      for (const w of wanted) {
        const have = byKey.get(w.key);
        if (!have) jobs.push(() => insertEvent(token.value, w.body));
        else if (have.extendedProperties?.private?.onedeskHash !== w.hash) jobs.push(() => patchEvent(token.value, have.id, w.body));
      }
      for (const e of existing) {
        const k = e.extendedProperties?.private?.onedeskKey ?? "";
        if (!want.has(k)) jobs.push(() => deleteGoogleEvent(token.value, e.id));
      }
      for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((j) => j()));
      persist({ lastSync: Date.now() });
    } catch (e) {
      if (e instanceof GoogleAuthError) {
        sessionStorage.removeItem(tokenKey(uid));
        setToken(null);
      }
      setError(e instanceof Error ? e.message : "Syncing with Google Calendar failed.");
    } finally {
      syncing_.current = false;
      setSyncing(false);
      if (again.current) {
        again.current = false;
        setNow(Date.now());
      }
    }
  }, [ready, token, uid, saved.enabled, leaves, announcements, tasks, events, persist]);

  // Sync a few seconds after anything changes (and once when the pass is renewed).
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void runRef.current(), 2500);
    return () => clearTimeout(t);
  }, [ready, token, saved.enabled, leaves, announcements, tasks, events, now]);

  // Keeps the connection alive without clicks: renews Google's pass quietly a few minutes before it runs out, tries
  // once when OneDesk opens, and tries again when the tab comes back into view (works while Google remembers us).
  const renewing = useRef(false);
  const renewQuietly = useCallback(() => {
    if (renewing.current || !clientId) return;
    renewing.current = true;
    requestToken(clientId, profile.email ?? user.email ?? null, true)
      .then((t) => {
        sessionStorage.setItem(tokenKey(uid), JSON.stringify(t));
        setToken(t);
      })
      .catch(() => undefined)
      .finally(() => {
        renewing.current = false;
      });
  }, [clientId, uid, profile.email, user.email]);

  useEffect(() => {
    if (connected && !ready) renewQuietly();
  }, [connected, ready, renewQuietly]);

  useEffect(() => {
    if (!connected || !token) return;
    const wait = Math.max(5_000, token.expires - Date.now() - 4 * 60_000);
    const t = setTimeout(renewQuietly, wait);
    return () => clearTimeout(t);
  }, [connected, token, renewQuietly]);

  useEffect(() => {
    if (!connected) return;
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      if (!token || token.expires - Date.now() < 5 * 60_000) renewQuietly();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [connected, token, renewQuietly]);

  const connect = useCallback(async () => {
    if (!clientId) return;
    setError(null);
    try {
      const t = await requestToken(clientId, profile.email ?? user.email ?? null, false);
      sessionStorage.setItem(tokenKey(uid), JSON.stringify(t));
      setToken(t);
      persist({ on: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't connect to Google Calendar.");
    }
  }, [clientId, uid, profile.email, user.email, persist]);

  const disconnect = useCallback(
    async (removeEvents: boolean) => {
      setError(null);
      try {
        if (removeEvents && token) {
          const today = todayISO();
          const existing = await listOurEvents(token.value, uid, new Date(`${addDaysISO(today, -400)}T00:00:00`).toISOString(), new Date(`${addDaysISO(today, 800)}T00:00:00`).toISOString());
          for (let i = 0; i < existing.length; i += 4) await Promise.all(existing.slice(i, i + 4).map((e) => deleteGoogleEvent(token.value, e.id)));
        } else if (removeEvents && !token) {
          setError("Connect again first so OneDesk can remove its events, then disconnect.");
          return;
        }
        if (token) await revokeToken(token.value);
        sessionStorage.removeItem(tokenKey(uid));
        setToken(null);
        persist({ on: false, lastSync: null });
        setLeaves([]);
        setAnnouncements([]);
        setTasks([]);
        setEvents([]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't disconnect.");
      }
    },
    [token, uid, persist]
  );

  const pass = token?.value;
  const listMeetings = useCallback(
    async (from: string, to: string) => {
      if (!pass) return [];
      try {
        return await listEvents(pass, new Date(`${from}T00:00:00`).toISOString(), new Date(`${addDaysISO(to, 1)}T00:00:00`).toISOString());
      } catch (e) {
        if (e instanceof GoogleAuthError) {
          sessionStorage.removeItem(tokenKey(uid));
          setToken(null);
        }
        throw e;
      }
    },
    [pass, uid]
  );

  const saveClientId = useCallback(
    async (id: string) => {
      await setDoc(doc(db, "settings", "google"), { clientId: id.trim(), updatedBy: uid, updatedAt: serverTimestamp() });
    },
    [uid]
  );

  const value = useMemo<GcalValue>(
    () => ({
      clientId,
      loaded,
      connected,
      ready,
      syncing,
      lastSync: saved.lastSync,
      error,
      enabled: saved.enabled,
      connect,
      disconnect,
      syncNow: async () => {
        await run();
      },
      setCategory: (c, on) => persist({ enabled: { ...saved.enabled, [c]: on } }),
      showMeetings: saved.showMeetings,
      setShowMeetings: (on) => persist({ showMeetings: on }),
      listMeetings,
      saveClientId,
    }),
    [clientId, loaded, connected, ready, syncing, saved.lastSync, saved.enabled, saved.showMeetings, error, connect, disconnect, run, persist, listMeetings, saveClientId]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
