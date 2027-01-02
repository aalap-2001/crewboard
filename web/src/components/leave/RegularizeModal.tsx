import { useEffect, useMemo, useState } from "react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { cycleContaining } from "@/lib/attendanceXlsx";
import { formatDate } from "@/lib/dates";
import { askToRegularize, daysExpected, isRegularize } from "@/lib/leave";
import { daysCheckedIn } from "@/lib/punches";
import type { LeaveDoc } from "@/lib/types";
import { useUsers } from "@/lib/users";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Alert, Button, RequiredMark, SelectField, Spinner } from "../ui";
import { ApproverPicker } from "./ApproverPicker";

const boxCls = "h-10 w-full rounded-lg border-0 bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500";

const weekday = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });

/**
 * Forgot to check in? Ask for that day's hours to be added. Approved the same way as leave. Only the days that were missed can
 * be chosen: the working days of this attendance sheet with no check-in, without Sundays, holidays and leave.
 */
export function RegularizeModal({ open, onClose, requests: loaded, holidays, today, day }: { open: boolean; onClose: () => void; /** null while leave and holidays are still loading */ requests: LeaveDoc[] | null; holidays: Set<string>; today: string; day: string | null }) {
  const { user, profile } = useSignedIn();
  const requests = useMemo(() => loaded ?? [], [loaded]);
  const ready = loaded !== null;
  const { byId } = useUsers();
  const toast = useToast();
  const [approverIds, setApproverIds] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [place, setPlace] = useState<"office" | "home">("office");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setApproverIds([]);
    setDate("");
    setCheckIn("");
    setCheckOut("");
    setPlace("office");
    setReason("");
    setError(null);
  }, [open]);

  // The attendance sheet runs from the 26th to the 25th. Days in a sheet that has closed can't be changed.
  // Nobody can forget to check in before they had an account.
  const cycle = cycleContaining(today);
  const joined = profile.createdAt?.toDate().toLocaleDateString("en-CA") ?? "";
  const first = joined > cycle.start ? joined : cycle.start;
  const expected = useMemo(
    () => daysExpected(user.uid, cycle.dates.filter((d) => d >= first && d <= today), holidays, requests),
    [user.uid, cycle.start, first, today, holidays, requests] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const waiting = requests.filter((l) => isRegularize(l) && l.applicantId === user.uid && l.status === "pending");

  const [missed, setMissed] = useState<string[] | null>(null);
  const expectedKey = expected.join();
  useEffect(() => {
    if (!open || !ready) return;
    let on = true;
    setMissed(null);
    daysCheckedIn(user.uid, expected)
      .then((seen) => on && setMissed(expected.filter((d) => !seen.has(d)).reverse()))
      .catch((e) => { if (on) { setMissed([]); setError(errorMessage(e)); } });
    return () => { on = false; };
  }, [open, ready, user.uid, expectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (d: string) => {
    setDate(d);
    // An approved day of work from home was most likely worked from home.
    setPlace(requests.some((l) => l.applicantId === user.uid && l.type === "wfh" && l.status === "approved" && l.startDate <= d && d <= l.endDate) ? "home" : "office");
  };
  // Opened from "Forgot to check in?", or only one day was missed: it is chosen already.
  useEffect(() => {
    if (!missed) return;
    if (day && missed.includes(day)) choose(day);
    else if (missed.length === 1) choose(missed[0]);
  }, [missed]); // eslint-disable-line react-hooks/exhaustive-deps

  const isToday = date === today;
  const waitingNote = waiting.length > 0 && (
    <p className="mt-1.5 text-xs text-slate-500">Already sent, waiting for approval: {waiting.map((l) => formatDate(l.startDate)).join("; ")}.</p>
  );

  const submit = async () => {
    setError(null);
    if (!approverIds.length) return setError("Choose at least one person to approve this.");
    if (!missed?.includes(date)) return setError("Choose the date.");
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
      description="For a day you forgot to check in. Your attendance changes only when one of the people you choose approves it."
      footer={
        missed?.length ? (
          <>
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button loading={busy} onClick={() => void submit()}>Send request</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Close</Button>
        )
      }
    >
      {!missed ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : !missed.length ? (
        <div className="space-y-4">
          {error ? (
            <Alert>{error}</Alert>
          ) : (
            <Alert tone="success">Nothing to regularize. There are no {waiting.length ? "other " : ""}missed check-ins since {formatDate(first)}.</Alert>
          )}
          {waitingNote}
        </div>
      ) : (
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <ApproverPicker value={approverIds} onChange={setApproverIds} />
        <div>
          <SelectField label="Date you forgot to check in" required value={date} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a date</option>
            {missed.map((d) => <option key={d} value={d}>{`${weekday(d)}, ${formatDate(d)}${d === today ? " (today)" : ""}`}</option>)}
          </SelectField>
          <p className="mt-1.5 text-xs text-slate-500">Only working days without a check-in, since {formatDate(first)}. Sundays, holidays and leave are left out.</p>
          {waitingNote}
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
      )}
    </Modal>
  );
}
