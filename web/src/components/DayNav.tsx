import { ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";
import { addDaysISO, formatDate } from "@/lib/dates";
import { DateButton } from "@/components/DateButton";

/** Previous day, a calendar to jump to any day, and next day (not past `max`, which is today's working day). */
export function DayNav({ value, max, onChange, label = "Day" }: { value: string; max: string; onChange: (iso: string) => void; label?: string }) {
  const name = value === max ? "Today" : value === addDaysISO(max, -1) ? "Yesterday" : formatDate(value);
  const arrow = "grid h-8 w-8 place-items-center rounded-lg text-slate-600 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-1 rounded-xl bg-white px-1 py-1 shadow-sm ring-1 ring-slate-200">
      <button type="button" className={arrow} aria-label="Previous day" onClick={() => onChange(addDaysISO(value, -1))}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </button>
      <DateButton
        value={value}
        max={max}
        label={label}
        onChange={(iso) => iso && onChange(iso > max ? max : iso)}
        className={clsx("h-8 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500")}
      >
        <span className="min-w-[4.5rem] text-center">{name}</span>
      </DateButton>
      <button type="button" className={arrow} aria-label="Next day" disabled={value >= max} onClick={() => onChange(addDaysISO(value, 1))}>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
