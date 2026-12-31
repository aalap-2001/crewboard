import { useEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, ClipboardList, Clock, Plus } from "lucide-react";
import clsx from "clsx";
import { Button } from "../ui";

const dot = "inline-grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white";

/** The Request button: apply for leave, correct a day's attendance, or see requests and decisions. A red count shows what needs a look. */
export function RequestMenu({ count, onNew, onRegularize, onList }: { count: number; onNew: () => void; onRegularize: () => void; onList: () => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const pick = (fn: () => void) => () => { setOpen(false); fn(); };

  return (
    <div ref={wrap} className="relative">
      <Button icon={CalendarClock} aria-haspopup="menu" aria-expanded={open} aria-label={count ? `Request, ${count} need a look` : "Request"} onClick={() => setOpen((o) => !o)}>
        Request
        <ChevronDown className={clsx("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
      </Button>
      {count > 0 && <span className={clsx(dot, "pointer-events-none absolute -right-1.5 -top-1.5 ring-2 ring-white")} aria-hidden>{count > 9 ? "9+" : count}</span>}
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1.5 w-64 overflow-hidden rounded-xl bg-white p-1 shadow-lg ring-1 ring-slate-200 sm:left-auto sm:right-0">
          <button role="menuitem" type="button" onClick={pick(onNew)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100">
            <Plus className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />Apply for leave or WFH
          </button>
          <button role="menuitem" type="button" onClick={pick(onRegularize)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100">
            <Clock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />Regularize attendance
          </button>
          <button role="menuitem" type="button" onClick={pick(onList)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100">
            <ClipboardList className="h-4 w-4 text-slate-500" aria-hidden />
            <span className="flex-1">Requests &amp; decisions</span>
            {count > 0 && <span className={dot}>{count > 9 ? "9+" : count}</span>}
          </button>
        </div>
      )}
    </div>
  );
}
