/** Shared shapes for the celebration banner. Nothing here talks to Firebase, so it can be tested on its own. */

export type CalendarChoice = "india" | "us" | "both";
export type ThemeGroup = "india" | "us" | "birthday" | "general";
export type Particle = "petal" | "leaf" | "snow" | "spark" | "confetti" | "dot" | "ember" | "star" | "rain" | "bubble";

export interface Region {
  id: string;
  label: string;
}

/** Parts of India. A festival with no region is celebrated everywhere. */
export const REGIONS: Region[] = [
  { id: "ap_ts", label: "Andhra Pradesh and Telangana" },
  { id: "tn", label: "Tamil Nadu" },
  { id: "kl", label: "Kerala" },
  { id: "ka", label: "Karnataka" },
  { id: "mh", label: "Maharashtra" },
  { id: "gj", label: "Gujarat" },
  { id: "wb_od", label: "West Bengal and Odisha" },
  { id: "bh_up", label: "Bihar and Uttar Pradesh" },
  { id: "north", label: "Punjab, Rajasthan and the North" },
  { id: "as_ne", label: "Assam and the North East" },
];

export interface Theme {
  id: string;
  /** Name shown in the admin lists. */
  name: string;
  group: ThemeGroup;
  /** Empty: celebrated everywhere. Otherwise only where one of these regions is switched on. */
  regions: string[];
  /** Other names and spellings that should show this look. */
  aliases: string[];
  /** Banner gradient (from, to) and the accent colours the falling pieces use. */
  colors: string[];
  /** Dark text for light banners, light text for dark ones. */
  ink: "light" | "dark";
  /** Pictures from the motif library, most important first. */
  motifs: string[];
  particle: Particle;
  /** A quiet, respectful design: no bouncing, few pieces. */
  solemn?: boolean;
  tagline: string;
  /** Fixed heading, for the few that are not "Happy …!". */
  title?: string;
}

export interface CelebrationPerson {
  calendar?: CalendarChoice;
  /** "default" (or missing) follows the company setting. */
  region?: string;
  /** "" (or missing) follows the company time zone. */
  timezone?: string;
}

export interface CelebrationSettings {
  enabled: boolean;
  birthdays: boolean;
  calendars: { india: boolean; us: boolean };
  /** Region ids, or ["all"]. */
  regions: string[];
  durationSec: number;
  timezone: string;
  /** Theme ids switched off one by one. */
  disabledThemes: string[];
  /** Festival name (spelling-proof key) to the theme an admin picked for it. */
  lookOverrides: Record<string, string>;
  people: Record<string, CelebrationPerson>;
}

export const DEFAULT_SETTINGS: CelebrationSettings = {
  enabled: true,
  birthdays: true,
  calendars: { india: true, us: true },
  regions: ["all"],
  durationSec: 10,
  timezone: "Asia/Kolkata",
  disabledThemes: [],
  lookOverrides: {},
  people: {},
};

export interface Occasion {
  /** Stable key, used to avoid showing the same thing twice. */
  key: string;
  kind: "birthday" | "india" | "us" | "general";
  /** One or more looks; the first is the main one. */
  themeIds: string[];
  title: string;
  tagline: string;
  /** It is tomorrow: the celebration starts the day before, for people who won't be in on the day. */
  eve?: boolean;
}
