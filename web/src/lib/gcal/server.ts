/**
 * OneDesk's own small script (public/api/google.php) that renews Google's one-hour pass without a window. It only runs
 * where the site is on GoDaddy and has the Google key; anywhere else these say so and the one-hour connection is used.
 */
import type { GoogleToken } from "./google";

interface Reply {
  on?: boolean;
  token?: string;
  expiresIn?: number;
  lasting?: boolean;
  reconnect?: boolean;
  error?: string;
}

async function ask(body: Record<string, string>): Promise<Reply> {
  const res = await fetch(`${import.meta.env.BASE_URL}api/google.php`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XmlHttpRequest" },
    body: JSON.stringify(body),
  });
  // A host without PHP answers with a page or an error instead.
  if (!res.headers.get("content-type")?.includes("application/json")) throw new Error("unavailable");
  return (await res.json()) as Reply;
}

const toToken = (r: Reply): GoogleToken | null => (r.token ? { value: r.token, expires: Date.now() + (r.expiresIn ?? 3600) * 1000 - 60_000, lasting: !!r.lasting } : null);

/** Whether this site can keep Google connected. */
export const canKeepConnected = () => ask({ action: "status" }).then((r) => r.on === true, () => false);

export async function connectWithCode(clientId: string, uid: string, code: string): Promise<GoogleToken> {
  let r: Reply = {};
  try {
    r = await ask({ action: "connect", clientId, uid, code });
  } catch {
    /* said below */
  }
  const t = toToken(r);
  if (t) return t;
  if (r.error === "scope") throw new Error("OneDesk needs permission for your calendar events. Connect again and allow it.");
  if (r.error === "invalid_client") throw new Error("The Google key saved for OneDesk is not right. An admin needs to update it.");
  throw new Error("Couldn't finish connecting to Google Calendar. Please try again.");
}

/** A fresh pass, "reconnect" when only the person can give access again, or null when it should be tried again later. */
export async function renewPass(clientId: string, uid: string): Promise<GoogleToken | "reconnect" | null> {
  try {
    const r = await ask({ action: "renew", clientId, uid });
    return r.reconnect ? "reconnect" : toToken(r);
  } catch {
    return null;
  }
}

export const forgetConnection = (clientId: string, uid: string) => ask({ action: "disconnect", clientId, uid }).then(() => undefined, () => undefined);
