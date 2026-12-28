import { useMemo, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { setUserDesignation } from "@/lib/firestore";
import type { UserDoc } from "@/lib/types";
import { useToast } from "@/components/Toast";
import { Button, InlineSelect } from "@/components/ui";

/** The team's designations, as given by the admin. Matched to people by name; an admin confirms before anything is saved. */
const TEAM: { name: string; designation: string }[] = [
  { name: "Suresh", designation: "Technology Team Head" },
  { name: "Tushar", designation: "Growth Engineering Head" },
  { name: "Dev Aadarsh", designation: "Sr. Product Manager" },
  { name: "Aalap Harathi", designation: "Management & Growth Hacker" },
  { name: "Vishal Kumar", designation: "Platform Engineer" },
  { name: "Adarsh Singh", designation: "AI Engineer" },
  { name: "Kapil Suara", designation: "AI Engineer" },
  { name: "Nishith Gupta", designation: "AI Engineer" },
  { name: "Piyush Bansal", designation: "AI Engineer" },
  { name: "Pranavi Sree", designation: "AI Engineer" },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

/** Best guess: the same full name, otherwise the only person whose name starts with the same first name. */
function guess(name: string, users: UserDoc[]): string {
  const n = norm(name);
  const exact = users.find((u) => norm(u.displayName) === n);
  if (exact) return exact.uid;
  const first = n.split(" ")[0];
  const same = users.filter((u) => norm(u.displayName).split(" ")[0] === first);
  return same.length === 1 ? same[0].uid : "";
}

export function DesignationSeed({ users }: { users: UserDoc[] }) {
  const toast = useToast();
  const active = useMemo(() => users.filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName)), [users]);
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const rows = TEAM.map((t) => {
    const uid = picks[t.name] ?? guess(t.name, active);
    return { ...t, uid, person: active.find((u) => u.uid === uid) };
  });
  // Only offer this while at least one of them is still missing their designation.
  const pending = rows.filter((r) => r.person && (r.person.designation ?? "") !== r.designation);
  if (!open && pending.length === 0) return null;

  const apply = async () => {
    setBusy(true);
    try {
      for (const r of pending) await setUserDesignation(r.uid, r.designation);
      toast(`Designations saved for ${pending.length} ${pending.length === 1 ? "person" : "people"}`, "success");
      setOpen(false);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3 text-sm ring-1 ring-brand-200">
        <span className="flex items-center gap-2 text-brand-900"><BadgeCheck className="h-4 w-4" aria-hidden />Fill in the team's designations. You check each match before anything is saved.</span>
        <Button size="sm" onClick={() => setOpen(true)}>Review designations</Button>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <p className="text-sm font-semibold text-slate-900">Designations to save</p>
      <p className="mt-0.5 text-xs text-slate-500">Each row is matched to a person by name. Change the person if the match is wrong, or leave it empty to skip that row.</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.name} className="grid items-center gap-2 py-2 sm:grid-cols-[1fr_1fr_auto]">
            <span className="text-sm text-slate-800"><strong className="font-semibold">{r.name}</strong><span className="block text-xs text-slate-500">{r.designation}</span></span>
            <InlineSelect aria-label={`Person for ${r.name}`} value={r.uid} onChange={(e) => setPicks({ ...picks, [r.name]: e.target.value })}>
              <option value="">Skip</option>
              {active.map((u) => <option key={u.uid} value={u.uid}>{u.displayName}</option>)}
            </InlineSelect>
            <span className="text-xs text-slate-500">{r.person ? ((r.person.designation ?? "") === r.designation ? "Already set" : "Will be saved") : "No match"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Close</Button>
        <Button loading={busy} disabled={pending.length === 0} onClick={() => void apply()}>Save {pending.length} {pending.length === 1 ? "designation" : "designations"}</Button>
      </div>
    </div>
  );
}
