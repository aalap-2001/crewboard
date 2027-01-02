import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, CircleDot, ClipboardPaste, Contact, Info, MailPlus, Pencil, Search, ShieldCheck, Users } from "lucide-react";
import { appUrl, isAllowedEmail, useSignedIn } from "@/auth/AuthProvider";
import { setUserAccess, updateUserDetails, watchUsers } from "@/lib/firestore";
import { cancelInvite, inviteUser, resendInvite, watchInvites } from "@/lib/invites";
import { errorMessage } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { holidaySet, watchAnnouncements } from "@/lib/announcements";
import { leaveBalance, watchLeaves } from "@/lib/leave";
import { ROLES, ROLE_LABELS, normalizeRole, type AnnouncementDoc, type InviteDoc, type LeaveDoc, type Role, type UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { PageHeader } from "@/components/PageHeader";
import { TodayTable } from "@/components/people/TodayTable";
import { Badge, Button, SelectField, Spinner, StateMessage, Switch, TextField } from "@/components/ui";
import { DesignationSeed } from "@/components/people/DesignationSeed";
import { EmployeeDetailsModal, PasteDetailsModal } from "@/components/people/EmployeeDetails";
import { watchEmployeeDetails, type EmployeeDetails } from "@/lib/employeeDetails";

type StatusFilter = "all" | "active" | "deactivated";
type Tab = "today" | "manage";

export function AdminUsersPage() {
  const { profile: me } = useSignedIn();
  const toast = useToast();
  const [users, setUsers] = useState<UserDoc[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [pending, setPending] = useState<Record<string, string>>({}); // uid → action label
  const [confirmTarget, setConfirmTarget] = useState<UserDoc | null>(null);
  const [editTarget, setEditTarget] = useState<UserDoc | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  // Personal details, for admins only. Read when Manage people is opened.
  const [details, setDetails] = useState<Map<string, EmployeeDetails> | null>(null);
  const [detailsOf, setDetailsOf] = useState<UserDoc | null>(null);
  const [pasting, setPasting] = useState(false);
  useEffect(() => (tab === "manage" ? watchEmployeeDetails(setDetails, (err) => toast(errorMessage(err), "error")) : undefined), [tab, toast]);

  const [invites, setInvites] = useState<InviteDoc[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);

  useEffect(() => watchUsers(setUsers, (err) => setLoadError(errorMessage(err))), []);
  useEffect(() => watchInvites(setInvites, () => setInvites([])), []);
  // Paid leave left for each person this year (admins see everyone's leave).
  const [leaves, setLeaves] = useState<LeaveDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  useEffect(() => watchLeaves(true, me.uid, setLeaves, () => setLeaves([])), [me.uid]);
  useEffect(() => watchAnnouncements(setAnnouncements, () => setAnnouncements([])), []);
  const holidays = useMemo(() => holidaySet(announcements), [announcements]);

  // Invites whose person hasn't joined yet.
  const pendingInvites = useMemo(() => {
    const joined = new Set((users ?? []).map((u) => u.email.toLowerCase()));
    return invites.filter((i) => !joined.has(i.email)).sort((a, b) => a.email.localeCompare(b.email));
  }, [invites, users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users ?? []).filter(
      (u) =>
        (roleFilter === "all" || normalizeRole(u.role) === roleFilter) &&
        (statusFilter === "all" || (statusFilter === "active" ? u.active : !u.active)) &&
        (!q || u.displayName.toLowerCase().includes(q) || u.email.includes(q))
    );
  }, [users, search, roleFilter, statusFilter]);

  async function run(uid: string, label: string, fn: () => Promise<unknown>, success: string) {
    setPending((p) => ({ ...p, [uid]: label }));
    try {
      await fn();
      toast(success);
    } catch (err) {
      const code = (err as { code?: string }).code;
      toast(
        code === "permission-denied"
          ? "Only admins can change roles, and you can't change your own role or deactivate yourself."
          : errorMessage(err),
        "error"
      );
    } finally {
      setPending(({ [uid]: _, ...rest }) => rest);
    }
  }

  // OneDesk must always keep at least one active admin.
  const activeAdmins = users?.filter((u) => u.active && u.role === "admin").length ?? 0;
  const isLastAdmin = (u: UserDoc) => u.role === "admin" && u.active && activeAdmins <= 1;

  const changeRole = (u: UserDoc, role: Role) => {
    if (role === normalizeRole(u.role)) return;
    if (isLastAdmin(u)) return toast("OneDesk needs at least one admin. Make someone else an admin first.", "error");
    void run(u.uid, "role", () => setUserAccess(u.uid, { role }), `${u.displayName} is now ${ROLE_LABELS[role].toLowerCase()}`);
  };
  const setActive = (u: UserDoc, active: boolean) => {
    if (!active && isLastAdmin(u)) return toast("OneDesk needs at least one active admin.", "error");
    void run(u.uid, "active", () => setUserAccess(u.uid, { active }), `${u.displayName} ${active ? "reactivated" : "deactivated"}`);
  };

  const activeCount = users?.filter((u) => u.active).length ?? 0;

  return (
    <>
      <PageHeader
        title="Workforce"
        subtitle={users ? `${activeCount} active ${activeCount === 1 ? "member" : "members"}. Manage roles and invite your team.` : "Manage roles and invite your team."}
        actions={<Button icon={MailPlus} onClick={() => setInviteOpen(true)}>Invite people</Button>}
        className="mb-4"
      />

      <div role="tablist" aria-label="Workforce views" className="mb-5 inline-flex rounded-xl bg-slate-100 p-1">
        {([["today", "Today"], ["manage", "Manage people"]] as [Tab, string][]).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${tab === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "today" && (users ? <TodayTable users={users} /> : loadError ? <StateMessage icon={AlertTriangle} tone="error" title="People couldn't load" body={loadError} /> : <div className="grid place-items-center py-16"><Spinner /></div>)}

      {tab === "manage" && (
      <>
      <div className="flex gap-3 rounded-xl bg-white p-4 text-sm text-slate-600 ring-1 ring-slate-200">
        <Info className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
        <p>
          People join by creating an account at <strong>{appUrl("/signup")}</strong> and verifying their email, or by accepting
          an invite you send. New accounts start as <strong>Member</strong>. <strong>Admin</strong>: manages people, creates and manages boards, sees the
          dashboard and can join every board. <strong>Member</strong>: works on tasks in the boards they're added to.
        </p>
      </div>

      {users && <DesignationSeed users={users} />}

      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <div className="relative">
          <label htmlFor="user-search" className="sr-only">Search people</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="user-search"
            type="search"
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block h-10 w-full rounded-lg border-0 bg-white pl-9 pr-3 text-sm shadow-sm ring-1 ring-inset ring-slate-300 transition hover:ring-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus-visible:ring-offset-0"
          />
        </div>
        <SelectField label="Role" hideLabel icon={ShieldCheck} className="sm:w-44" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as Role | "all")}>
          <option value="all">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </SelectField>
        <SelectField label="Status" hideLabel icon={CircleDot} className="sm:w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
          <option value="all">Everyone</option>
        </SelectField>
        <Button variant="secondary" icon={ClipboardPaste} title="Mobile, addresses, family contact and date of birth. Only admins can see them." disabled={!details} onClick={() => setPasting(true)}>Add details from a sheet</Button>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl surface">
        {loadError ? (
          <StateMessage icon={AlertTriangle} tone="error" title="People couldn't load" body={loadError} />
        ) : !users ? (
          <div className="grid place-items-center py-16"><Spinner /></div>
        ) : filtered.length === 0 ? (
          <StateMessage
            icon={Users}
            title={users.length <= 1 ? "No teammates yet" : "No one matches these filters"}
            body={users.length <= 1 ? "Share the sign-up link above with your team." : "Try a different search or filter."}
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((u) => {
              const isMe = u.uid === me.uid;
              const busy = pending[u.uid];
              const bal = leaveBalance(leaves, u.uid, holidays);
              return (
                <li key={u.uid} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-center sm:gap-4 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={u.displayName} url={u.avatarUrl} seed={u.uid} className={u.active ? "" : "opacity-50"} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-sm font-semibold text-slate-900 dark:text-white">
                        <span className="truncate">{u.displayName}</span>
                        {isMe && <Badge tone="brand">You</Badge>}
                        {!u.active && <Badge tone="muted">Deactivated</Badge>}
                      </p>
                      {u.designation && <p className="truncate text-sm font-medium text-slate-700">{u.designation}</p>}
                      <p className="truncate text-sm text-slate-500">{u.email}</p>
                      <p className="truncate text-xs text-slate-400">
                        Joined {relativeTime(u.createdAt)}
                        {u.employeeId ? ` \u00b7 ID ${u.employeeId}` : ""}
                        {u.department ? ` \u00b7 ${u.department}` : ""}
                      </p>
                      <p className="truncate text-xs font-medium text-slate-600" title="Paid leave left this year. LOP and work from home aren't counted.">
                        Leave {bal.year}: {bal.left} of {bal.total} days left{bal.pending ? ` \u00b7 ${bal.pending} waiting` : ""}
                      </p>
                    </div>
                  </div>

                  <SelectField
                    label={`Role for ${u.displayName}`}
                    hideLabel
                    value={normalizeRole(u.role)}
                    disabled={isMe || !u.active || !!busy}
                    title={isMe ? "You can't change your own role" : undefined}
                    onChange={(e) => changeRole(u, e.target.value as Role)}
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </SelectField>

                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Button size="sm" variant="secondary" icon={Contact} title="Mobile, addresses, family contact and date of birth" disabled={!details} onClick={() => setDetailsOf(u)}>Details</Button>
                    <Button size="sm" variant="secondary" icon={Pencil} disabled={!!busy} onClick={() => setEditTarget(u)}>Edit</Button>
                    {!isMe &&
                      (u.active ? (
                        <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === "active"} onClick={() => setConfirmTarget(u)}>
                          Deactivate
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === "active"} onClick={() => setActive(u, true)}>
                          Reactivate
                        </Button>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {pendingInvites.length > 0 && <PendingInvites invites={pendingInvites} />}
      </>
      )}

      <EmployeeDetailsModal person={detailsOf} details={detailsOf ? details?.get(detailsOf.uid) : undefined} onClose={() => setDetailsOf(null)} />
      {details && <PasteDetailsModal open={pasting} onClose={() => setPasting(false)} users={users ?? []} saved={details} />}
      <EditPersonModal person={editTarget} onClose={() => setEditTarget(null)} />

      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} users={users ?? []} adminUid={me.uid} />

      <Modal
        open={!!confirmTarget}
        onClose={() => setConfirmTarget(null)}
        title={`Deactivate ${confirmTarget?.displayName ?? ""}?`}
        description="They'll be logged out everywhere and can't log in until you reactivate them. Their tasks and comments stay."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirmTarget) void setActive(confirmTarget, false);
                setConfirmTarget(null);
              }}
            >
              Deactivate
            </Button>
          </>
        }
      />
    </>
  );
}

/** Admins fix a person's name and fill in the details the attendance sheet needs. */
function EditPersonModal({ person, onClose }: { person: UserDoc | null; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [department, setDepartment] = useState("");
  const [manager, setManager] = useState("");
  const [designation, setDesignation] = useState("");
  const [can, setCan] = useState({ epic: false, feature: false, story: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!person) return;
    setDesignation(person.designation ?? "");
    setCan({ epic: !!person.canCreate?.epic, feature: !!person.canCreate?.feature, story: !!person.canCreate?.story });
    setName(person.displayName);
    setEmployeeId(person.employeeId ?? "");
    setDepartment(person.department ?? "");
    setManager(person.managerName ?? "");
  }, [person]);

  const valid = name.trim().length >= 1;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!person || !valid) return;
    setBusy(true);
    try {
      await updateUserDetails(person.uid, { displayName: name, employeeId, department, managerName: manager, designation, canCreate: can });
      toast("Details saved");
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!person}
      onClose={busy ? () => undefined : onClose}
      title={`Edit ${person?.displayName ?? "person"}`}
      description="Fix a name, set the designation, choose what this person can create, and add the details used on the attendance sheet. The email and role are changed elsewhere."
    >
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Name" autoFocus required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <TextField label="Designation" value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={80} placeholder="e.g. AI Engineer" hint="Only admins can change this." />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Employee ID" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} maxLength={60} />
          <TextField label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} maxLength={80} />
        </div>
        <TextField label="Manager" value={manager} onChange={(e) => setManager(e.target.value)} maxLength={80} hint="Shown on this person's attendance sheet." />
        <fieldset className="rounded-xl bg-slate-50 px-4 py-2 ring-1 ring-slate-200">
          <legend className="px-1 text-sm font-medium text-slate-700">What this person can create</legend>
          <p className="text-xs text-slate-500">Everyone can always create tasks and bugs. Admins can create everything.</p>
          <div className="divide-y divide-slate-200">
            <Switch label="Epics" checked={can.epic} onChange={(v) => setCan({ ...can, epic: v })} />
            <Switch label="Features" checked={can.feature} onChange={(v) => setCan({ ...can, feature: v })} />
            <Switch label="Stories" checked={can.story} onChange={(v) => setCan({ ...can, story: v })} />
          </div>
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!valid}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function InviteModal({ open, onClose, users, adminUid }: { open: boolean; onClose: () => void; users: UserDoc[]; adminUid: string }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [designation, setDesignation] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = email.trim().toLowerCase();
  const exists = users.some((u) => u.email.toLowerCase() === clean);
  const valid = isAllowedEmail(clean);

  useEffect(() => {
    if (open) { setEmail(""); setName(""); setRole("member"); setDesignation(""); }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || exists) return;
    setBusy(true);
    try {
      const r = await inviteUser(adminUid, clean, name, role, designation);
      toast(r === "sent" ? `Invite sent to ${clean}` : `${clean} already started signing up, so we sent them a new link`);
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Invite someone to OneDesk"
      description="They get an email with a link to choose their password. Once they've set it, they can log in. Add them to boards from each board's settings."
    >
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label="Email"
          type="email"
          autoFocus
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={exists ? "This person already has a OneDesk account." : email.includes("@") && email.includes(".") && !valid ? "Enter a valid email address." : null}
        />
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} hint="They can change it later." />
        <TextField label="Designation" value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={80} placeholder="e.g. AI Engineer" hint="Shown next to their name. Only admins can change it." />
        <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </SelectField>
        <p className="text-xs text-slate-500">
          The email comes from Firebase (noreply@crewboard-42ded.firebaseapp.com) with the subject “Reset your password”. Ask them to check spam if it doesn't arrive.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" icon={MailPlus} loading={busy} disabled={!valid || exists}>Send invite</Button>
        </div>
      </form>
    </Modal>
  );
}

function PendingInvites({ invites }: { invites: InviteDoc[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try {
      await fn();
      toast(ok);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-labelledby="inv-h" className="mt-8">
      <h2 id="inv-h" className="text-lg font-semibold">Invited, not joined yet <span className="font-normal text-slate-500">({invites.length})</span></h2>
      <ul className="mt-3 divide-y divide-slate-200 rounded-xl surface">
        {invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-slate-900">{i.displayName || i.email}</p>
              <p className="truncate text-sm text-slate-500">
                {i.email} · {ROLE_LABELS[normalizeRole(i.role)]} · invite sent {relativeTime(i.lastSentAt)}
              </p>
            </div>
            <Button size="sm" variant="secondary" loading={busy === i.id} onClick={() => void run(i.id, () => resendInvite(i), `Invite re-sent to ${i.email}`)}>
              Resend
            </Button>
            <Button size="sm" variant="ghost" disabled={busy === i.id} onClick={() => void run(i.id, () => cancelInvite(i), `Invite for ${i.email} cancelled`)}>
              Cancel
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
