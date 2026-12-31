import { useEffect, useRef, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { detectOccasions, personPrefs } from "@/lib/celebrations/detect";
import { alreadyHandled, markHandled, sessionKeyFor } from "@/lib/celebrations/session";
import { getAnnouncementsFor, getCelebrationSettings } from "@/lib/celebrations/settings";
import type { Occasion } from "@/lib/celebrations/types";
import { todayInZone } from "@/lib/celebrations/us";
import { useUsers } from "@/lib/users";
import { themeById } from "@/lib/celebrations/themes";
import { CelebrationBanner } from "./CelebrationBanner";
import { PartyPoppers } from "./PartyPoppers";

/**
 * Sits in the top bar. Once a day it works out whether there is a birthday today, or a festival or holiday today or
 * tomorrow (in the person's own time zone), and if so shows the banner for the configured time. A tab left open
 * overnight checks again the next day. After a day's first check it costs nothing more that day.
 *
 * Every login starts it afresh, however many there are in a day, and sets off party poppers from the bottom corners.
 * Refreshing or moving around OneDesk doesn't. A quiet day such as Good Friday has no poppers.
 */
export function CelebrationHost() {
  const { user, profile } = useSignedIn();
  const { users } = useUsers();
  const [show, setShow] = useState<{ occasions: Occasion[]; durationMs: number } | null>(null);
  const [poppers, setPoppers] = useState<string[] | null>(null);
  /** The day this tab last checked. */
  const checkedDay = useRef("");

  useEffect(() => {
    if (!user || !profile || !users?.length) return;
    const check = async () => {
      const day = todayInZone("");
      // A hidden tab waits until the person comes back to it, so the banner isn't played to nobody.
      if (document.visibilityState !== "visible" || checkedDay.current === day) return;
      checkedDay.current = day;
      const key = sessionKeyFor(user.uid, user.metadata.lastSignInTime, day);
      if (alreadyHandled(key)) return;
      try {
        const settings = await getCelebrationSettings();
        const today = todayInZone(personPrefs(settings, user.uid).timezone);
        const announcements = settings.enabled ? await getAnnouncementsFor(today) : [];
        const occasions = detectOccasions({
          today,
          announcements,
          user: { uid: user.uid, displayName: profile.displayName || user.displayName || "" },
          everyone: users.map((u) => ({ uid: u.uid, displayName: u.displayName })),
          settings,
        });
        markHandled(key);
        if (!occasions.length) return;
        setShow({ occasions, durationMs: settings.durationSec * 1000 });
        const themes = occasions.flatMap((o) => o.themeIds.map((id) => themeById(id))).filter((t) => !!t);
        // The bright accents only: white paper can't be seen on a light page.
        if (!themes[0]?.solemn) setPoppers(themes.flatMap((t) => t.colors.slice(2)).filter((c) => !/^#f{3}(f{3})?$/i.test(c)));
      } catch {
        /* A celebration is a nicety: if anything fails, the app simply carries on without it. */
      }
    };
    const run = () => void check();
    run();
    document.addEventListener("visibilitychange", run);
    const timer = window.setInterval(run, 10 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", run);
      window.clearInterval(timer);
    };
  }, [user, profile, users]);

  return (
    <>
      {show && <CelebrationBanner occasions={show.occasions} durationMs={show.durationMs} onDone={() => setShow(null)} />}
      {poppers && <PartyPoppers colors={poppers} onDone={() => setPoppers(null)} />}
    </>
  );
}
