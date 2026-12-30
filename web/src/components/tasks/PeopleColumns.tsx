import clsx from "clsx";
import { Avatar } from "@/components/Avatar";
import { firstName } from "@/lib/format";
import type { UserDoc } from "@/lib/types";

// Fixed widths, so the names line up from row to row. Owner is always the last column.
const ASSIGNED = "md:w-36";
const OWNER = "md:w-28";

function Cell({ label, people, empty, className }: { label: string; people: UserDoc[]; empty: string; className: string }) {
  const first = people[0];
  return (
    <span className={clsx("inline-flex min-w-0 shrink-0 items-center gap-1.5 text-xs", className)} title={first ? `${label}: ${people.map((p) => p.displayName).join(", ")}` : `${label}: ${empty}`}>
      {/* On a phone there are no column headings, so each name says what it is. */}
      <span className="text-slate-500 md:sr-only">{label}:</span>
      {first ? (
        <>
          <Avatar name={first.displayName} url={first.avatarUrl} seed={first.uid} size="xs" />
          <span className="truncate font-semibold text-slate-700">{firstName(first.displayName)}{people.length > 1 && ` +${people.length - 1}`}</span>
        </>
      ) : (
        <span className="truncate text-slate-400">{empty}</span>
      )}
    </span>
  );
}

/** "Assigned to" and, at the far right, "Owner", as two separate columns of a ticket row. */
export function PeopleColumns({ assigneeIds, ownerId, usersById }: { assigneeIds: string[]; ownerId: string | null; usersById: Map<string, UserDoc> }) {
  const find = (ids: string[]) => ids.map((id) => usersById.get(id)).filter((u): u is UserDoc => !!u);
  return (
    <span className="flex shrink-0 items-center gap-x-5 md:gap-x-8">
      <Cell label="Assigned to" people={find(assigneeIds)} empty="Unassigned" className={ASSIGNED} />
      <Cell label="Owner" people={find(ownerId ? [ownerId] : [])} empty="No owner" className={OWNER} />
    </span>
  );
}

/** The headings over those two columns. `className` sets the right padding of the rows and from which screen width it shows. */
export function PeopleHeadings({ className }: { className?: string }) {
  return (
    <div className={clsx("items-center justify-end gap-x-8 border-b border-slate-200/70 bg-slate-50/70 py-1.5 text-[11px] font-semibold text-slate-500", className)} aria-hidden>
      <span className="w-36">Assigned to</span>
      <span className="w-28">Owner</span>
    </div>
  );
}
