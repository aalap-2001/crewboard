import { useEffect, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { cycleContaining } from "@/lib/attendanceXlsx";
import { formatDate } from "@/lib/dates";
import { askToRegularize, isRegularize } from "@/lib/leave";
import type { LeaveDoc } from "@/lib/types";
import { useUsers } from "@/lib/users";
import { DateButton } from "../DateButton";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, RequiredMark, SelectField } from "../ui";
import { ApproverPicker } from "./ApproverPicker";

const boxCls = "h-10 w-full rounded-lg border-0 bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500";

/** Forgot to check in or out? Ask for that day's hours to be corrected. Approved the same way as leave. */
export function RegularizeModal({ open, onClose, requests, today, day }: { open: boolean; onClose: () => void; requests: LeaveDoc[]; today: string; day: string | null }) {
  const { user } = useSignedIn();
  const { byId } = useUsers();
  const toast = useToast();
  const [approverIds, setApproverIds] = useState<string[]>([]);
  const [date, setDate] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [place, setPlace] = useState<"office" | "home">("office");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setApproverIds([]);
    setDate(day);
    setCheckIn("");
    setCheckOut("");
    setPlace("office");
    setReason("");
    setError(null);
  }, [open, day]);

  // The attendance sheet runs from the 26th to the 25th. Days in a sheet that has closed can't be changed.
  const first = cycleContaining(today).start;
  const isToday = date === today;
  const already = requests.find((l) => isRegularize(l) && l.applicantId === user.uid && l.startDate === date && (l.status === "pending" || l.status === "approved"));

  const submit = async () => {
    setError(null);
    if (!approverIds.length) return setError("Choose at least one person to approve this.");
    if (!date) return setError("Choose the date.");
    if (date > today || date < first) return setError(`Choose a date from ${formatDate(first)} to today.`);
    if (already) return setError(already.status === "pending" ? "You have already asked for this day. It is waiting for approval." : "This day has already been regularized.");
    if (!checkIn) return setError("Add the check-in time.");
    if (!checkOut && !isToday) return setError("Add the check-out time.");
    if (checkOut && checkOut <= checkIn) return setError("The check-out time must be after the check-in time.");
    const now = new Date().toTimeString().slice(0, 5);
    if (isToday && (checkIn > now || checkOut > now)) return setError("That time hasn't come yet today.");
    if (!reason.trim()) return setError("Add a short reason.");
    setBusy(true);
    try {
      await askToRegularize(user.uid, { approverIds, date, checkIn, checkOut, place, reason });
      const names = approverIds.map((id) => byId.get(id)?.displayName.split(" ")[0] ?? "").filter(Boolean);
      toast(`Request sent to ${names.join(", ") || "your approvers"}.`, "success");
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
      title="Regularize attendance"
      description="For a day you forgot to check in or check out. Your attendance changes only when one of the people you choose approves it."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void submit()}>Send request</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <ApproverPicker value={approverIds} onChange={setApproverIds} />
        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">Date<RequiredMark /></span>
          <DateButton label="Date" value={date} min={first} max={today} placeholder="Choose date" onChange={setDate} className={boxCls} />
          <p className="mt-1.5 text-xs text-slate-500">Any day from {formatDate(first)}, when this attendance sheet started, to today.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reg-in" className="mb-1.5 block text-sm font-medium text-slate-700">Check-in<RequiredMark /></label>
            <input id="reg-in" type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={boxCls} />
          </div>
          <div>
            <label htmlFor="reg-out" className="mb-1.5 block text-sm font-medium text-slate-700">Check-out{!isToday && <RequiredMark />}</label>
            <input id="reg-out" type="time" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={boxCls} />
          </div>
        </div>
        {isToday && <p className="-mt-2 text-xs text-slate-500">Still working? Leave check-out empty, and use the Check-In and Check-Out buttons for the rest of the day.</p>}
        <SelectField label="Worked from" required value={place} onChange={(e) => setPlace(e.target.value as "office" | "home")}>
          <option value="office">Office</option>
          <option value="home">Work from home</option>
        </SelectField>
        <div>
          <label htmlFor="reg-reason" className="mb-1.5 block text-sm font-medium text-slate-700">Reason<RequiredMark /></label>
          <textarea
            id="reg-reason"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="A line or two for your approvers"
            className="block w-full resize-y rounded-lg border-0 bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500"
          />
        </div>
      </div>
    </Modal>
  );
}
