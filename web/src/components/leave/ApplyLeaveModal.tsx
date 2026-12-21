import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { useSignedIn } from "@/auth/AuthProvider";
import { applyForLeave, formatDays, leaveDays } from "@/lib/leave";
import { errorMessage } from "@/lib/api";
import { useUsers } from "@/lib/users";
import { LEAVE_TYPES, LEAVE_TYPE_LABELS, type LeaveType } from "@/lib/types";
import { DateButton } from "../DateButton";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, SelectField, Switch } from "../ui";

const dateCls =
  "h-10 rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400";

/** The leave popup: type, dates, half day, reason, and the person who has to approve it. */
export function ApplyLeaveModal({ open, onClose, holidays }: { open: boolean; onClose: () => void; holidays: Set<string> }) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const toast = useToast();
  const [type, setType] = useState<LeaveType>("casual");
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [half, setHalf] = useState(false);
  const [approverId, setApproverId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType("casual");
    setStart(null);
    setEnd(null);
    setHalf(false);
    setApproverId("");
    setReason("");
    setError(null);
  }, [open]);

  // Anyone active except yourself can approve.
  const approvers = useMemo(
    () => (users ?? []).filter((u) => u.active && u.uid !== user.uid).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users, user.uid]
  );
  const sameDay = !!start && start === end;
  const days = start && end && end >= start ? leaveDays(start, end, sameDay && half, holidays) : null;

  const submit = async () => {
    setError(null);
    if (!start || !end) return setError("Choose the first and last day.");
    if (end < start) return setError("The last day can't be before the first day.");
    if (!approverId) return setError("Choose who should approve this leave.");
    if (!reason.trim()) return setError("Add a short reason.");
    setBusy(true);
    try {
      await applyForLeave(user.uid, { approverId, type, startDate: start, endDate: end, halfDay: sameDay && half, reason });
      toast(`Leave request sent to ${approvers.find((a) => a.uid === approverId)?.displayName ?? "your approver"}.`, "success");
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
      title="Apply for leave"
      description="The person you choose is asked to approve it. Everyone can see who is on leave and when; only you, your approver and admins see the reason."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void submit()}>Send request</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <SelectField label="Approver" value={approverId} onChange={(e) => setApproverId(e.target.value)} hint="Who needs to say yes to this request.">
          <option value="">Choose a person…</option>
          {approvers.map((u) => (
            <option key={u.uid} value={u.uid}>{u.displayName}</option>
          ))}
        </SelectField>
        <SelectField label="Type of leave" value={type} onChange={(e) => setType(e.target.value as LeaveType)}>
          {LEAVE_TYPES.map((t) => (
            <option key={t} value={t}>{LEAVE_TYPE_LABELS[t]}</option>
          ))}
        </SelectField>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">First day</span>
            <DateButton
              label="First day"
              value={start}
              placeholder="Choose date"
              onChange={(v) => {
                setStart(v);
                if (v && (!end || end < v)) setEnd(v);
              }}
              className={dateCls}
            />
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Last day</span>
            <DateButton label="Last day" value={end} min={start ?? undefined} placeholder="Choose date" onChange={setEnd} className={dateCls} />
          </div>
        </div>
        <div className={clsx("-my-2", !sameDay && "opacity-60")}>
          <Switch
            checked={sameDay && half}
            onChange={setHalf}
            disabled={!sameDay}
            label="Half day"
            description={sameDay ? "Counts as half a day." : "Available when the first and last day are the same."}
          />
        </div>
        {days !== null && (
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
            {days > 0 ? <><strong>{formatDays(days)}</strong> of leave</> : "No working days in this range"}
            <span className="text-brand-700/80"> (Sundays and holidays aren't counted)</span>
          </p>
        )}
        <div>
          <label htmlFor="leave-reason" className="mb-1.5 block text-sm font-medium text-slate-700">Reason</label>
          <textarea
            id="leave-reason"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="A line or two for your approver"
            className="block w-full resize-y rounded-lg border-0 bg-white px-3 py-2.5 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500"
          />
        </div>
      </div>
    </Modal>
  );
}
