/** Talking to Google: sign-in (Google Identity Services) and the few Calendar calls OneDesk needs. Runs only in the browser. */

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const API = "https://www.googleapis.com/calendar/v3";

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface CodeResponse {
  code?: string;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken: (o?: { prompt?: string }) => void;
}
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient: (c: {
        client_id: string;
        scope: string;
        hint?: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }) => TokenClient;
      initCodeClient: (c: {
        client_id: string;
        scope: string;
        ux_mode: "popup";
        login_hint?: string;
        callback: (r: CodeResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }) => { requestCode: () => void };
      revoke: (token: string, done?: () => void) => void;
    };
  };
}
declare global {
  interface Window {
    google?: Gis;
  }
}

let loading: Promise<Gis> | null = null;
/** Loads Google's sign-in code without showing anything, so a later click can open its window straight away. */
export function loadGis(): Promise<Gis> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  loading ??= new Promise<Gis>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new Error("Google sign-in did not load.")));
    s.onerror = () => {
      loading = null;
      reject(new Error("Google sign-in could not be reached. Check your connection or ad blocker."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export interface GoogleToken {
  value: string;
  /** When it stops working, in ms since 1970. */
  expires: number;
  /** OneDesk can renew it by itself (see server.ts). */
  lasting?: boolean;
}

const windowProblem = (e: { type?: string; message?: string }) =>
  new Error(e.type === "popup_closed" ? "The Google window was closed before finishing." : e.type === "popup_failed_to_open" ? "Your browser blocked the Google window. Allow pop-ups and try again." : e.message || "Google sign-in failed.");
const refusal = (r: { error?: string; error_description?: string }) => new Error(r.error === "access_denied" ? "Google Calendar access was not allowed." : r.error_description || r.error || "Google did not give access.");

/** Opens Google's window and returns a one-time code, which api/google.php turns into a connection that lasts. Only from a click. */
export async function requestCode(clientId: string, email: string | null): Promise<string> {
  const gis = await loadGis();
  return new Promise<string>((resolve, reject) => {
    gis.accounts.oauth2
      .initCodeClient({
        client_id: clientId,
        scope: SCOPE,
        ux_mode: "popup",
        ...(email ? { login_hint: email } : {}),
        callback: (r) => (r.code ? resolve(r.code) : reject(refusal(r))),
        error_callback: (e) => reject(windowProblem(e)),
      })
      .requestCode();
  });
}

/**
 * Asks Google for a one-hour token. Google always opens a window for this, so it must only be called from a click. With
 * `quiet` (someone who already agreed once) that window closes by itself instead of asking everything again.
 */
export async function requestToken(clientId: string, email: string | null, quiet: boolean): Promise<GoogleToken> {
  const gis = await loadGis();
  return new Promise<GoogleToken>((resolve, reject) => {
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      ...(email ? { hint: email } : {}),
      callback: (r) => {
        if (r.access_token) resolve({ value: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 - 60_000 });
        else reject(refusal(r));
      },
      error_callback: (e) => reject(windowProblem(e)),
    });
    client.requestAccessToken({ prompt: quiet ? "" : "select_account consent" });
  });
}

export async function revokeToken(token: string) {
  try {
    const gis = await loadGis();
    await new Promise<void>((done) => gis.accounts.oauth2.revoke(token, done));
  } catch {
    /* nothing to revoke */
  }
}

export class GoogleAuthError extends Error {}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response | undefined;
  // Google limits how fast events can be added; when it says "slow down", wait a moment and try again.
  for (let attempt = 0; attempt < 5; attempt++) {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    let slow = res.status === 429 || res.status === 503;
    if (res.status === 403) {
      try {
        const j = (await res.clone().json()) as { error?: { errors?: { reason?: string }[] } };
        slow = /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/i.test(j.error?.errors?.[0]?.reason ?? "");
      } catch {
        /* not a rate limit */
      }
    }
    if (!slow || attempt === 4) break;
    await wait(800 * 2 ** attempt + Math.random() * 400);
  }
  if (!res) throw new Error("Google Calendar could not be reached.");
  if (res.status === 204) return undefined as T;
  if (res.status === 401) throw new GoogleAuthError("Google asked you to connect again.");
  if (!res.ok) {
    let msg = `Google Calendar said no (${res.status}).`;
    try {
      const j = (await res.json()) as { error?: { message?: string; errors?: { reason?: string }[] } };
      const reason = j.error?.errors?.[0]?.reason;
      if (reason === "accessNotConfigured" || /has not been used|is disabled/i.test(j.error?.message ?? "")) msg = "The Google Calendar API is switched off for this Google project. An admin needs to enable it (see the setup steps).";
      else if (res.status === 403 && reason === "insufficientPermissions") msg = "OneDesk needs permission to add events. Connect again and allow it.";
      else if (j.error?.message) msg = j.error.message;
    } catch {
      /* keep the generic message */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export interface GEventTime {
  date?: string;
  dateTime?: string;
}
export interface GEventBody {
  summary: string;
  description?: string;
  location?: string;
  start: GEventTime;
  end: GEventTime;
  colorId?: string;
  extendedProperties?: { private: Record<string, string> };
}
export interface GEvent extends GEventBody {
  id: string;
  extendedProperties?: { private: Record<string, string> };
  status?: string;
  eventType?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  attendees?: { self?: boolean; resource?: boolean; displayName?: string; email?: string; responseStatus?: string }[];
  organizer?: { self?: boolean; displayName?: string; email?: string };
}

/** Everything on this person's own Google Calendar in the window, to show their meetings to them. Only the listed details are asked for. */
export async function listEvents(token: string, timeMin: string, timeMax: string): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let page: string | undefined;
  do {
    const q = new URLSearchParams({
      timeMin,
      timeMax,
      maxResults: "250",
      singleEvents: "true",
      orderBy: "startTime",
      fields: "nextPageToken,items(id,summary,description,location,start,end,status,eventType,htmlLink,hangoutLink,conferenceData/entryPoints(entryPointType,uri),attendees(self,resource,displayName,email,responseStatus),organizer(self,displayName,email),extendedProperties/private)",
      ...(page ? { pageToken: page } : {}),
    });
    const r = await call<{ items?: GEvent[]; nextPageToken?: string }>(token, `/calendars/primary/events?${q}`);
    out.push(...(r.items ?? []));
    page = r.nextPageToken;
  } while (page && out.length < 1000);
  return out;
}

/** Every event OneDesk made for this person in the window, however many pages Google splits it into. */
export async function listOurEvents(token: string, uid: string, timeMin: string, timeMax: string): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let page: string | undefined;
  do {
    const q = new URLSearchParams({
      privateExtendedProperty: `onedeskUid=${uid}`,
      timeMin,
      timeMax,
      maxResults: "250",
      singleEvents: "true",
      showDeleted: "false",
      ...(page ? { pageToken: page } : {}),
    });
    const r = await call<{ items?: GEvent[]; nextPageToken?: string }>(token, `/calendars/primary/events?${q}`);
    out.push(...(r.items ?? []));
    page = r.nextPageToken;
  } while (page);
  return out;
}

export const insertEvent = (token: string, body: GEventBody) =>
  call<GEvent>(token, "/calendars/primary/events", { method: "POST", body: JSON.stringify(body) });
export const patchEvent = (token: string, id: string, body: GEventBody) =>
  call<GEvent>(token, `/calendars/primary/events/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteGoogleEvent = async (token: string, id: string) => {
  try {
    await call<void>(token, `/calendars/primary/events/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (e) {
    if (e instanceof Error && /\b(404|410)\b|Resource has been deleted|Not Found/i.test(e.message)) return;
    throw e;
  }
};
