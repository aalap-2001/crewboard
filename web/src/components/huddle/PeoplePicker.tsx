import { useMemo, useState } from "react";
import clsx from "clsx";
import { Search } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { UserDoc } from "@/lib/types";

/** A searchable list of active teammates with checkboxes (many) or a click (one). */
export function PeoplePicker({
  people,
  selected,
  onToggle,
  locked = [],
  single,
  className,
}: {
  people: UserDoc[];
  selected: string[];
  onToggle: (uid: string) => void;
  /** People who are always in and can't be unticked (for example the person creating the event). */
  locked?: string[];
  /** One click picks a person (a new direct message) instead of ticking boxes. */
  single?: boolean;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return people.filter((p) => !s || p.displayName.toLowerCase().includes(s) || p.email.toLowerCase().includes(s));
  }, [people, q]);
  return (
    <div className={className}>
      <div className="relative">
        <label htmlFor="people-search" className="sr-only">Search people</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          id="people-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name"
          className="block h-9 w-full rounded-lg border-0 bg-white pl-9 pr-3 text-sm ring-1 ring-inset ring-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      </div>
      <ul className="mt-2 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg ring-1 ring-slate-200">
        {shown.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-500">No one matches.</li>}
        {shown.map((p) => {
          const on = selected.includes(p.uid) || locked.includes(p.uid);
          return (
            <li key={p.uid}>
              <button
                type="button"
                disabled={locked.includes(p.uid)}
                onClick={() => onToggle(p.uid)}
                aria-pressed={single ? undefined : on}
                className={clsx("flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-transparent", on && !single && "bg-brand-50/60")}
              >
                {!single && (
                  <span aria-hidden className={clsx("grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] font-bold", on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-transparent")}>✓</span>
                )}
                <Avatar name={p.displayName} url={p.avatarUrl} seed={p.uid} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{p.displayName}</span>
                  <span className="block truncate text-xs text-slate-500">{p.department || p.email}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
