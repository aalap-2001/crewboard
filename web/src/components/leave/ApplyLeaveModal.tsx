import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { useSignedIn } from "@/auth/AuthProvider";
import { applyForLeave, formatDays, leaveDays, optionalHolidayTaken } from "@/lib/leave";
import { formatDate } from "@/lib/dates";
import { errorMessage } from "@/lib/api";
import { useUsers } from "@/lib/users";
import { LEAVE_TYPE_LABELS, type AnnouncementDoc, type LeaveDoc, type LeaveType } from "@/lib/types";
import { DateButton } from "../DateButton";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { Avatar } from "../Avatar";
import { Alert, Button, RequiredMark, SelectField, Switch } from "../ui";

const dateCls =
  "h-10 rounded-lg bg-white px-3 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400";

const MAX_APPROVERS = 8;
/** The types people can ask for. Older requests may also be sick or other leave, and those still show as they were. */
const LEAVE_KINDS: LeaveType[] = ["casual", "unpaid"];

/** The request popup: leave, work from home or an optional holiday, dates, half day, reason, and the people who can approve it (any one of them). */
export function ApplyLeaveModal({
  open,
  onClose,
  holidays,
  optionalHolidays,
  leaves,
  today,
}: {
  open: boolean;
  onClose: () => void;
  holidays: Set<string>;
  optionalHolidays: AnnouncementDoc[];
  leaves: LeaveDoc[];
  today: string;
}) {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const toast = useToast();
  const [kind, setKind] = useState<"leave" | "wfh" | "optional">("leave");
  const [type, setType] = useState<LeaveType>("casual");
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [half, setHalf] = useState(false);
  const [optionalId, setOptionalId] = useState("");
  const [approverIds, setApproverIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKind("leave");
    setType("casual");
    setStart(null);
    setEnd(null);
    setHalf(false);
    setOptionalId("");
    setApproverIds([]);
    setReason("");
    setError(null);
  }, [open]);

  // Anyone active except yourself can approve.
  const approvers = useMemo(
    () => (users ?? []).filter((u) => u.active && u.uid !== user.uid).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users, user.uid]
  );
  const wfh = kind === "wfh";
  const optional = kind === "optional";
  // Optional holidays still to come, minus any year in which this person already has theirs (waiting or approved).
  const choices = useMemo(
    () =>
      optionalHolidays
        .filter((a) => a.date >= today && !optionalHolidayTaken(leaves, user.uid, Number(a.date.slice(0, 4))))
        .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)),
    [optionalHolidays, leaves, today, user.uid]
  );
  const thisYearTaken = optionalHolidayTaken(leaves, user.uid, Number(today.slice(0, 4)));
  const chosen = choices.find((a) => a.id === optionalId) ?? null;
  const toggleApprover = (uid: string) =>
    setApproverIds((cur) => (cur.includes(uid) ? cur.filter((x) => x !== uid) : cur.length >= MAX_APPROVERS ? cur : [...cur, uid]));
  const sameDay = !!start && start === end;
  const days = start && end && end >= start ? leaveDays(start, end, sameDay && half, holidays) : null;

  const submit = async () => {
    setError(null);
    if (optional) {
      if (!chosen) return setError("Choose the optional holiday you want to take.");
      if (!approverIds.length) return setError("Choose at least one person to approve this.");
      setBusy(true);
      try {
        await applyForLeave(user.uid, { approverIds, type: "optional", startDate: chosen.date, endDate: chosen.date, halfDay: false, reason });
        const names = approverIds.map((id) => approvers.find((a) => a.uid === id)?.displayName.split(" ")[0] ?? "").filter(Boolean);
        toast(`Optional holiday request sent to ${names.join(", ") || "your approvers"}.`, "success");
        onClose();
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!start || !end) return setError("Choose the first and last day.");
    if (end < start) return setError("The last day can't be before the first day.");
    if (!approverIds.length) return setError("Choose at least one person to approve this.");
    if (!wfh && !reason.trim()) return setError("Add a short reason.");
    setBusy(true);
    try {
      await applyForLeave(user.uid, { approverIds, type: wfh ? "wfh" : type, startDate: start, endDate: end, halfDay: sameDay && half, reason });
      const names = approverIds.map((id) => approvers.find((a) => a.uid === id)?.displayName.split(" ")[0] ?? "").filter(Boolean);
      toast(`${wfh ? "Work from home" : "Leave"} request sent to ${names.join(", ") || "your approvers"}.`, "success");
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
      title="New request"
      description="The people you choose are asked to approve it, and any one of them can say yes. Only you, the people you choose and admins can see this request, the reason and what is decided."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void submit()}>Send request</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div role="radiogroup" aria-label="What are you requesting?" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {([["leave", "Leave"], ["wfh", "Work from home"], ["optional", "Optional holiday"]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={clsx(
                "inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg px-1 text-[13px] font-semibold transition-colors",
                kind === k ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <fieldset>
          <legend className="mb-1.5 flex w-full items-baseline justify-between text-sm font-medium text-slate-700">
            <span>Approvers<RequiredMark /></span>
            <span className="text-xs font-normal text-slate-500">
              {approverIds.length ? `${approverIds.length} chosen` : "Choose one or more"} · any one can approve
            </span>
          </legend>
          <ul className="max-h-44 divide-y divide-slate-200/70 overflow-y-auto rounded-lg bg-white ring-1 ring-inset ring-slate-300">
            {approvers.map((u) => {
              const on = approverIds.includes(u.uid);
              const full = !on && approverIds.length >= MAX_APPROVERS;
              return (
                <li key={u.uid}>
                  <label className={clsx("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50", on && "bg-brand-50/70", full && "cursor-not-allowed opacity-50")}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={full}
                      onChange={() => toggleApprover(u.uid)}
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
        {optional && (
          <div className="space-y-3">
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
              Everyone can take <strong>1 optional holiday a year</strong>. It is separate from your 12 paid leave days. A declined or cancelled request gives it back.
            </p>
            {thisYearTaken && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200">
                Your {today.slice(0, 4)} optional holiday: <strong>{formatDate(thisYearTaken.startDate)}</strong> ({thisYearTaken.status === "approved" ? "approved" : "waiting for approval"}).
              </p>
            )}
            {choices.length ? (
              <SelectField label="Optional holiday" required value={optionalId} onChange={(e) => setOptionalId(e.target.value)}>
                <option value="">Choose one</option>
                {choices.map((a) => (
                  <option key={a.id} value={a.id}>{formatDate(a.date)} · {a.name}</option>
                ))}
              </SelectField>
            ) : (
              <Alert tone="info">{optionalHolidays.some((a) => a.date >= today) ? "You have already used your optional holiday for the year." : "No optional holidays have been added yet. Ask an admin."}</Alert>
            )}
          </div>
        )}
        {!wfh && !optional && (
          <SelectField label="Type of leave" value={type} onChange={(e) => setType(e.target.value as LeaveType)}>
            {LEAVE_KINDS.map((t) => (
              <option key={t} value={t}>{LEAVE_TYPE_LABELS[t]}</option>
            ))}
          </SelectField>
        )}
        {!optional && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">First day<RequiredMark /></span>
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
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Last day<RequiredMark /></span>
            <DateButton label="Last day" value={end} min={start ?? undefined} placeholder="Choose date" onChange={setEnd} className={dateCls} />
          </div>
        </div>
        )}
        {!optional && (
        <div className={clsx("-my-2", !sameDay && "opacity-60")}>
          <Switch
            checked={sameDay && half}
            onChange={setHalf}
            disabled={!sameDay}
            label="Half day"
            description={sameDay ? "Counts as half a day." : "Available when the first and last day are the same."}
          />
        </div>
        )}
        {!optional && days !== null && (
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
            {days > 0 ? <><strong>{formatDays(days)}</strong> {wfh ? "working from home" : "of leave"}</> : "No working days in this range"}
            <span className="text-brand-700/80"> (Sundays and holidays aren't counted)</span>
          </p>
        )}
        <div>
          <label htmlFor="leave-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
            Reason{!wfh && !optional && <RequiredMark />}
          </label>
          <textarea
            id="leave-reason"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={wfh || optional ? "Anything your approvers should know" : "A line or two for your approvers"}
            className="block w-full resize-y rounded-lg border-0 bg-white px-3 py-2.5 text-sm text-slate-900 ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500"
          />
        </div>
      </div>
    </Modal>
  );
}
