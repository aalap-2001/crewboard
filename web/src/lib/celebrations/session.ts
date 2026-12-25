/**
 * "Once per sign-in": a celebration is remembered against the sign-in itself (Firebase gives every sign-in its own
 * time), so refreshing the page or moving around OneDesk never shows it twice, and signing in again starts fresh.
 */
const PREFIX = "onedesk.celebration.";

export function sessionKeyFor(uid: string, lastSignInTime: string | undefined): string {
  return `${PREFIX}${uid}.${lastSignInTime ?? "unknown"}`;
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
    // Old sign-ins' marks are tidied away so this does not grow.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX) && k !== key) localStorage.removeItem(k);
    }
    localStorage.setItem(key, "1");
  } catch {
    /* storage unavailable: the banner may show again after a refresh, which is harmless */
  }
}
