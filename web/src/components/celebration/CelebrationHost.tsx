import { useEffect, useRef, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { detectOccasions, personPrefs } from "@/lib/celebrations/detect";
import { alreadyHandled, markHandled, sessionKeyFor } from "@/lib/celebrations/session";
import { getAnnouncementsFor, getCelebrationSettings } from "@/lib/celebrations/settings";
import type { Occasion } from "@/lib/celebrations/types";
import { todayInZone } from "@/lib/celebrations/us";
import { useUsers } from "@/lib/users";
import { CelebrationBanner } from "./CelebrationBanner";

/**
 * Sits in the top bar. Once per sign-in it looks at today's date (in the person's own time zone), works out whether
 * a birthday, festival or holiday applies, and if so shows the banner for the configured time. When nothing is
 * stored for today it costs two small reads, and after the first check of a sign-in it costs nothing.
 */
export function CelebrationHost() {
  const { user, profile } = useSignedIn();
  const { users } = useUsers();
  const [show, setShow] = useState<{ occasions: Occasion[]; durationMs: number } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !user || !profile || !users?.length) return;
    started.current = true;
    const key = sessionKeyFor(user.uid, user.metadata.lastSignInTime);
    if (alreadyHandled(key)) return;
    (async () => {
      const settings = await getCelebrationSettings();
      const today = todayInZone(personPrefs(settings, user.uid).timezone);
      const announcements = settings.enabled ? await getAnnouncementsFor(today) : [];
      const occasions = detectOccasions({
        today,
        announcements,
        user: { uid: user.uid, displayName: profile.displayName || user.displayName || "" },
        everyone: (users ?? []).map((u) => ({ uid: u.uid, displayName: u.displayName })),
        settings,
      });
      markHandled(key);
      if (occasions.length) setShow({ occasions, durationMs: settings.durationSec * 1000 });
    })().catch(() => {
      /* A celebration is a nicety: if anything fails, the app simply carries on without it. */
    });
  }, [user, profile, users]);

  if (!show) return null;
  return <CelebrationBanner occasions={show.occasions} durationMs={show.durationMs} onDone={() => setShow(null)} />;
}
