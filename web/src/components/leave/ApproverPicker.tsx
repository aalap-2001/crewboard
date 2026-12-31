import { useMemo } from "react";
import clsx from "clsx";
import { useSignedIn } from "@/auth/AuthProvider";
import { useUsers } from "@/lib/users";
import { Avatar } from "../Avatar";
import { RequiredMark } from "../ui";

const MAX_APPROVERS = 8;

/** Who should approve this: anyone active except yourself. Any one of the people chosen can decide. */
export function ApproverPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const approvers = useMemo(
    () => (users ?? []).filter((u) => u.active && u.uid !== user.uid).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users, user.uid]
  );
  return (
    <fieldset>
      <legend className="mb-1.5 flex w-full items-baseline justify-between gap-3 text-sm font-medium text-slate-700">
        <span className="shrink-0">Approvers<RequiredMark /></span>
        <span className="text-right text-xs font-normal text-slate-500">
          {value.length ? `${value.length} chosen` : "Choose one or more"} · any one can approve
        </span>
      </legend>
      <ul className="max-h-44 divide-y divide-slate-200/70 overflow-y-auto rounded-lg bg-white ring-1 ring-inset ring-slate-300">
        {approvers.map((u) => {
          const on = value.includes(u.uid);
          const full = !on && value.length >= MAX_APPROVERS;
          return (
            <li key={u.uid}>
              <label className={clsx("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50", on && "bg-brand-50/70", full && "cursor-not-allowed opacity-50")}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={full}
                  onChange={() => onChange(on ? value.filter((x) => x !== u.uid) : [...value, u.uid])}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 accent-brand-600 focus:ring-brand-500"
                />
                <Avatar name={u.displayName} url={u.avatarUrl} seed={u.uid} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{u.displayName}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
