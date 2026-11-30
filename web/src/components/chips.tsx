import clsx from "clsx";
import { AlertCircle, CalendarDays, ChevronDown, ChevronUp, ChevronsUp, Equal } from "lucide-react";
import { dueTone, formatDue, type DueTone } from "@/lib/dates";
import type { BoardLabel, LabelColor, Priority } from "@/lib/types";
import { PRIORITY_LABELS } from "@/lib/types";

// Full class strings so Tailwind keeps them.
export const LABEL_CLASSES: Record<LabelColor, { chip: string; dot: string }> = {
  slate: { chip: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200", dot: "bg-slate-500" },
  red: { chip: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200", dot: "bg-red-500" },
  orange: { chip: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200", dot: "bg-orange-500" },
  amber: { chip: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200", dot: "bg-amber-500" },
  yellow: { chip: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-200", dot: "bg-yellow-500" },
  lime: { chip: "bg-lime-100 text-lime-800 dark:bg-lime-950 dark:text-lime-200", dot: "bg-lime-500" },
  green: { chip: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200", dot: "bg-green-500" },
  emerald: { chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200", dot: "bg-emerald-500" },
  teal: { chip: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200", dot: "bg-teal-500" },
  cyan: { chip: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200", dot: "bg-cyan-500" },
  sky: { chip: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200", dot: "bg-sky-500" },
  blue: { chip: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200", dot: "bg-blue-500" },
  indigo: { chip: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200", dot: "bg-indigo-500" },
  violet: { chip: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200", dot: "bg-violet-500" },
  purple: { chip: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200", dot: "bg-purple-500" },
  pink: { chip: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200", dot: "bg-pink-500" },
};

export const DUE_TONE_CLASSES: Record<DueTone, string> = {
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  orange: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
  red: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
};

/** Column background tints (full strings so Tailwind keeps them). */
export const COLUMN_CLASSES: Record<LabelColor, string> = {
  slate: "bg-slate-100 dark:bg-slate-900/60",
  red: "bg-red-100 dark:bg-red-950/50",
  orange: "bg-orange-100 dark:bg-orange-950/50",
  amber: "bg-amber-100 dark:bg-amber-950/50",
  yellow: "bg-yellow-100 dark:bg-yellow-950/50",
  lime: "bg-lime-100 dark:bg-lime-950/50",
  green: "bg-green-100 dark:bg-green-950/50",
  emerald: "bg-emerald-100 dark:bg-emerald-950/50",
  teal: "bg-teal-100 dark:bg-teal-950/50",
  cyan: "bg-cyan-100 dark:bg-cyan-950/50",
  sky: "bg-sky-100 dark:bg-sky-950/50",
  blue: "bg-blue-100 dark:bg-blue-950/50",
  indigo: "bg-indigo-100 dark:bg-indigo-950/50",
  violet: "bg-violet-100 dark:bg-violet-950/50",
  purple: "bg-purple-100 dark:bg-purple-950/50",
  pink: "bg-pink-100 dark:bg-pink-950/50",
};

export function LabelChip({ label, small }: { label: BoardLabel; small?: boolean }) {
  const c = LABEL_CLASSES[label.color] ?? LABEL_CLASSES.slate;
  return (
    <span className={clsx("inline-flex max-w-full items-center gap-1.5 truncate rounded-md font-semibold", c.chip, small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs")}>
      <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", c.dot)} aria-hidden />
      <span className="truncate">{label.name}</span>
    </span>
  );
}

const PRIORITY_STYLE: Record<Priority, { icon: typeof Equal; cls: string }> = {
  low: { icon: ChevronDown, cls: "text-slate-500 dark:text-slate-400" },
  medium: { icon: Equal, cls: "text-sky-600 dark:text-sky-400" },
  high: { icon: ChevronUp, cls: "text-amber-600 dark:text-amber-400" },
  urgent: { icon: ChevronsUp, cls: "text-red-600 dark:text-red-400" },
};

export function PriorityIcon({ priority, withLabel }: { priority: Priority; withLabel?: boolean }) {
  const { icon: Icon, cls } = PRIORITY_STYLE[priority];
  return (
    <span className={clsx("inline-flex items-center gap-1 text-xs font-semibold", cls)} title={`${PRIORITY_LABELS[priority]} priority`}>
      <Icon className="h-4 w-4" aria-hidden />
      {withLabel ? PRIORITY_LABELS[priority] : <span className="sr-only">{PRIORITY_LABELS[priority]} priority</span>}
    </span>
  );
}

export function DueChip({ dueDate, done }: { dueDate: string | null; done: boolean }) {
  if (!dueDate) return <span className="text-xs text-slate-400">—</span>;
  const tone = dueTone(dueDate, done) ?? "green";
  return (
    <span className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold", DUE_TONE_CLASSES[tone])}>
      {tone === "red" ? <AlertCircle className="h-3.5 w-3.5" aria-hidden /> : <CalendarDays className="h-3.5 w-3.5" aria-hidden />}
      {tone === "red" ? "Overdue · " : ""}
      {formatDue(dueDate)}
    </span>
  );
}
