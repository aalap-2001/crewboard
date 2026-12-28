import { useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { AlertTriangle, ChevronLeft, Columns3, GanttChartSquare, List, Lock, LogIn, Settings } from "lucide-react";
import { useSignedIn } from "@/auth/AuthProvider";
import { setBoardMembers } from "@/lib/firestore";
import { errorMessage } from "@/lib/api";
import { WORKSPACE_ID, itemUrl } from "@/lib/items";
import { AvatarStack } from "@/components/Avatar";
import { BoardContext } from "@/components/board/BoardContext";
import { useBoardData } from "@/components/board/useBoardData";
import { BoardSettingsModal } from "@/components/board/BoardSettingsModal";
import { KanbanBoard } from "@/components/board/KanbanBoard";
import { ListView } from "@/components/board/ListView";
import { GanttView } from "@/components/board/GanttView";
import { TaskPanel } from "@/components/task/TaskPanel";
import { Button, FullPageSpinner, InlineSelect, StateMessage } from "@/components/ui";

export function BoardPage() {
  // One route (boards/:boardId/*) so opening a task doesn't remount the board.
  const { boardId = "", "*": rest = "" } = useParams();
  const taskId = /^tasks\/([^/]+)/.exec(rest)?.[1];
  const [search, setSearch] = useSearchParams();
  const view = search.get("view") === "list" ? "list" : search.get("view") === "gantt" ? "gantt" : "board";
  const { user, role } = useSignedIn();
  const { board, data, error, setError } = useBoardData(boardId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  // Board view only: everyone's tasks ("all"), just mine ("me"), or one teammate's (their user id).
  const [who, setWho] = useState<string>("all");
  const isAdmin = role === "admin";

  useEffect(() => {
    document.title = board ? `${board.name} · OneDesk` : "OneDesk";
    return () => { document.title = "OneDesk"; };
  }, [board]);

  // The shared workspace for epics, features, stories and bugs has no board page.
  if (boardId === WORKSPACE_ID) return <Navigate to={taskId ? itemUrl(taskId) : "/my-tasks"} replace />;
  if (error) return <StateMessage icon={AlertTriangle} tone="error" title="This board couldn't load" body={error} />;
  if (board === null) {
    return (
      <StateMessage
        icon={Lock}
        title="You can't open this board"
        body="It doesn't exist, or you aren't a member. Ask an admin to add you."
        action={<Link to="/boards" className="text-sm font-semibold text-brand-600 dark:text-brand-400">Back to your boards</Link>}
      />
    );
  }
  if (board && isAdmin && !board.memberIds.includes(user.uid)) {
    const join = async () => {
      setJoining(true);
      try {
        await setBoardMembers(user.uid, board.id, [...board.memberIds, user.uid], true);
      } catch (e) {
        setError(errorMessage(e as Error));
      } finally {
        setJoining(false);
      }
    };
    return (
      <StateMessage
        icon={LogIn}
        title={`Join “${board.name}”?`}
        body="You're an admin, so you can see this board. Join it to view and work on its tasks. Its members will see you on the board."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Button icon={LogIn} loading={joining} onClick={() => void join()}>Join board</Button>
            <Link to="/boards" className="self-center text-sm font-semibold text-brand-600 dark:text-brand-400">Back to boards</Link>
          </div>
        }
      />
    );
  }
  if (!data) return <FullPageSpinner />;

  return (
    <BoardContext.Provider value={data}>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link to="/boards" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Boards
        </Link>
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="truncate text-2xl font-bold">{data.board.name}</h1>
          {data.board.description && <p className="truncate text-sm text-slate-600 dark:text-slate-400">{data.board.description}</p>}
        </div>
        <button onClick={() => setSettingsOpen(true)} className="rounded-full" aria-label={`${data.members.length} board members. Open board settings`}>
          <AvatarStack people={data.members} max={5} size="md" />
        </button>
        <div role="group" aria-label="View" className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {([["board", "Board", Columns3], ["list", "List", List], ["gantt", "Gantt", GanttChartSquare]] as const).map(([v, label, Icon]) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setSearch(v === "board" ? {} : { view: v }, { replace: true })}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold",
                view === v ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />{label}
            </button>
          ))}
        </div>
        {view === "board" && (
          <div role="group" aria-label="Which tasks" className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {([["all", "All tasks"], ["me", "My tasks"]] as const).map(([v, label]) => (
              <button
                key={v}
                aria-pressed={who === v}
                onClick={() => setWho(v)}
                className={clsx("rounded-md px-3 py-1.5 text-sm font-semibold", who === v ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {view === "board" && (
          <InlineSelect aria-label="Show one person's tasks" className="w-48" value={who === "all" || who === "me" ? "" : who} onChange={(e) => setWho(e.target.value || "all")}>
            <option value="">Someone's tasks…</option>
            {data.members.filter((m) => m.uid !== user.uid).map((m) => (
              <option key={m.uid} value={m.uid}>{m.displayName} ({data.boardTasks.filter((t) => !t.deleted && t.assigneeIds.includes(m.uid)).length})</option>
            ))}
          </InlineSelect>
        )}
        <Button variant="secondary" icon={Settings} onClick={() => setSettingsOpen(true)}>
          <span className="hidden sm:inline">Board settings</span><span className="sm:hidden">Settings</span>
        </Button>
      </div>

      {view === "list" ? <ListView /> : view === "gantt" ? <GanttView /> : <KanbanBoard assigneeId={who === "all" ? null : who === "me" ? user.uid : who} />}

      {taskId && <TaskPanel taskId={taskId} loaded />}
      <BoardSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </BoardContext.Provider>
  );
}
