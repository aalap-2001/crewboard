import { useEffect, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { personPrefs } from "@/lib/celebrations/detect";
import { logoFor, type FestivalLogo } from "@/lib/celebrations/logos";
import { getAnnouncementsFor, getCelebrationSettings } from "@/lib/celebrations/settings";
import { todayInZone } from "@/lib/celebrations/us";
import { Logo } from "../Logo";

const KEY = "onedesk.festivalLogo";
/** What was worked out earlier today, so the right logo is there from the first moment of a page load. */
function remembered(day: string): FestivalLogo | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day: string; logo: FestivalLogo | null } | null;
    return s?.day === day ? s.logo : null;
  } catch {
    return null;
  }
}

/** The logo in the top bar: a festival's own logo all day on the festival and the day before, the normal one otherwise. */
export function HeaderLogo() {
  const { user } = useSignedIn();
  const [day, setDay] = useState(() => todayInZone(""));
  const [logo, setLogo] = useState<FestivalLogo | null>(() => remembered(todayInZone("")));
  const [broken, setBroken] = useState(false);

  // Notices a new day in a tab that stays open.
  useEffect(() => {
    const look = () => setDay(todayInZone(""));
    document.addEventListener("visibilitychange", look);
    const t = window.setInterval(look, 5 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let live = true;
    setLogo(remembered(day));
    setBroken(false);
    (async () => {
      const settings = await getCelebrationSettings();
      const today = todayInZone(personPrefs(settings, user.uid).timezone);
      const next = settings.enabled ? logoFor(today, await getAnnouncementsFor(today)) : null;
      if (!live) return;
      setLogo(next);
      try {
        localStorage.setItem(KEY, JSON.stringify({ day, logo: next }));
      } catch {
        /* private mode: worked out again next time */
      }
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [day, user.uid]);

  if (!logo || broken) return <Logo />;
  return (
    <img
      src={`${import.meta.env.BASE_URL}festival-logos/${logo.file}.svg`}
      alt="OneDesk"
      title={logo.name}
      width={117}
      height={51}
      className="-ml-1.5 h-[51px] w-[117px] max-w-none"
      onError={() => setBroken(true)}
    />
  );
}
