import { X } from "lucide-react";
import { addDaysISO, todayISO } from "@/lib/dates";
import { PRIORITIES, PRIORITY_LABELS, type Priority, type UserDoc } from "@/lib/types";
import { InlineSelect } from "../ui";

export interface TicketFilterState {
  /** "any", "none" (unassigned) or a person's uid. */
  assignee: string;
  /** "any" or a person's uid. */
  owner: string;
  /** "any" or a status name. */
  status: string;
  priority: Priority | "any";
  due: "any" | "overdue" | "week" | "none";
}

export const NO_FILTERS: TicketFilterState = { assignee: "any", owner: "any", status: "any", priority: "any", due: "any" };
export const filtersActive = (f: TicketFilterState) => (Object.keys(NO_FILTERS) as (keyof TicketFilterState)[]).some((k) => f[k] !== NO_FILTERS[k]);

/** What a ticket needs to expose so the filters can judge it. */
export interface Filterable {
  assignees: string[];
  owner: string;
  status: string;
  priority: Priority;
  dueDate: string | null;
  done: boolean;
}

export function matchesFilters(t: Filterable, f: TicketFilterState): boolean {
  if (f.assignee === "none" ? t.assignees.length > 0 : f.assignee !== "any" && !t.assignees.includes(f.assignee)) return false;
  if (f.owner !== "any" && t.owner !== f.owner) return false;
  if (f.status !== "any" && t.status !== f.status) return false;
  if (f.priority !== "any" && t.priority !== f.priority) return false;
  if (f.due === "none") return !t.dueDate;
  if (f.due === "overdue") return !!t.dueDate && !t.done && t.dueDate < todayISO();
  if (f.due === "week") return !!t.dueDate && !t.done && t.dueDate >= todayISO() && t.dueDate <= addDaysISO(todayISO(), 7);
  return true;
}

/** Assigned to, Owner, Status, Priority and Due, all "any" until someone narrows them. */
export function TicketFilters({ value, onChange, people, statuses, meId }: { value: TicketFilterState; onChange: (f: TicketFilterState) => void; people: UserDoc[]; statuses: string[]; meId: string }) {
  const set = <K extends keyof TicketFilterState>(k: K, v: TicketFilterState[K]) => onChange({ ...value, [k]: v });
  const sorted = [...people].filter((p) => p.active).sort((a, b) => (a.uid === meId ? -1 : b.uid === meId ? 1 : a.displayName.localeCompare(b.displayName)));
  const name = (p: UserDoc) => (p.uid === meId ? `${p.displayName} (me)` : p.displayName);
  const label = "text-xs font-medium text-slate-600";
  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1">
        <span className={label}>Assigned to</span>
        <InlineSelect className="w-48" value={value.assignee} onChange={(e) => set("assignee", e.target.value)}>
          <option value="any">All</option>
          <option value="none">Unassigned</option>
          {sorted.map((p) => <option key={p.uid} value={p.uid}>{name(p)}</option>)}
        </InlineSelect>
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Owner</span>
        <InlineSelect className="w-44" value={value.owner} onChange={(e) => set("owner", e.target.value)}>
          <option value="any">All</option>
          {sorted.map((p) => <option key={p.uid} value={p.uid}>{name(p)}</option>)}
        </InlineSelect>
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Status</span>
        <InlineSelect className="w-36" value={value.status} onChange={(e) => set("status", e.target.value)}>
          <option value="any">All</option>
          {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
        </InlineSelect>
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Priority</span>
        <InlineSelect className="w-32" value={value.priority} onChange={(e) => set("priority", e.target.value as TicketFilterState["priority"])}>
          <option value="any">All</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
        </InlineSelect>
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Due</span>
        <InlineSelect className="w-36" value={value.due} onChange={(e) => set("due", e.target.value as TicketFilterState["due"])}>
          <option value="any">Any time</option>
          <option value="overdue">Overdue</option>
          <option value="week">Next 7 days</option>
          <option value="none">No due date</option>
        </InlineSelect>
      </label>
      {filtersActive(value) && (
        <button type="button" onClick={() => onChange(NO_FILTERS)} className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
          <X className="h-4 w-4" aria-hidden />Clear filters
        </button>
      )}
    </div>
  );
}
