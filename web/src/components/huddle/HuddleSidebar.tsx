import clsx from "clsx";
import { CalendarDays, Compass, Hash, Lock, Plus, UserPlus } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { ChannelDoc } from "@/lib/huddle";
import type { UserDoc } from "@/lib/types";

const row = (active: boolean, unread: boolean) =>
  clsx(
    "group flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition",
    active ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100",
    unread && !active && "font-bold text-slate-900"
  );

function Unread() {
  return <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-rose-500" aria-label="Unread" />;
}

export function HuddleSidebar({
  me,
  channels,
  unreadIds,
  selected,
  byId,
  onSelect,
  onNewChannel,
  onBrowse,
  onNewDm,
  className,
}: {
  me: string;
  channels: ChannelDoc[];
  unreadIds: Set<string>;
  /** A channel id, or "calendar". */
  selected: string | null;
  byId: Map<string, UserDoc>;
  onSelect: (section: string) => void;
  onNewChannel: () => void;
  onBrowse: () => void;
  onNewDm: () => void;
  className?: string;
}) {
  const rooms = channels.filter((c) => c.kind === "channel").sort((a, b) => a.name.localeCompare(b.name));
  const dms = channels.filter((c) => c.kind === "dm");
  const other = (c: ChannelDoc) => byId.get(c.memberIds.find((id) => id !== me) ?? me);

  return (
    <nav aria-label="Huddle" className={clsx("flex min-h-0 flex-col gap-4 overflow-y-auto p-3", className)}>
      <button type="button" onClick={() => onSelect("calendar")} aria-current={selected === "calendar" ? "page" : undefined} className={row(selected === "calendar", false)}>
        <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
        <span className="font-semibold">Calendar</span>
      </button>

      <section aria-label="Channels">
        <div className="mb-1 flex items-center justify-between px-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Channels</h2>
          <button type="button" onClick={onNewChannel} aria-label="New channel" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <ul className="space-y-0.5">
          {rooms.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onSelect(c.id)} aria-current={selected === c.id ? "page" : undefined} className={row(selected === c.id, unreadIds.has(c.id))}>
                {c.private ? <Lock className="h-4 w-4 shrink-0 opacity-70" aria-hidden /> : <Hash className="h-4 w-4 shrink-0 opacity-70" aria-hidden />}
                <span className="min-w-0 truncate">{c.name}</span>
                {unreadIds.has(c.id) && selected !== c.id && <Unread />}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onBrowse} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800">
          <Compass className="h-4 w-4 shrink-0" aria-hidden />Browse channels
        </button>
      </section>

      <section aria-label="Direct messages">
        <div className="mb-1 flex items-center justify-between px-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Direct messages</h2>
          <button type="button" onClick={onNewDm} aria-label="New direct message" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <UserPlus className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <ul className="space-y-0.5">
          {dms.map((c) => {
            const p = other(c);
            const self = c.memberIds.every((id) => id === me);
            return (
              <li key={c.id}>
                <button type="button" onClick={() => onSelect(c.id)} aria-current={selected === c.id ? "page" : undefined} className={row(selected === c.id, unreadIds.has(c.id))}>
                  <Avatar name={p?.displayName ?? "?"} url={p?.avatarUrl} seed={p?.uid} size="xs" />
                  <span className="min-w-0 truncate">{p?.displayName ?? "Former teammate"}{self ? " (you)" : ""}</span>
                  {unreadIds.has(c.id) && selected !== c.id && <Unread />}
                </button>
              </li>
            );
          })}
          {dms.length === 0 && <li className="px-2.5 py-1 text-xs text-slate-500">No direct messages yet.</li>}
        </ul>
      </section>
    </nav>
  );
}
