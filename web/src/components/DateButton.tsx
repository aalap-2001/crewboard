import { useRef, type ReactNode } from "react";
import clsx from "clsx";
import { CalendarDays } from "lucide-react";
import { formatDate } from "@/lib/dates";

/**
 * A date picker that always shows dates as "Dec 2, 2026" (the browser's own date box uses
 * the computer's regional format, e.g. 02/12/2026). Clicking opens the normal calendar.
 */
export function DateButton({
  value,
  onChange,
  max,
  min,
  placeholder = "Set date",
  label,
  className,
  wrapperClassName,
  children,
}: {
  value: string | null;
  onChange: (iso: string | null) => void;
  max?: string;
  min?: string;
  placeholder?: string;
  label: string;
  className?: string;
  /** Classes for the outer box, for example "flex-1 min-w-0" to fill a row. */
  wrapperClassName?: string;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const open = () => {
    const el = input.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  };
  return (
    <span className={clsx("relative inline-flex", wrapperClassName)}>
      <button
        type="button"
        onClick={open}
        aria-label={`${label}: ${value ? formatDate(value) : "not set"}. Change`}
        className={clsx("inline-flex min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap", className)}
      >
        <CalendarDays className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
        {children ?? <span className="min-w-0 truncate">{value ? formatDate(value) : <span className="font-normal text-slate-400">{placeholder}</span>}</span>}
      </button>
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={value ?? ""}
        max={max}
        min={min}
        onChange={(e) => onChange(e.target.value || null)}
        className="pointer-events-none absolute bottom-0 left-0 h-0 w-0 opacity-0"
      />
    </span>
  );
}
