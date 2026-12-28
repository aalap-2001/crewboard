import { BookOpen, Bug, CheckSquare, Layers, Zap, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { ITEM_TYPE_LABELS, type ItemType } from "@/lib/types";

export const ITEM_TYPE_STYLES: Record<ItemType, { icon: LucideIcon; cls: string }> = {
  epic: { icon: Zap, cls: "bg-violet-100 text-violet-800" },
  feature: { icon: Layers, cls: "bg-sky-100 text-sky-800" },
  task: { icon: CheckSquare, cls: "bg-slate-100 text-slate-700" },
  story: { icon: BookOpen, cls: "bg-emerald-100 text-emerald-800" },
  bug: { icon: Bug, cls: "bg-red-100 text-red-700" },
};

/** A small coloured label with an icon: Epic, Feature, Task, Story or Bug. */
export function TypeBadge({ type, small, className }: { type: ItemType; small?: boolean; className?: string }) {
  const { icon: Icon, cls } = ITEM_TYPE_STYLES[type];
  return (
    <span className={clsx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md font-semibold", small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs", cls, className)}>
      <Icon className={small ? "h-3 w-3" : "h-3.5 w-3.5"} aria-hidden />
      {ITEM_TYPE_LABELS[type]}
    </span>
  );
}
