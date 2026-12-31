import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import clsx from "clsx";
import { CircleCheckBig, House, LayoutDashboard, LayoutGrid, LogOut, MessagesSquare, UserRound, Users } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { ROLE_LABELS } from "@/lib/types";
import { startInstantAlerts } from "@/lib/instantAlerts";
import { HeaderLogo } from "./celebration/HeaderLogo";
import { Avatar } from "./Avatar";
import { ProductsProvider } from "@/lib/products";
import { UsersProvider } from "@/lib/users";
import { NotificationBell } from "./NotificationBell";
import { GlobalSearch } from "./GlobalSearch";
import { CelebrationHost } from "./celebration/CelebrationHost";
import { HuddleBadge, HuddleProvider } from "./huddle/HuddleProvider";
import { GcalProvider } from "@/lib/gcal/GcalProvider";
import { useUsers } from "@/lib/users";
import { ensureWorkspace, syncWorkspaceMembers } from "@/lib/workspace";

function UserMenu() {
  const { profile, role, signOut } = useSignedIn();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800";
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="rounded-full"
      >
        <Avatar name={profile.displayName} url={profile.avatarUrl} seed={profile.uid} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-60 rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{profile.displayName}</p>
            <p className="truncate text-xs text-slate-500">{profile.email} · {ROLE_LABELS[role]}</p>
          </div>
          <div className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
          <Link role="menuitem" to="/profile" className={item}>
            <UserRound className="h-4 w-4" aria-hidden /> Profile and notifications
          </Link>
          {role === "admin" && (
            <Link role="menuitem" to="/admin/users" className={item}>
              <Users className="h-4 w-4" aria-hidden /> Workforce
            </Link>
          )}
          <button role="menuitem" onClick={() => void signOut()} className={item}>
            <LogOut className="h-4 w-4" aria-hidden /> Log-Out
          </button>
        </div>
      )}
    </div>
  );
}

/** Has the alerts this person causes sent within seconds. */
function InstantAlerts() {
  const { user } = useSignedIn();
  useEffect(() => startInstantAlerts(user.uid), [user.uid]);
  return null;
}

/** Admins only: keeps the shared workspace (epics, features, stories, bugs) open to every active person. */
function WorkspaceKeeper() {
  const { user } = useSignedIn();
  const { users } = useUsers();
  const ids = (users ?? []).filter((u) => u.active).map((u) => u.uid).sort().join(",");
  useEffect(() => {
    if (!ids) return;
    const list = ids.split(",");
    void (async () => {
      try {
        await ensureWorkspace(user.uid, list);
        await syncWorkspaceMembers(user.uid, list);
      } catch {
        // Best effort: it tries again next time an admin opens the app.
      }
    })();
  }, [ids, user.uid]);
  return null;
}

export function AppShell() {
  const { role } = useSignedIn();
  const { pathname } = useLocation();
  const wide = pathname.startsWith("/boards/") || pathname.startsWith("/huddle");
  useEffect(() => {
    if (!wide) document.title = "OneDesk";
  }, [wide, pathname]);
  const nav = [
    { to: "/updates", label: "Home", icon: House, show: true, match: (p: string) => p === "/" || p.startsWith("/updates") },
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, show: role === "admin", match: (p: string) => p.startsWith("/dashboard") },
    { to: "/boards", label: "Boards", icon: LayoutGrid, show: true, match: (p: string) => p.startsWith("/boards") },
    { to: "/my-tasks", label: "Tickets", icon: CircleCheckBig, show: true, match: (p: string) => ["/my-tasks", "/products", "/items", "/tickets"].some((x) => p.startsWith(x)) },
    { to: "/huddle", label: "Huddle", icon: MessagesSquare, badge: true, show: true, match: (p: string) => p.startsWith("/huddle") },
  ].filter((n) => n.show);

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    clsx(
      "inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold",
      isActive
        ? "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200"
        : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
    );

  return (
    <UsersProvider>
    <ProductsProvider>
    <HuddleProvider>
    <GcalProvider>
    <InstantAlerts />
    {role === "admin" && <WorkspaceKeeper />}
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-white/60 bg-white/50 shadow-[0_1px_0_rgb(49_46_129/0.08),0_8px_24px_-12px_rgb(49_46_129/0.25)] backdrop-blur-2xl backdrop-saturate-150 dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="OneDesk home"><HeaderLogo /></Link>
          <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end className={() => linkCls({ isActive: n.match(pathname) })}>
                <n.icon className="h-4 w-4" aria-hidden />{n.label}{"badge" in n && n.badge && <HuddleBadge />}
              </NavLink>
            ))}
          </nav>
          <GlobalSearch hotkey className="ml-auto hidden w-72 sm:block" />
          <div className="flex items-center gap-1.5 max-sm:ml-auto">
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
        <div className="border-t border-slate-200 px-3 py-1.5 sm:hidden"><GlobalSearch /></div>
        {/* Mobile nav */}
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto border-t border-slate-200 px-3 py-1.5 sm:hidden dark:border-slate-800">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end className={() => linkCls({ isActive: n.match(pathname) })}>
              <n.icon className="h-4 w-4" aria-hidden />{n.label}{"badge" in n && n.badge && <HuddleBadge />}
            </NavLink>
          ))}
        </nav>
        <CelebrationHost />
      </header>
      <main id="main" className={clsx("mx-auto px-4 py-6 sm:px-6 sm:py-8", wide ? "max-w-none" : "max-w-6xl")}>
        <Outlet />
      </main>
    </div>
    </GcalProvider>
    </HuddleProvider>
    </ProductsProvider>
    </UsersProvider>
  );
}
