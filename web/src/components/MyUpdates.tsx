import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, MessageSquare, MoveRight } from "lucide-react";
import { collection, onSnapshot, orderBy, query, Timestamp, where } from "firebase/firestore";
import { useSignedIn } from "@/auth/AuthProvider";
import { db } from "@/lib/firebase";
import { idConverter } from "@/lib/firestore";
import { asUpdate, startOfDay } from "@/lib/dashboard";
import { addDaysISO, todayISO } from "@/lib/dates";
import { useUserName, useUsers } from "@/lib/users";
import type { ActivityDoc, TaskDoc } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { taskUrl } from "@/components/board/TaskCard";
import { Spinner } from "@/components/ui";
import { DateButton } from "@/components/DateButton";

interface Entry extends ActivityDoc {
  task: TaskDoc;
}

function dayLabel(iso: string) {
  return startOfDay(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });
}

/**
 * Comments and status moves on my tasks (assigned to me or mentioning me), by anyone, for one day.
 * Reads each task's own activity, which members of the task are allowed to read.
 */
export function MyUpdates({ tasks, boardName, columnNames }: { tasks: TaskDoc[]; boardName: Map<string, string>; columnNames: Map<string, string> }) {
  const { user } = useSignedIn();
  const { byId } = useUsers();
  const name = useUserName();
  const today = todayISO();
  const [day, setDay] = useState(today);
  const [byTask, setByTask] = useState<Map<string, ActivityDoc[]>>(new Map());
  const [loaded, setLoaded] = useState<Set<string>>(new Set());

  const ids = useMemo(() => tasks.map((t) => t.id).sort().join(","), [tasks]);
  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  useEffect(() => {
    setByTask(new Map());
    setLoaded(new Set());
    if (!ids) return;
    const from = Timestamp.fromDate(startOfDay(day));
    const to = Timestamp.fromDate(startOfDay(addDaysISO(day, 1)));
    const unsubs = ids.split(",").map((taskId) =>
      onSnapshot(
        query(
          collection(db, "tasks", taskId, "activity").withConverter(idConverter<ActivityDoc>()),
          where("createdAt", ">=", from),
          where("createdAt", "<", to),
          orderBy("createdAt", "desc")
        ),
        (s) => {
          const list = s.docs.map((d) => asUpdate(d.data())).filter((a): a is ActivityDoc => !!a);
          setByTask((m) => new Map(m).set(taskId, list));
          setLoaded((l) => new Set(l).add(taskId));
        },
        () => setLoaded((l) => new Set(l).add(taskId))
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [ids, day]);

  const entries: Entry[] = useMemo(() => {
    const out: Entry[] = [];
    byTask.forEach((list, taskId) => {
      const task = tasksById.get(taskId);
      if (task) list.forEach((a) => out.push({ ...a, task }));
    });
    return out.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  }, [byTask, tasksById]);

  const ready = !ids || loaded.size >= ids.split(",").length;
  const col = (id?: string | null) => (id && columnNames.get(id)) || "a deleted list";
  const time = (a: ActivityDoc) => a.createdAt?.toDate().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Comments and status changes on tasks assigned to you or mentioning you, on <strong className="font-semibold text-slate-800">{dayLabel(day)}</strong>.
        </p>
        <div className="flex items-center gap-1.5">
          <button aria-label="Previous day" onClick={() => setDay(addDaysISO(day, -1))} className="rounded-md p-1.5 text-slate-500 ring-1 ring-slate-300 hover:bg-slate-50">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <DateButton
            label="Day"
            value={day}
            max={today}
            onChange={(v) => v && v <= today && setDay(v)}
            className="h-8 rounded-lg bg-white px-2.5 text-sm font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:ring-slate-400"
          />
          <button aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDaysISO(day, 1))} className="rounded-md p-1.5 text-slate-500 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40">
            <ChevronRight className="h-4 w-4" />
          </button>
          {day !== today && (
            <button onClick={() => setDay(today)} className="rounded-md px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50">
              Today
            </button>
          )}
        </div>
      </div>

      {!ready ? (
        <div className="grid place-items-center py-12"><Spinner /></div>
      ) : entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
          No comments or status changes on your tasks this day.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {entries.map((a) => {
            const actor = byId.get(a.actorId);
            const who = a.actorId === user.uid ? "You" : name(a.actorId);
            const move = a.changes.find((c) => c.field === "column");
            const comment = a.changes.find((c) => c.field === "comment")?.text;
            const link = `${taskUrl(a.task.boardId, a.task.id)}?from=my-tasks`;
            return (
              <li key={`${a.task.id}-${a.id}`}>
                <Link to={link} className="flex gap-3 px-4 py-3 hover:bg-slate-50">
                  <span className="relative shrink-0">
                    <Avatar name={actor?.displayName ?? "?"} url={actor?.avatarUrl} seed={a.actorId} />
                    <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-white ring-1 ring-slate-200">
                      {a.type === "commented" ? <MessageSquare className="h-3 w-3 text-brand-600" aria-hidden /> : <MoveRight className="h-3 w-3 text-emerald-600" aria-hidden />}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-slate-700">
                    <span className="block">
                      <strong className="font-semibold text-slate-900">{who}</strong>{" "}
                      {a.type === "commented" ? "commented on " : "moved "}
                      <strong className="font-semibold text-slate-900">{a.task.title}</strong>
                      {move && (
                        <>
                          {" "}from <span className="font-medium">{col(move.from)}</span> to <span className="font-medium">{col(move.to)}</span>
                        </>
                      )}
                    </span>
                    {comment && <span className="mt-0.5 line-clamp-2 block text-slate-500">“{comment}”</span>}
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {boardName.get(a.task.boardId) ?? ""} · {time(a)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
