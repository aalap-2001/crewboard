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
import { GoogleAuthError, deleteGoogleEvent, insertEvent, listEvents, listOurEvents, loadGis, patchEvent, requestCode, requestToken, revokeToken, type GEvent, type GoogleToken } from "./google";
import { canKeepConnected, connectWithCode, forgetConnection, renewPass } from "./server";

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
    const t = JSON.parse(localStorage.getItem(tokenKey(uid)) ?? "null") as GoogleToken | null;
    return t && t.expires > Date.now() ? t : null;
  } catch {
    return null;
  }
};

/** Renewed this long before Google's pass runs out, and tried again this often when that fails. */
const EARLY = 5 * 60_000;
const RETRY = 60_000;

/** Several OneDesk tabs share one calendar, so they sync in turn: the next one sees what the last one added. */
const oneTabAtATime = (job: () => Promise<void>): Promise<void> => (navigator.locks ? navigator.locks.request("onedesk-gcal-sync", job).then(() => undefined) : job());

interface GcalValue {
  /** The Google client id an admin set up (empty until then). */
  clientId: string;
  loaded: boolean;
  connected: boolean;
  /** Connected and Google's one-hour pass is still good. */
  ready: boolean;
  /** Getting a new pass by itself right now, or finding out whether it can. */
  renewing: boolean;
  /** Stays connected until Disconnect, with no more clicks. */
  lasting: boolean;
  syncing: boolean;
  lastSync: number | null;
  error: string | null;
  enabled: Enabled;
  /** Opens Google's window, so only ever call it from a click. True when it worked. */
  connect: () => Promise<boolean>;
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
 * their own calendar; nothing is shared. Google's pass lasts an hour. Where the site has the Google key (server.ts) it
 * is renewed in the background until the person disconnects; anywhere else one click on "Connect again" renews it.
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

  useEffect(() => {
    if (connected && !ready) void loadGis().catch(() => undefined);
  }, [connected, ready]);

  // Whether this site can renew the pass by itself. Null until known.
  const [keeps, setKeeps] = useState<boolean | null>(null);
  const [needsClick, setNeedsClick] = useState(false);
  useEffect(() => {
    if (clientId) void canKeepConnected().then(setKeeps);
  }, [clientId]);

  // Renews the pass a little before it runs out, with no window. Tabs take turns, and use the one another tab just got.
  const lastTry = useRef(0);
  const renewIfDue = useCallback(async () => {
    const due = () => (readToken(uid)?.expires ?? 0) - EARLY < Date.now();
    if (!connected || !keeps || needsClick || !due() || Date.now() - lastTry.current < RETRY - 5000) return;
    lastTry.current = Date.now();
    const job = async () => {
      if (!due()) {
        setToken(readToken(uid));
        return;
      }
      const t = await renewPass(clientId, uid);
      // Disconnected in the meantime, maybe in another tab.
      if (!readSaved(uid).on) return;
      if (t === "reconnect") setNeedsClick(true);
      else if (t) {
        localStorage.setItem(tokenKey(uid), JSON.stringify(t));
        setToken(t);
        setError(null);
      }
      setNow(Date.now());
    };
    await (navigator.locks ? navigator.locks.request("onedesk-gcal-renew", job) : job());
  }, [connected, keeps, needsClick, clientId, uid]);
  useEffect(() => {
    if (!connected || !keeps || needsClick) return;
    const look = () => void renewIfDue().catch(() => undefined);
    look();
    // Checked every minute rather than timed, because a sleeping laptop stops timers.
    const t = window.setInterval(look, RETRY);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, [connected, keeps, needsClick, renewIfDue, token]);
  const renewing = connected && !ready && keeps !== false && !needsClick;
  const lasting = !!token?.lasting && !needsClick;

  const syncing_ = useRef(false);
  const again = useRef(false);
  const run = useCallback(() => oneTabAtATime(async () => {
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
        // No longer wanted, or a second copy of one that is.
        if (!want.has(k) || byKey.get(k)?.id !== e.id) jobs.push(() => deleteGoogleEvent(token.value, e.id));
      }
      for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((j) => j()));
      persist({ lastSync: Date.now() });
    } catch (e) {
      if (e instanceof GoogleAuthError) {
        localStorage.removeItem(tokenKey(uid));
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
  }), [ready, token, uid, saved.enabled, leaves, announcements, tasks, events, persist]);

  // Sync a few seconds after anything changes (and once when the pass is renewed).
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void runRef.current(), 2500);
    return () => clearTimeout(t);
  }, [ready, token, saved.enabled, leaves, announcements, tasks, events, now]);

  // Google's window only ever opens from a click (see connect). The pass is shared by every OneDesk tab, so a new tab
  // never has to ask again.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === tokenKey(uid)) {
        const t = readToken(uid);
        setToken(t);
        if (t) setNeedsClick(false);
      }
      if (e.key === storeKey(uid)) setSaved(readSaved(uid));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [uid]);

  const connect = useCallback(async () => {
    if (!clientId) return false;
    setError(null);
    try {
      const email = profile.email ?? user.email ?? null;
      const t = keeps ? await connectWithCode(clientId, uid, await requestCode(clientId, email)) : await requestToken(clientId, email, saved.on);
      localStorage.setItem(tokenKey(uid), JSON.stringify(t));
      setToken(t);
      setNeedsClick(false);
      persist({ on: true });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't connect to Google Calendar.");
      return false;
    }
  }, [clientId, keeps, uid, profile.email, user.email, saved.on, persist]);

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
        persist({ on: false, lastSync: null });
        if (keeps) await forgetConnection(clientId, uid);
        if (token) await revokeToken(token.value);
        localStorage.removeItem(tokenKey(uid));
        setToken(null);
        setNeedsClick(false);
        setLeaves([]);
        setAnnouncements([]);
        setTasks([]);
        setEvents([]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't disconnect.");
      }
    },
    [token, uid, clientId, keeps, persist]
  );

  const pass = token?.value;
  const listMeetings = useCallback(
    async (from: string, to: string) => {
      if (!pass) return [];
      try {
        return await listEvents(pass, new Date(`${from}T00:00:00`).toISOString(), new Date(`${addDaysISO(to, 1)}T00:00:00`).toISOString());
      } catch (e) {
        if (e instanceof GoogleAuthError) {
          localStorage.removeItem(tokenKey(uid));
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
      renewing,
      lasting,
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
    [clientId, loaded, connected, ready, renewing, lasting, syncing, saved.lastSync, saved.enabled, saved.showMeetings, error, connect, disconnect, run, persist, listMeetings, saveClientId]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
