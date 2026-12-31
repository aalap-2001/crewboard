import { addDaysISO } from "../dates";
import { matchThemes, nameKey } from "./names";
import { FALLBACK_THEME, themeById } from "./themes";
import type { CalendarChoice, CelebrationPerson, CelebrationSettings, Occasion } from "./types";
import { DEFAULT_SETTINGS } from "./types";
import { usThemesOn } from "./us";

/** The fields of an announcement the engine needs (a Firestore document has more). */
export interface AnnouncementLite {
  kind: "birthday" | "holiday" | "festival";
  name: string;
  date: string;
  month: number;
  day: number;
}

export interface PersonLite {
  uid: string;
  displayName: string;
}

const MAX_OCCASIONS = 3;

/** Keeps what the app saved, fills in anything missing, and ignores anything that does not look right. */
export function normalizeSettings(raw: unknown): CelebrationSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const cal = (r.calendars ?? {}) as Record<string, unknown>;
  const sec = typeof r.durationSec === "number" && r.durationSec >= 3 && r.durationSec <= 30 ? r.durationSec : d.durationSec;
  const look = (r.lookOverrides ?? {}) as Record<string, unknown>;
  const people = (r.people ?? {}) as Record<string, unknown>;
  return {
    enabled: bool(r.enabled, d.enabled),
    birthdays: bool(r.birthdays, d.birthdays),
    calendars: { india: bool(cal.india, true), us: bool(cal.us, true) },
    regions: strings(r.regions).length ? strings(r.regions) : d.regions,
    durationSec: sec,
    timezone: typeof r.timezone === "string" && r.timezone ? r.timezone : d.timezone,
    disabledThemes: strings(r.disabledThemes),
    lookOverrides: Object.fromEntries(Object.entries(look).filter(([, v]) => typeof v === "string")) as Record<string, string>,
    people: Object.fromEntries(
      Object.entries(people).map(([uid, v]) => {
        const p = (v ?? {}) as Record<string, unknown>;
        const out: CelebrationPerson = {};
        if (p.calendar === "india" || p.calendar === "us" || p.calendar === "both") out.calendar = p.calendar;
        if (typeof p.region === "string") out.region = p.region;
        if (typeof p.timezone === "string") out.timezone = p.timezone;
        return [uid, out];
      })
    ),
  };
}

export function personPrefs(settings: CelebrationSettings, uid: string): { calendar: CalendarChoice; regions: string[]; timezone: string } {
  const p = settings.people[uid] ?? {};
  return {
    calendar: p.calendar ?? "both",
    regions: p.region && p.region !== "default" ? [p.region] : settings.regions,
    timezone: p.timezone || settings.timezone,
  };
}

const tokens = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Whether a birthday entry is this person. "Aalap Harathi" matches Aalap Harathi; a lone first name only if nobody else shares it. */
export function birthdayIsPerson(entryName: string, user: PersonLite, everyone: PersonLite[]): boolean {
  const entry = tokens(entryName);
  const mine = tokens(user.displayName);
  if (!entry.length || !mine.length) return false;
  if (entry.join(" ") === mine.join(" ")) return true;
  const entrySubset = entry.every((t) => mine.includes(t));
  const mineSubset = mine.every((t) => entry.includes(t));
  if (!entrySubset && !mineSubset) return false;
  if (Math.min(entry.length, mine.length) >= 2) return true;
  const shared = (entry.length < mine.length ? entry : mine)[0];
  const sameFirst = everyone.filter((u) => tokens(u.displayName).includes(shared));
  return sameFirst.length <= 1;
}

const titleCase = (name: string) => {
  const t = name.trim().replace(/\s+/g, " ");
  return t === t.toLowerCase() || t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s|\/|\()([a-z])/g, (_m, a, b) => a + b.toUpperCase()) : t;
};

/**
 * What should be celebrated for this person today: today's festivals, and tomorrow's as well, so people who won't be in on
 * the day still get them. A birthday is only ever on its own day.
 * `announcements` are the entries on today's and tomorrow's dates (festivals and holidays) and today's birthdays.
 * Order: the person's own birthday, then what is today, then what is tomorrow, each with the calendar they follow first.
 * At most three, so the banner never turns into clutter.
 */
