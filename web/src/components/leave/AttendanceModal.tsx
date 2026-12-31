import { useEffect, useMemo, useState } from "react";
import { downloadAttendance, recentCycles, cycleLabel } from "@/lib/attendance";
import { errorMessage } from "@/lib/api";
import { useUsers } from "@/lib/users";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Avatar } from "../Avatar";
import { Alert, Button, InlineSelect } from "../ui";

/** Admin only: pick a payroll cycle (26th to 25th) and the people to include, then download the company attendance sheet. */
export function AttendanceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { users } = useUsers();
  const toast = useToast();
  const cycles = useMemo(() => recentCycles(12), []);
  const people = useMemo(() => (users ?? []).filter((u) => u.active).sort((a, b) => a.displayName.localeCompare(b.displayName)), [users]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setPicked(new Set(people.map((p) => p.uid)));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (uid: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });

  const go = async () => {
    const chosen = people.filter((p) => picked.has(p.uid));
    if (chosen.length === 0) return setError("Pick at least one person.");
    setBusy(true);
    setError(null);
    try {
      await downloadAttendance(cycles[index], chosen);
      toast("Attendance sheet downloaded", "success");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Download attendance"
      description="One sheet per person plus the Master Sheet, in the company format. Days with no check-in and no approved leave are left blank for you to mark."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void go()}>Download</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Payroll cycle</span>
          <InlineSelect aria-label="Payroll cycle" value={String(index)} onChange={(e) => setIndex(Number(e.target.value))}>
            {cycles.map((c, i) => (
              <option key={c.start} value={i}>{cycleLabel(c)}{i === 0 ? " (current)" : ""}</option>
            ))}
          </InlineSelect>
        </label>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">People ({picked.size} of {people.length})</span>
            <span className="flex gap-3 text-xs font-medium text-brand-700">
              <button type="button" onClick={() => setPicked(new Set(people.map((p) => p.uid)))}>Select all</button>
              <button type="button" onClick={() => setPicked(new Set())}>Clear</button>
            </span>
          </div>
          <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-inset ring-slate-200">
            {people.map((p) => (
              <li key={p.uid}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                  <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={picked.has(p.uid)} onChange={() => toggle(p.uid)} />
                  <Avatar name={p.displayName} url={p.avatarUrl} seed={p.uid} className="h-6 w-6" />
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{p.displayName}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
