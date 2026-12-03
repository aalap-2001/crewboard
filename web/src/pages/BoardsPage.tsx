import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { todayISO } from "@/lib/dates";
import { Link } from "react-router-dom";
import { AlertTriangle, LayoutGrid, Plus } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { watchAllBoards, watchMyBoards } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { useUsers } from "@/lib/users";
import type { BoardDoc, UserDoc } from "@/lib/types";
import { BOARD_COLOR_CLASSES } from "@/components/board/BoardCardMenu";
import { AvatarStack } from "@/components/Avatar";
import { NewBoardModal } from "@/components/board/NewBoardModal";
import { BoardCardMenu } from "@/components/board/BoardCardMenu";
import { Badge, Button, Spinner, StateMessage } from "@/components/ui";

/** Live "open" and "overdue" task counts for each board card. */
function useBoardCounts(boards: BoardDoc[] | null, uid: string) {
  const [counts, setCounts] = useState<Map<string, { open: number; overdue: number }>>(new Map());
  const key = (boards ?? []).map((b) => `${b.id}:${b.memberIds.includes(uid) ? 1 : 0}`).join(",");
  useEffect(() => {
    if (!key) return;
    const today = todayISO();
    const unsubs = key.split(",").map((part) => {
      const [boardId, member] = part.split(":");
      // Members must filter by membership (security rules); admins not on a board can read it all.
      const q =
        member === "1"
          ? query(collection(db, "tasks"), where("boardId", "==", boardId), where("memberIds", "array-contains", uid))
          : query(collection(db, "tasks"), where("boardId", "==", boardId));
      return onSnapshot(
        q,
        (s) => {
          let open = 0;
          let overdue = 0;
          s.docs.forEach((d) => {
            const t = d.data();
            if (t.done || t.deleted) return;
            open++;
            if (t.dueDate && t.dueDate < today) overdue++;
          });
          setCounts((m) => new Map(m).set(boardId, { open, overdue }));
        },
        () => undefined
      );
    });
    return () => unsubs.forEach((u) => u());
  }, [key, uid]);
  return counts;
}

export function BoardsPage() {
  const { user, profile, role } = useSignedIn();
  const { byId } = useUsers();
  const [boards, setBoards] = useState<BoardDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canCreate = role === "admin";

  const isAdmin = role === "admin";

  useEffect(() => {
    const onErr = (e: Parameters<typeof errorMessage>[0]) => setError(errorMessage(e));
    return isAdmin ? watchAllBoards(setBoards, onErr) : watchMyBoards(user.uid, setBoards, onErr);
  }, [user.uid, isAdmin]);
  const counts = useBoardCounts(boards, user.uid);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Hi, {profile.displayName.split(" ")[0]}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isAdmin ? "Every board in Crewboard. As an admin you can open and join any of them." : "Boards you're a member of."}
          </p>
        </div>
        {canCreate && <Button icon={Plus} onClick={() => setCreating(true)}>New board</Button>}
      </div>

      <div className="mt-6">
        {error ? (
          <StateMessage icon={AlertTriangle} tone="error" title="Boards couldn't load" body={error} />
        ) : !boards ? (
          <div className="grid place-items-center py-16"><Spinner /></div>
        ) : boards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
            <StateMessage
              icon={LayoutGrid}
              title="No boards yet"
              body={canCreate ? "Create a board for a project or team, then add the people working on it." : "When an admin adds you to a board, it shows up here."}
              action={canCreate ? <Button icon={Plus} onClick={() => setCreating(true)}>New board</Button> : undefined}
            />
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((b) => {
              const people = b.memberIds.map((id) => byId.get(id)).filter((u): u is UserDoc => !!u);
              const tone = b.color ? BOARD_COLOR_CLASSES[b.color] : null;
              return (
                <li key={b.id} className="relative">
                  <div className="absolute right-3 top-3 z-10">
                    <BoardCardMenu board={b} />
                  </div>
                  <Link
                    to={`/boards/${b.id}`}
                    className={`group flex h-full flex-col overflow-hidden rounded-2xl border-t-[6px] p-5 ring-1 ring-slate-200 transition hover:ring-brand-400 ${tone ? `${tone.top} ${tone.bg}` : "border-t-brand-500 bg-white"}`}
                  >
                    <span className="flex gap-1" aria-hidden>
                      {[10, 6, 8].map((h, i) => (
                        <span key={i} className={`w-2 rounded-sm ${tone ? tone.bar : "bg-brand-500/70 group-hover:bg-brand-600"}`} style={{ height: h * 2 }} />
                      ))}
                    </span>
                    <span className="mt-4 flex items-center gap-2 pr-6 font-display text-lg font-semibold text-slate-900 dark:text-white">
                      <span className="truncate">{b.name}</span>
                      {isAdmin && !b.memberIds.includes(user.uid) && <Badge tone="muted">Not joined</Badge>}
                    </span>
                    {b.description && <span className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">{b.description}</span>}
                    {counts.has(b.id) && (
                      <span className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                        <span><strong className="font-semibold text-slate-900">{counts.get(b.id)!.open}</strong> open</span>
                        <span className="text-slate-300" aria-hidden>·</span>
                        <span className={counts.get(b.id)!.overdue ? "font-semibold text-red-700" : "text-slate-500"}>
                          {counts.get(b.id)!.overdue} overdue
                        </span>
                      </span>
                    )}
                    <span className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-500">
                      <AvatarStack people={people} max={4} />
                      {b.memberIds.length} {b.memberIds.length === 1 ? "member" : "members"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {canCreate && <NewBoardModal open={creating} onClose={() => setCreating(false)} />}
    </>
  );
}
