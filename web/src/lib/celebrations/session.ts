/**
 * "Once a day": a celebration is remembered against the day and the sign-in (Firebase gives every sign-in its own time),
 * so refreshing the page or moving around OneDesk never shows it twice. The next day starts fresh even for people who
 * stay signed in for weeks, and so does signing in again.
 */
const PREFIX = "onedesk.celebration.";

export function sessionKeyFor(uid: string, lastSignInTime: string | undefined, day: string): string {
  return `${PREFIX}${uid}.${lastSignInTime ?? "unknown"}.${day}`;
}

export function alreadyHandled(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markHandled(key: string) {
  try {
    // Older marks are tidied away so this does not grow.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX) && k !== key) localStorage.removeItem(k);
    }
    localStorage.setItem(key, "1");
  } catch {
    /* storage unavailable: the banner may show again after a refresh, which is harmless */
  }
}
