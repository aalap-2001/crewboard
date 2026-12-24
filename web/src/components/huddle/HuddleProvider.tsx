import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useSignedIn } from "@/auth/AuthProvider";
import { isUnread, watchMyChannels, watchReads, type ChannelDoc } from "@/lib/huddle";

interface HuddleValue {
  /** Channels and direct messages the person is in, most recently active first. null while loading. */
  channels: ChannelDoc[] | null;
  reads: Record<string, number>;
  unreadIds: Set<string>;
  error: string | null;
}

const Ctx = createContext<HuddleValue | null>(null);

/** One live subscription to the person's conversations, shared by the menu badge and the Huddle page. */
export function HuddleProvider({ children }: { children: ReactNode }) {
  const { user } = useSignedIn();
  const [channels, setChannels] = useState<ChannelDoc[] | null>(null);
  const [reads, setReads] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  // The conversation on screen is being read, so it never counts as unread.
  const { pathname } = useLocation();
  const openId = pathname.startsWith("/huddle/") ? decodeURIComponent(pathname.split("/")[2] ?? "") : null;

  useEffect(() => watchMyChannels(user.uid, setChannels, (e) => setError(e.message)), [user.uid]);
  useEffect(() => watchReads(user.uid, setReads, () => setReads({})), [user.uid]);

  const value = useMemo<HuddleValue>(() => {
    const sorted = [...(channels ?? [])].sort(
      (a, b) => (b.lastMessageAt?.toMillis() ?? b.createdAt?.toMillis() ?? 0) - (a.lastMessageAt?.toMillis() ?? a.createdAt?.toMillis() ?? 0)
    );
    return {
      channels: channels ? sorted : null,
      reads,
      unreadIds: new Set(sorted.filter((c) => c.id !== openId && isUnread(c, user.uid, reads)).map((c) => c.id)),
      error,
    };
  }, [channels, reads, error, user.uid, openId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHuddle() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useHuddle must be used inside <HuddleProvider>");
  return v;
}

/** The number of conversations with something new, for the menu. */
export function HuddleBadge() {
  const { unreadIds } = useHuddle();
  if (!unreadIds.size) return null;
  return (
    <span className="ml-0.5 inline-grid min-w-[1.25rem] place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold leading-5 text-white" aria-label={`${unreadIds.size} unread`}>
      {unreadIds.size > 9 ? "9+" : unreadIds.size}
    </span>
  );
}
