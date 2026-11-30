import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Info, Search, Users } from "lucide-react";
import { ALLOWED_DOMAINS, appUrl, useSignedIn } from "@/auth/AuthProvider";
import { setUserAccess, watchUsers } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { ROLES, ROLE_LABELS, type Role, type UserDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { Badge, Button, SelectField, Spinner, StateMessage } from "@/components/ui";

type StatusFilter = "all" | "active" | "deactivated";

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

  useEffect(() => watchUsers(setUsers, (err) => setLoadError(errorMessage(err))), []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users ?? []).filter(
      (u) =>
        (roleFilter === "all" || u.role === roleFilter) &&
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

  // Crewboard must always keep at least one active admin.
  const activeAdmins = users?.filter((u) => u.active && u.role === "admin").length ?? 0;
  const isLastAdmin = (u: UserDoc) => u.role === "admin" && u.active && activeAdmins <= 1;

  const changeRole = (u: UserDoc, role: Role) => {
    if (role === u.role) return;
    if (isLastAdmin(u)) return toast("Crewboard needs at least one admin. Make someone else an admin first.", "error");
    void run(u.uid, "role", () => setUserAccess(u.uid, { role }), `${u.displayName} is now ${ROLE_LABELS[role].toLowerCase()}`);
  };
  const setActive = (u: UserDoc, active: boolean) => {
    if (!active && isLastAdmin(u)) return toast("Crewboard needs at least one active admin.", "error");
    void run(u.uid, "active", () => setUserAccess(u.uid, { active }), `${u.displayName} ${active ? "reactivated" : "deactivated"}`);
  };

  const activeCount = users?.filter((u) => u.active).length ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">People</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {users ? `${activeCount} active ${activeCount === 1 ? "member" : "members"}` : "Manage your team's roles."}
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-3 rounded-xl bg-brand-50 p-4 text-sm text-brand-900 dark:bg-brand-950/60 dark:text-brand-100">
        <Info className="h-5 w-5 shrink-0" aria-hidden />
        <p>
          People join by creating an account at <strong>{appUrl("/signup")}</strong> with their{" "}
          {ALLOWED_DOMAINS.map((d) => "@" + d).join(" or ")} email. New accounts start as <strong>Manager</strong>.{" "}
          <strong>Admin</strong>: manages people and can see and join every board. <strong>Manager</strong>: creates boards and
          manages the ones they're on. <strong>Member</strong>: works on boards they're added to.
        </p>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <label htmlFor="user-search" className="sr-only">Search people</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="user-search"
            type="search"
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full rounded-lg border-0 bg-white py-2.5 pl-9 pr-3 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500 dark:bg-slate-900 dark:ring-slate-700"
          />
        </div>
        <SelectField label="Role" hideLabel value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as Role | "all")}>
          <option value="all">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </SelectField>
        <SelectField label="Status" hideLabel value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
          <option value="all">Everyone</option>
        </SelectField>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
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
                      <p className="truncate text-sm text-slate-500">{u.email}</p>
                      <p className="text-xs text-slate-400">Joined {relativeTime(u.createdAt)}</p>
                    </div>
                  </div>

                  <SelectField
                    label={`Role for ${u.displayName}`}
                    hideLabel
                    value={u.role}
                    disabled={isMe || !u.active || !!busy}
                    title={isMe ? "You can't change your own role" : undefined}
                    onChange={(e) => changeRole(u, e.target.value as Role)}
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </SelectField>

                  <div className="flex flex-wrap gap-2 sm:justify-end">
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

      <Modal
        open={!!confirmTarget}
        onClose={() => setConfirmTarget(null)}
        title={`Deactivate ${confirmTarget?.displayName ?? ""}?`}
        description="They'll be signed out everywhere and can't sign in until you reactivate them. Their tasks and comments stay."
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
