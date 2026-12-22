/** Today's calendar date in the viewer's time zone, as YYYY-MM-DD. */
export function todayISO(): string {
  return new Date().toLocaleDateString("en-CA");
}

function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** One date style everywhere in OneDesk: "Dec 2, 2026". */
export function formatDate(iso: string): string {
  return parse(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export const formatDue = formatDate;

export type DueState = "overdue" | "today" | "soon" | "later" | "none";

export function dueState(iso: string | null, done: boolean): DueState {
  if (!iso || done) return "none";
  const today = todayISO();
  if (iso < today) return "overdue";
  if (iso === today) return "today";
  const diffDays = (parse(iso).getTime() - parse(today).getTime()) / 86_400_000;
  return diffDays <= 2 ? "soon" : "later";
}

/** Due-date colour: red once the date has passed, orange from 2 days before, green otherwise (and once done). */
export type DueTone = "green" | "orange" | "red";

export function dueTone(iso: string | null, done: boolean): DueTone | null {
  if (!iso) return null;
  if (done) return "green";
  const s = dueState(iso, false);
  return s === "overdue" ? "red" : s === "today" || s === "soon" ? "orange" : "green";
}

export function addDaysISO(iso: string, days: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("en-CA");
}

export type DueGroup = "overdue" | "today" | "tomorrow" | "week" | "later" | "none";

export const DUE_GROUP_LABELS: Record<DueGroup, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  week: "Next 7 days",
  later: "Later",
  none: "No due date",
};

export function dueGroup(iso: string | null): DueGroup {
  if (!iso) return "none";
  const today = todayISO();
  if (iso < today) return "overdue";
  if (iso === today) return "today";
  if (iso === addDaysISO(today, 1)) return "tomorrow";
  if (iso <= addDaysISO(today, 7)) return "week";
  return "later";
}

/** The working day resets at 9:15 AM: before that, it is still yesterday's day. YYYY-MM-DD in the viewer's time zone. */
export function workdayISO(now: number = Date.now()): string {
  return new Date(now - (9 * 60 + 15) * 60000).toLocaleDateString("en-CA");
}
