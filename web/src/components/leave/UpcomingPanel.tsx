import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { BIRTHDAY_LEFT, BIRTHDAY_RIGHT, festivalEmoji } from "@/lib/festivals";
import { watchAnnouncements, upcoming, type UpcomingItem } from "@/lib/announcements";
import { todayISO } from "@/lib/dates";
import type { AnnouncementDoc } from "@/lib/types";

function when(daysAway: number) {
  return daysAway === 0 ? "Today" : daysAway === 1 ? "Tomorrow" : `In ${daysAway} days`;
}

function DateChip({ iso, today }: { iso: string; today: boolean }) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return (
    <span
      className={clsx(
        "grid h-11 w-11 shrink-0 place-items-center rounded-lg text-center leading-none ring-1 ring-inset",
        today ? "bg-brand-600 text-white ring-brand-600" : "bg-white/70 text-slate-700 ring-slate-200"
      )}
    >
      <span>
        <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-80">{date.toLocaleDateString("en-US", { month: "short" })}</span>
        <span className="block text-base font-bold">{d}</span>
      </span>
    </span>
  );
}

/** Birthdays and holidays in the next 30 days, soonest first. Today's are highlighted. */
export function UpcomingPanel({ items, max, empty = "No birthdays or holidays in the next 30 days." }: { items: UpcomingItem[]; max?: number; empty?: string }) {
  const shown = max ? items.slice(0, max) : items;
  if (!shown.length) return <p className="px-4 py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-200/70">
      {shown.map((i) => {
        return (
          <li key={`${i.key}-${i.date}`} className={clsx("flex items-center gap-3 px-4 py-2.5", i.daysAway === 0 && "bg-brand-50/70")}>
            <DateChip iso={i.date} today={i.daysAway === 0} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                <span className="shrink-0 text-base leading-none" aria-hidden>{i.kind === "birthday" ? BIRTHDAY_LEFT : festivalEmoji(i.name)}</span>
                <span className="truncate">{i.kind === "birthday" ? `${i.name}'s birthday` : i.name}</span>
                {i.kind === "birthday" && <span className="shrink-0 text-base leading-none" aria-hidden>{BIRTHDAY_RIGHT}</span>}
                {i.kind === "optional" && <span className="shrink-0 whitespace-nowrap rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">Optional</span>}
              </p>
              {i.note && <p className="truncate text-xs text-slate-500">{i.note}</p>}
            </div>
            <span className={clsx("shrink-0 text-xs font-semibold", i.daysAway === 0 ? "text-brand-700" : "text-slate-500")}>{when(i.daysAway)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The panel for the Boards page: loads the dates itself and stays out of the way when there is nothing coming up. */
export function BoardsUpcoming() {
  const [all, setAll] = useState<AnnouncementDoc[] | null>(null);
  useEffect(() => watchAnnouncements(setAll, () => setAll([])), []);
  const items = useMemo(() => (all ? upcoming(all, todayISO()) : []), [all]);
  if (!items.length) return null;
  return (
    <section aria-label="Upcoming birthdays and holidays" className="surface mb-6 overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-slate-900">Upcoming</h2>
        <Link to="/updates" className="text-sm font-semibold text-brand-700 hover:underline">See all on Home</Link>
      </div>
      <UpcomingPanel items={items} max={3} />
    </section>
  );
}