export function detectOccasions(input: {
  today: string;
  announcements: AnnouncementLite[];
  user: PersonLite;
  everyone: PersonLite[];
  settings: CelebrationSettings;
}): Occasion[] {
  const { today, announcements, user, everyone, settings } = input;
  if (!settings.enabled) return [];
  const prefs = personPrefs(settings, user.uid);
  const month = Number(today.slice(5, 7));
  const day = Number(today.slice(8, 10));
  const off = new Set(settings.disabledThemes);

  const regionOk = (regions: string[]) => !regions.length || prefs.regions.includes("all") || regions.some((r) => prefs.regions.includes(r));
  const groupOk = (group: string) =>
    group === "us" ? settings.calendars.us && prefs.calendar !== "india" : group === "india" ? settings.calendars.india && prefs.calendar !== "us" : true;

  const birthday: Occasion[] = [];
  const seen = new Set<string>();

  if (settings.birthdays && !off.has("birthday")) {
    const mine = announcements.find((a) => a.kind === "birthday" && a.month === month && a.day === day && birthdayIsPerson(a.name, user, everyone));
    if (mine) {
      birthday.push({
        key: "birthday",
        kind: "birthday",
        themeIds: ["birthday"],
        title: `Happy Birthday, ${user.displayName.trim() || "friend"}!`,
        tagline: themeById("birthday")!.tagline,
      });
    }
  }

  // Tomorrow's: "Happy Diwali in advance!", unless the look has its own quiet heading.
  const inAdvance = (o: Occasion, name: string): Occasion => ({
    ...o,
    eve: true,
    title: /^happy .*!$/i.test(o.title) ? o.title.replace(/!$/, " in advance!") : o.title,
    tagline: `${name} is tomorrow. ${o.tagline}`,
  });

  const on = (date: string, eve: boolean) => {
    const india: Occasion[] = [];
    const us: Occasion[] = [];
    const add = (list: Occasion[], o: Occasion, name: string) => list.push(eve ? inAdvance(o, name) : o);

    for (const a of announcements) {
      if ((a.kind !== "festival" && a.kind !== "holiday") || a.date !== date) continue;
      const chosen = settings.lookOverrides[nameKey(a.name)];
      const matches = chosen && themeById(chosen) ? [themeById(chosen)!] : matchThemes(a.name).map((m) => m.theme);
      // Many calendars have a new year; the fireworks look is for 1 January.
      const known = matches.filter((t) => t.id !== "new_year" || date.endsWith("-01-01"));
      // Office holidays with no special look (such as a company day) get no animation; an unmatched festival gets the general festive look.
      const themes = known.length ? known : a.kind === "festival" ? [FALLBACK_THEME] : [];
      const usable = themes.filter((t) => !off.has(t.id) && groupOk(t.group) && regionOk(t.regions));
      if (!usable.length) continue;
      const key = usable.map((t) => t.id).sort().join("+");
      // Also skips tomorrow's entry when it is another day of what is already being celebrated today.
      if (seen.has(key) || usable.every((t) => seen.has(t.id))) continue;
      usable.forEach((t) => seen.add(t.id));
      seen.add(key);
      const primary = usable[0];
      const occasion: Occasion = {
        key,
        kind: primary.group === "us" ? "us" : primary.group === "india" ? "india" : "general",
        themeIds: usable.map((t) => t.id),
        title: primary.title ?? (primary.id === "new_year" ? "Happy New Year!" : `Happy ${titleCase(a.name)}!`),
        tagline: primary.tagline,
      };
      add(occasion.kind === "us" ? us : india, occasion, titleCase(a.name));
    }

    for (const id of usThemesOn(date)) {
      const t = themeById(id);
      if (!t || seen.has(id) || off.has(id) || !groupOk(t.group)) continue;
      seen.add(id);
      add(us, { key: id, kind: t.group === "us" ? "us" : "general", themeIds: [id], title: t.title ?? `Happy ${t.name}!`, tagline: t.tagline }, t.id === "new_year" ? "New Year's Day" : t.name);
    }
    return prefs.calendar === "us" ? [...us, ...india] : [...india, ...us];
  };

  const ordered = [...birthday, ...on(today, false), ...on(addDaysISO(today, 1), true)];
  return ordered.slice(0, MAX_OCCASIONS);
}
