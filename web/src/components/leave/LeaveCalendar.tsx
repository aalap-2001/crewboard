import { useMemo, useState } from "react";
import clsx from "clsx";
import { Cake, ChevronLeft, ChevronRight } from "lucide-react";
import { todayISO } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { useUsers } from "@/lib/users";
import type { AnnouncementDoc, LeaveDoc } from "@/lib/types";
import { Button } from "../ui";

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A month at a glance: who is on leave, holidays and birthdays. Approved leave is solid; waiting requests are dashed. */
export function LeaveCalendar({ leaves, announcements }: { leaves: LeaveDoc[]; announcements: AnnouncementDoc[] }) {
  const { byId } = useUsers();
  const today = todayISO();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [y, m] = ym.split("-").map(Number);

  const shift = (by: number) => {
    const d = new Date(y, m - 1 + by, 1);
    setYm(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };

  const { cells, perDay } = useMemo(() => {
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // weeks start on Monday
    const count = new Date(y, m, 0).getDate();
    const days = Array.from({ length: count }, (_, i) => `${ym}-${pad(i + 1)}`);
    const cells: (string | null)[] = [...Array(offset).fill(null), ...days];
    while (cells.length % 7) cells.push(null);

    const perDay = new Map<string, { holidays: string[]; birthdays: string[]; away: { name: string; pending: boolean }[] }>();
    for (const iso of days) {
      const day = Number(iso.slice(8));
      perDay.set(iso, {
        holidays: announcements.filter((a) => a.kind === "holiday" && a.date === iso).map((a) => a.name),
        birthdays: announcements.filter((a) => a.kind === "birthday" && a.month === m && a.day === day).map((a) => a.name),
        away: leaves
          .filter((l) => (l.status === "approved" || l.status === "pending") && l.startDate <= iso && iso <= l.endDate)
          .map((l) => ({ name: firstName(byId.get(l.applicantId)?.displayName ?? "Someone"), pending: l.status === "pending" })),
      });
    }
    return { cells, perDay };
  }, [ym, y, m, leaves, announcements, byId]);

  const title = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setYm(today.slice(0, 7))} disabled={ym === today.slice(0, 7)}>Today</Button>
          <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => shift(1)} aria-label="Next month" className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="overflow-x-auto px-2 pb-3">
        <div className="grid min-w-[34rem] grid-cols-7 gap-px overflow-hidden rounded-lg bg-slate-200/80 ring-1 ring-slate-200/80">
          {WEEKDAYS.map((d) => (
            <div key={d} className="bg-slate-50/90 px-2 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">{d}</div>
          ))}
          {cells.map((iso, i) => {
            if (!iso) return <div key={`e${i}`} className="min-h-[4.5rem] bg-slate-50/60" />;
            const info = perDay.get(iso)!;
            const sunday = i % 7 === 6;
            const isToday = iso === today;
            const shown = info.away.slice(0, 2);
            return (
              <div key={iso} className={clsx("min-h-[4.5rem] p-1.5 text-[11px]", sunday ? "bg-slate-100/80" : "bg-white/80", info.holidays.length > 0 && "bg-amber-50/80")}>
                <span className={clsx("mb-1 grid h-5 w-5 place-items-center rounded-full text-xs font-semibold", isToday ? "bg-brand-600 text-white" : "text-slate-600")}>
                  {Number(iso.slice(8))}
                </span>
                <div className="space-y-0.5">
                  {info.holidays.map((h) => (
                    <p key={h} className="truncate font-semibold text-amber-800" title={h}>{h}</p>
                  ))}
                  {info.birthdays.map((b) => (
                    <p key={b} className="flex items-center gap-1 truncate font-medium text-pink-700" title={`${b}'s birthday`}>
                      <Cake className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate">{firstName(b)}</span>
                    </p>
                  ))}
                  {shown.map((a, k) => (
                    <p
                      key={k}
                      className={clsx(
                        "truncate rounded px-1 py-0.5 font-medium",
                        a.pending ? "border border-dashed border-brand-300 text-brand-700" : "bg-brand-100 text-brand-800"
                      )}
                      title={a.pending ? `${a.name} (waiting for approval)` : a.name}
                    >
                      {a.name}
                    </p>
                  ))}
                  {info.away.length > shown.length && (
                    <p className="text-slate-500" title={info.away.map((a) => a.name).join(", ")}>+{info.away.length - shown.length} more</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
