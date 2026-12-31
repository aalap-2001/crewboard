import { useEffect, useState } from "react";
import clsx from "clsx";
import { Check, X } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/api";
import { todayISO } from "@/lib/dates";
import { relativeTime } from "@/lib/format";
import { approversOf, askToCancelLeave, cancelApprovedLeave, decideLeave, formatDays, formatRange, isRegularize, leaveDays, requestName, watchLeaveDetails, withdrawLeave, workedHours } from "@/lib/leave";
import { useUsers } from "@/lib/users";
import { LEAVE_STATUS_LABELS, type LeaveDetails, type LeaveDoc, type LeaveStatus } from "@/lib/types";
import { Avatar } from "../Avatar";
import { useToast } from "../Toast";
import { Button } from "../ui";

const STATUS_CLS: Record<LeaveStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
  cancelled: "bg-slate-200 text-slate-600",
};

export function StatusChip({ status }: { status: LeaveStatus }) {
  return <span className={clsx("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold", STATUS_CLS[status])}>{LEAVE_STATUS_LABELS[status]}</span>;
}

/** One leave request: who, which days, who approves, what was decided, and the buttons that person is allowed to use. */
export function LeaveRow({ leave, holidays, actions = true }: { leave: LeaveDoc; holidays: Set<string>; actions?: boolean }) {
  const { user, role } = useSignedIn();
  const { byId } = useUsers();
  const toast = useToast();
  const applicant = byId.get(leave.applicantId);
  const approverIds = approversOf(leave);
  const decider = byId.get(leave.decidedBy ?? leave.approverId);
  const isApplicant = leave.applicantId === user.uid;
  const isApprover = approverIds.includes(user.uid);
  const wasDecidedByMe = (leave.decidedBy ?? leave.approverId) === user.uid;
  const approverNames = approverIds.map((id) => (id === user.uid ? "You" : byId.get(id)?.displayName ?? "Former teammate"));
  const canSeeDetails = isApplicant || isApprover || role === "admin";

  const [details, setDetails] = useState<LeaveDetails | null>(null);
  const [deciding, setDeciding] = useState<"approved" | "declined" | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canSeeDetails) return;
    return watchLeaveDetails(leave.id, setDetails, () => setDetails(null));
  }, [leave.id, canSeeDetails]);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done, "success");
      setDeciding(null);
      setComment("");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const fix = isRegularize(leave);
  const days = leaveDays(leave.startDate, leave.endDate, leave.halfDay, holidays);
  const over = leave.endDate < todayISO();
  // Once any of its days has passed, the person on leave can no longer cancel it (firestore.rules checks this too).
  const started = leave.startDate < todayISO();
  const name = applicant?.displayName ?? "Former teammate";

  return (
    <li className={clsx("flex gap-3 px-4 py-3.5", leave.status === "cancelled" && "opacity-60")}>
      <Avatar name={name} url={applicant?.avatarUrl} seed={leave.applicantId} size="md" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-800">
          <strong className="font-semibold text-slate-900">{isApplicant ? "You" : name}</strong>{" "}
          {fix ? (
            <>asked to regularize attendance: <strong className="font-semibold text-slate-900">{workedHours(leave)}</strong> · {leave.place === "home" ? "Work from home" : "Office"}</>
          ) : (
            <>
              requested <strong className="font-semibold text-slate-900">{formatDays(days)}</strong> of {requestName(leave.type).toLowerCase()}
              {leave.halfDay ? " (half day)" : ""}
            </>
          )}
        </p>
        <p className="mt-0.5 text-sm text-slate-600">
          {formatRange(leave.startDate, leave.endDate)}
          <span className="text-slate-300" aria-hidden> · </span>
          {approverNames.length > 1 ? "Approvers" : "Approver"}: <span className="font-medium text-slate-800">{approverNames.join(", ")}</span>
          {approverNames.length > 1 && leave.status === "pending" && <span className="text-slate-500"> (any one)</span>}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
          <StatusChip status={leave.status} />
          {leave.cancelRequested && leave.status === "approved" && (
            <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">Asked to cancel</span>
          )}
          {(leave.status === "approved" || leave.status === "declined") && leave.decidedAt && (
            <span>
              {leave.status === "approved" ? "Approved" : "Declined"} by {wasDecidedByMe ? "you" : decider?.displayName ?? "an approver"} · {relativeTime(leave.decidedAt)}
            </span>
          )}
          {leave.status === "pending" && <span>Sent {relativeTime(leave.createdAt)}</span>}
        </p>
        {details?.reason && <p className="mt-2 text-sm italic text-slate-600">“{details.reason}”</p>}
        {details?.decisionComment && (
          <p className="mt-1 text-sm text-slate-700">
            <span className="font-semibold">{decider?.displayName ?? "Approver"}:</span> {details.decisionComment}
          </p>
        )}

        {!actions ? null : deciding ? (
          <div className="mt-3 rounded-lg bg-slate-50/80 p-3 ring-1 ring-slate-200">
            <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor={`c-${leave.id}`}>
              Comment for {name}
            </label>
            <textarea
              id={`c-${leave.id}`}
              rows={2}
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="block w-full resize-y rounded-md border-0 bg-white px-2.5 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500"
            />
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant={deciding === "declined" ? "danger" : "primary"}
                loading={busy}
                onClick={() => void run(() => decideLeave(user.uid, leave, deciding, comment), deciding === "approved" ? `${fix ? "Attendance" : "Leave"} approved.` : fix ? "Request declined." : "Leave declined.")}
              >
                {deciding === "approved" ? (fix ? "Approve" : "Approve leave") : fix ? "Decline" : "Decline leave"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDeciding(null)}>Back</Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
            {isApprover && leave.status === "pending" && (
              <>
                <Button size="sm" icon={Check} onClick={() => setDeciding("approved")}>Approve</Button>
                <Button size="sm" variant="secondary" icon={X} onClick={() => setDeciding("declined")}>Decline</Button>
              </>
            )}
            {isApplicant && leave.status === "pending" && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void run(() => withdrawLeave(user.uid, leave), "Request withdrawn.")}>
                Withdraw request
              </Button>
            )}
            {isApplicant && leave.status === "approved" && !leave.cancelRequested && !started && !fix && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void run(() => askToCancelLeave(user.uid, leave), "Your approvers have been asked to cancel it.")}>
                Ask to cancel
              </Button>
            )}
            {(isApprover || role === "admin") && leave.status === "approved" && (fix ? !isApplicant : !over && !(isApplicant && started)) && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void run(() => cancelApprovedLeave(user.uid, leave), fix ? "Approval undone." : "Leave cancelled.")}>
                {fix ? "Undo approval" : "Cancel this leave"}
              </Button>
            )}
            {isApplicant && leave.status === "approved" && started && !over && !fix && (
              <p className="text-xs text-slate-500">This leave has started, so you can't cancel it. Your approvers still can.</p>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

const PAGE = 20;

/** Leave requests and decisions, newest first, for everyone in the team. */
/** `actionsElsewhere` lists requests whose buttons are already shown in the "Waiting for you" card. */
export function LeaveFeed({ leaves, holidays, actionsElsewhere }: { leaves: LeaveDoc[]; holidays: Set<string>; actionsElsewhere?: Set<string> }) {
  const [max, setMax] = useState(PAGE);
  if (!leaves.length) return <p className="px-4 py-8 text-center text-sm text-slate-500">No requests yet.</p>;
  return (
    <>
      <ul className="divide-y divide-slate-200/70">
        {leaves.slice(0, max).map((l) => (
          <LeaveRow key={l.id} leave={l} holidays={holidays} actions={!actionsElsewhere?.has(l.id)} />
        ))}
      </ul>
      {leaves.length > max && (
        <div className="border-t border-slate-200/70 p-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => setMax((m) => m + PAGE)}>Show older</Button>
        </div>
      )}
    </>
  );
}
